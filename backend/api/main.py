import asyncio
from collections import deque
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
import json
import logging
import os
from pathlib import Path
import re
import sys
import time

import websockets
from fastapi import FastAPI, Path as ApiPath, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from analytics.correlation import compute_hype_market_correlation
from analytics.forecaster import forecast_twitch_with_metrics
from analytics.insights_engine import build_executive_insights
from db.client import close_shared_db, get_db, resolve_duckdb_path

logging.basicConfig(
    level=os.getenv("LOG_LEVEL", "INFO").upper(),
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
)
logger = logging.getLogger("gta6_pulse.api")

JETSTREAM_URL = "wss://jetstream2.us-east.bsky.network/subscribe?wantedCollections=app.bsky.feed.post"
KEYWORDS = re.compile(r"\b(gta\s?6|gta\s?vi|gtavi|vice\s?city|leonida)\b", re.IGNORECASE)
DEFAULT_ALLOWED_ORIGINS = "http://localhost:5173,http://127.0.0.1:5173"


def _parse_allowed_origins() -> list[str]:
    raw = os.getenv("ALLOWED_ORIGINS", DEFAULT_ALLOWED_ORIGINS)
    origins = [origin.strip() for origin in raw.split(",") if origin.strip()]
    return origins or ["http://localhost:5173", "http://127.0.0.1:5173"]


def _env_flag(name: str, default: bool = True) -> bool:
    raw = os.getenv(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


# Active SSE subscribers for real-time browser updates
sse_clients: set[asyncio.Queue] = set()

# Runtime telemetry for /api/system-health
RUNTIME_TELEMETRY = {
    "started_at": datetime.now(timezone.utc),
    "bluesky_connected": False,
    "bluesky_last_post_at": None,
    "bluesky_last_error": None,
    "posts_session": 0,
    "nlp_latencies_ms": deque(maxlen=50),
    "last_cycle_at": None,
    "last_cycle_error": None,
}


async def broadcast_event(event_type: str, payload: dict):
    message = f"event: {event_type}\ndata: {json.dumps(payload, default=str)}\n\n"
    dead = []
    for queue in list(sse_clients):
        try:
            queue.put_nowait(message)
        except asyncio.QueueFull:
            dead.append(queue)
    for q in dead:
        sse_clients.discard(q)


def _iso(val) -> str:
    return val.isoformat() if hasattr(val, "isoformat") else str(val)


async def bluesky_background_worker():
    from analytics.sentiment_bugs import analyze_text

    while True:
        try:
            db = get_db()
            async with websockets.connect(JETSTREAM_URL, ping_interval=20, ping_timeout=20) as ws:
                RUNTIME_TELEMETRY["bluesky_connected"] = True
                RUNTIME_TELEMETRY["bluesky_last_error"] = None
                logger.info("Bluesky live firehose connected.")
                async for raw in ws:
                    try:
                        msg = json.loads(raw)
                    except json.JSONDecodeError as exc:
                        logger.warning("Skipping malformed Jetstream payload: %s", exc)
                        continue

                    if msg.get("kind") != "commit":
                        continue
                    commit = msg.get("commit", {})
                    if commit.get("operation") != "create":
                        continue
                    record = commit.get("record", {})
                    text = record.get("text", "").strip()
                    if not text or not KEYWORDS.search(text):
                        continue

                    did = msg.get("did", "unknown")
                    rkey = commit.get("rkey", str(datetime.now(timezone.utc).timestamp()))
                    post_id = f"{did}/{rkey}"
                    langs = record.get("langs") or ["unknown"]
                    lang = langs[0]
                    now = datetime.now(timezone.utc)
                    t0 = time.perf_counter()
                    nlp = await asyncio.to_thread(analyze_text, text, lang)
                    elapsed_ms = (time.perf_counter() - t0) * 1000.0
                    RUNTIME_TELEMETRY["nlp_latencies_ms"].append(elapsed_ms)
                    RUNTIME_TELEMETRY["bluesky_last_post_at"] = now.isoformat()
                    RUNTIME_TELEMETRY["posts_session"] += 1

                    db.execute(
                        """
                        INSERT INTO live_posts
                            (post_id, received_at, author_did, lang, text, sentiment_score, sentiment_label, topic_tag)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                        ON CONFLICT (post_id) DO NOTHING
                        """,
                        (
                            post_id,
                            now,
                            did,
                            lang,
                            text,
                            nlp["sentiment_score"],
                            nlp["sentiment_label"],
                            nlp["topic_tag"],
                        ),
                    )
                    await broadcast_event(
                        "post",
                        {
                            "post_id": post_id,
                            "received_at": now.isoformat(),
                            "lang": lang,
                            "text": text,
                            "sentiment_score": nlp["sentiment_score"],
                            "sentiment_label": nlp["sentiment_label"],
                            "topic_tag": nlp["topic_tag"],
                        },
                    )
        except asyncio.CancelledError:
            RUNTIME_TELEMETRY["bluesky_connected"] = False
            logger.info("Bluesky background worker cancelled.")
            break
        except Exception as exc:
            RUNTIME_TELEMETRY["bluesky_connected"] = False
            RUNTIME_TELEMETRY["bluesky_last_error"] = str(exc)
            logger.exception("Bluesky stream error; reconnecting in 5s: %s", exc)
            await asyncio.sleep(5)


async def periodic_collectors_worker():
    from analytics.anomaly_detector import run_anomaly_checks
    from analytics.demand_index import compute_demand_index
    from collectors.news_wiki_collector import run as collect_news_wiki
    from collectors.stock_collector import collect_stock
    from collectors.twitch_collector import collect_twitch
    from collectors.youtube_collector import collect_youtube

    tick = 0
    while True:
        try:
            # Every 2 minutes: Twitch live viewers + anomaly check
            await asyncio.to_thread(collect_twitch)

            # Every 14 minutes (every 7th cycle): Stock, News, Wiki, YouTube, Demand Index
            if tick % 7 == 0:
                await asyncio.to_thread(collect_stock)
                await asyncio.to_thread(collect_news_wiki)
                await asyncio.to_thread(collect_youtube)
                await asyncio.to_thread(compute_demand_index)

            await asyncio.to_thread(run_anomaly_checks)
            RUNTIME_TELEMETRY["last_cycle_at"] = datetime.now(timezone.utc).isoformat()
            RUNTIME_TELEMETRY["last_cycle_error"] = None
            await broadcast_event("refresh", {"updated_at": RUNTIME_TELEMETRY["last_cycle_at"]})
            tick += 1
        except asyncio.CancelledError:
            logger.info("Periodic collectors worker cancelled.")
            break
        except Exception as exc:
            RUNTIME_TELEMETRY["last_cycle_error"] = str(exc)
            logger.exception("Collector cycle error: %s", exc)

        await asyncio.sleep(120)


@asynccontextmanager
async def lifespan(app: FastAPI):
    get_db()
    tasks: list[asyncio.Task] = []
    if _env_flag("RUN_WORKERS_IN_API", default=True):
        logger.info("Starting in-API background workers (RUN_WORKERS_IN_API=true).")
        tasks.append(asyncio.create_task(bluesky_background_worker()))
        tasks.append(asyncio.create_task(periodic_collectors_worker()))
    else:
        logger.info("In-API background workers disabled (RUN_WORKERS_IN_API=false).")

    try:
        yield
    finally:
        for task in tasks:
            task.cancel()
        if tasks:
            await asyncio.gather(*tasks, return_exceptions=True)
        close_shared_db()


app = FastAPI(title="GTA 6 Pulse API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_parse_allowed_origins(),
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health_check():
    """Lightweight liveness and database readiness probe."""
    try:
        db = get_db()
        db.fetchall("SELECT 1")
        return {
            "status": "ok",
            "db_mode": db.mode,
            "workers_in_api": _env_flag("RUN_WORKERS_IN_API", default=True),
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
    except Exception as exc:
        logger.exception("Health check failed: %s", exc)
        return JSONResponse(
            status_code=503,
            content={"status": "error", "detail": "Database readiness check failed"},
        )


@app.get("/api/overview")
def get_overview(
    window: str = Query(default="24h", min_length=2, max_length=3, pattern=r"^(?i:1h|24h|all)$"),
):
    db = get_db()
    win = (window or "24h").lower()
    if win == "1h":
        cutoff = datetime.now(timezone.utc) - timedelta(hours=1)
    elif win == "all":
        cutoff = None
    else:
        win = "24h"
        cutoff = datetime.now(timezone.utc) - timedelta(hours=24)

    tw = db.fetchall(
        "SELECT fetched_at, total_viewers, active_channels, top_language, language_breakdown_json "
        "FROM twitch_snapshots ORDER BY fetched_at DESC LIMIT 1"
    )
    st = db.fetchall(
        "SELECT fetched_at, ticker, price, change_pct, volume "
        "FROM stock_ticks ORDER BY fetched_at DESC LIMIT 1"
    )
    all_time_row = db.fetchall(
        """
        SELECT
            COUNT(*),
            SUM(CASE WHEN topic_tag = 'Bugs/Crashes' THEN 1 ELSE 0 END),
            SUM(CASE WHEN topic_tag = 'Leaks/Security' THEN 1 ELSE 0 END)
        FROM live_posts
        """
    )[0]

    where_sql = "WHERE received_at >= ?" if cutoff is not None else ""
    params = (cutoff,) if cutoff is not None else ()

    post_stats = db.fetchall(
        f"""
        SELECT
            COUNT(*) AS total_posts,
            AVG(CASE WHEN sentiment_label != 'non-en' THEN sentiment_score END) AS avg_sentiment,
            SUM(CASE WHEN topic_tag = 'Bugs/Crashes' THEN 1 ELSE 0 END) AS bug_posts,
            SUM(CASE WHEN topic_tag = 'Leaks/Security' THEN 1 ELSE 0 END) AS leak_posts
        FROM live_posts
        {where_sql}
        """,
        params,
    )[0]

    if cutoff is not None:
        active_alerts = int(
            db.fetchall("SELECT COUNT(*) FROM spike_alerts WHERE detected_at >= ?", (cutoff,))[0][0] or 0
        )
    else:
        active_alerts = int(db.fetchall("SELECT COUNT(*) FROM spike_alerts")[0][0] or 0)

    topics = db.fetchall(
        f"SELECT topic_tag, COUNT(*) AS cnt FROM live_posts {where_sql} GROUP BY topic_tag ORDER BY cnt DESC",
        params,
    )
    sentiments = db.fetchall(
        f"SELECT sentiment_label, COUNT(*) AS cnt FROM live_posts {where_sql} GROUP BY sentiment_label",
        params,
    )

    return {
        "window": win,
        "twitch": {
            "fetched_at": _iso(tw[0][0]),
            "total_viewers": tw[0][1],
            "active_channels": tw[0][2],
            "top_language": tw[0][3],
            "languages": json.loads(tw[0][4]) if tw[0][4] else {},
        }
        if tw
        else None,
        "stock": {
            "fetched_at": _iso(st[0][0]),
            "ticker": st[0][1],
            "price": st[0][2],
            "change_pct": st[0][3],
            "volume": st[0][4],
        }
        if st
        else None,
        "social": {
            "total_posts": int(post_stats[0] or 0),
            "all_time_posts": int(all_time_row[0] or 0),
            "avg_sentiment": round(float(post_stats[1] or 0.0), 3),
            "bug_posts": int(post_stats[2] or 0),
            "leak_posts": int(post_stats[3] or 0),
            "bug_posts_total": int(all_time_row[1] or 0),
            "leak_posts_total": int(all_time_row[2] or 0),
            "active_alerts_24h": active_alerts,
            "active_alerts": active_alerts,
            "topics": [{"topic": r[0], "count": int(r[1])} for r in topics],
            "sentiments": {r[0]: int(r[1]) for r in sentiments},
        },
    }


@app.get("/api/world-demand")
def get_world_demand():
    db = get_db()
    rows = db.fetchall(
        """
        SELECT region_code, demand_score, youtube_component, twitch_component, wiki_component, computed_at
        FROM demand_index_snapshots
        ORDER BY computed_at DESC
        """
    )
    seen = {}
    for code, score, yt, tw, wk, ts in rows:
        if code not in seen:
            seen[code] = {
                "region_code": code,
                "demand_score": round(float(score), 1),
                "youtube": round(float(yt), 1),
                "twitch": round(float(tw), 1),
                "wiki": round(float(wk), 1),
                "computed_at": _iso(ts),
            }
    ranked = sorted(seen.values(), key=lambda x: x["demand_score"], reverse=True)
    return {"countries": ranked}


@app.get("/api/timeseries")
def get_timeseries(limit: int = Query(default=500, ge=1, le=5000)):
    db = get_db()
    tw_rows = db.fetchall(
        "SELECT fetched_at, total_viewers, active_channels FROM twitch_snapshots ORDER BY fetched_at DESC LIMIT ?",
        (limit,),
    )[::-1]
    st_rows = db.fetchall(
        "SELECT fetched_at, price, volume FROM stock_ticks ORDER BY fetched_at DESC LIMIT ?",
        (limit,),
    )[::-1]

    try:
        fc_bundle = forecast_twitch_with_metrics(db, steps=5)
    except Exception as exc:
        logger.exception("Forecast error: %s", exc)
        fc_bundle = {"forecast": [], "metrics": None}

    return {
        "twitch": [{"time": _iso(r[0]), "viewers": r[1], "channels": r[2]} for r in tw_rows],
        "stock": [{"time": _iso(r[0]), "price": r[1], "volume": r[2]} for r in st_rows],
        "twitch_forecast": fc_bundle["forecast"],
        "forecast_metrics": fc_bundle["metrics"],
    }


@app.get("/api/posts")
def get_posts(
    limit: int = Query(default=50, ge=1, le=500),
    topic: str | None = Query(default=None, max_length=64),
    keyword: str | None = Query(default=None, max_length=120),
):
    db = get_db()
    clauses = []
    params = []

    if topic and topic != "All":
        clauses.append("topic_tag = ?")
        params.append(topic)
    if keyword and keyword.strip():
        clauses.append("LOWER(text) LIKE ?")
        params.append(f"%{keyword.strip().lower()}%")

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    params.append(limit)

    rows = db.fetchall(
        f"""
        SELECT post_id, received_at, lang, text, sentiment_score, sentiment_label, topic_tag
        FROM live_posts
        {where_sql}
        ORDER BY received_at DESC LIMIT ?
        """,
        tuple(params),
    )
    return {
        "posts": [
            {
                "post_id": r[0],
                "received_at": _iso(r[1]),
                "lang": r[2],
                "text": r[3],
                "sentiment_score": r[4],
                "sentiment_label": r[5],
                "topic_tag": r[6],
            }
            for r in rows
        ]
    }


@app.get("/api/news")
def get_news(limit: int = Query(default=15, ge=1, le=200)):
    db = get_db()
    rows = db.fetchall(
        "SELECT title, source, published_at, link, sentiment_score FROM news_items ORDER BY fetched_at DESC LIMIT ?",
        (limit,),
    )
    return {
        "news": [
            {
                "title": r[0],
                "source": r[1],
                "published_at": r[2],
                "link": r[3],
                "sentiment_score": r[4],
            }
            for r in rows
        ]
    }


@app.get("/api/alerts")
def get_alerts(limit: int = Query(default=10, ge=1, le=200)):
    db = get_db()
    cutoff_24h = datetime.now(timezone.utc) - timedelta(hours=24)
    rows = db.fetchall(
        """
        SELECT
            detected_at, metric_name, current_value, baseline_mean, z_score, summary,
            CASE WHEN detected_at >= ? THEN 1 ELSE 0 END AS is_recent,
            context_json
        FROM spike_alerts
        ORDER BY detected_at DESC LIMIT ?
        """,
        (cutoff_24h, limit),
    )
    alerts = []
    for r in rows:
        ctx = None
        if r[7]:
            try:
                ctx = json.loads(r[7])
            except (json.JSONDecodeError, TypeError) as exc:
                logger.warning("Malformed context_json in spike_alerts for %s: %s", r[1], exc)
                ctx = None
        alerts.append(
            {
                "detected_at": _iso(r[0]),
                "metric_name": r[1],
                "current_value": r[2],
                "baseline_mean": r[3],
                "z_score": r[4],
                "summary": r[5],
                "is_recent": bool(r[6]),
                "context": ctx,
            }
        )
    return {"alerts": alerts}


@app.get("/api/correlation")
def get_correlation():
    db = get_db()
    return compute_hype_market_correlation(db)


@app.get("/api/insights")
def get_insights():
    return build_executive_insights()


@app.get("/api/country/{region_code}")
def get_country_details(
    region_code: str = ApiPath(
        ...,
        min_length=2,
        max_length=10,
        pattern=r"^[A-Za-z0-9_-]+$",
    ),
):
    db = get_db()
    code = region_code.upper()

    demand = db.fetchall(
        """
        SELECT demand_score, youtube_component, twitch_component, wiki_component, computed_at
        FROM demand_index_snapshots
        WHERE region_code = ?
        ORDER BY computed_at DESC LIMIT 1
        """,
        (code,),
    )
    yt_dom = db.fetchall(
        """
        SELECT metric_value FROM regional_signals
        WHERE region_code = ? AND source = 'youtube' AND metric_name = 'trending_dominance_pct'
        ORDER BY fetched_at DESC LIMIT 1
        """,
        (code,),
    )
    yt_views = db.fetchall(
        """
        SELECT metric_value FROM regional_signals
        WHERE region_code = ? AND source = 'youtube' AND metric_name = 'trending_gta6_views'
        ORDER BY fetched_at DESC LIMIT 1
        """,
        (code,),
    )
    # Deduplicate by video_id keeping the latest snapshot so preserved history doesn't repeat videos
    videos = db.fetchall(
        """
        SELECT video_id, title, channel_title, view_count, like_count
        FROM (
            SELECT
                video_id,
                title,
                channel_title,
                view_count,
                like_count,
                fetched_at,
                ROW_NUMBER() OVER (PARTITION BY video_id ORDER BY fetched_at DESC) AS rn
            FROM youtube_trending_videos
            WHERE region_code = ?
        ) sub
        WHERE rn = 1
        ORDER BY fetched_at DESC, view_count DESC
        LIMIT 5
        """,
        (code,),
    )

    return {
        "region_code": code,
        "demand": {
            "demand_score": round(float(demand[0][0]), 1),
            "youtube": round(float(demand[0][1]), 1),
            "twitch": round(float(demand[0][2]), 1),
            "wiki": round(float(demand[0][3]), 1),
            "computed_at": _iso(demand[0][4]),
        }
        if demand
        else None,
        "youtube_dominance_pct": round(float(yt_dom[0][0]), 1) if yt_dom else None,
        "youtube_trending_views": int(yt_views[0][0]) if yt_views else 0,
        "top_videos": [
            {
                "video_id": v[0],
                "title": v[1],
                "channel": v[2],
                "views": int(v[3] or 0),
                "likes": int(v[4] or 0),
                "url": f"https://www.youtube.com/watch?v={v[0]}",
            }
            for v in videos
        ],
    }


@app.get("/api/system-health")
def get_system_health():
    db = get_db()
    table_names = [
        "live_posts",
        "twitch_snapshots",
        "stock_ticks",
        "news_items",
        "regional_signals",
        "demand_index_snapshots",
        "spike_alerts",
        "youtube_trending_videos",
    ]
    tables = {}
    for table in table_names:
        tables[table] = int(db.fetchall(f"SELECT COUNT(*) FROM {table}")[0][0])

    db_file_size_bytes = None
    if db.mode == "duckdb":
        resolved = resolve_duckdb_path()
        if isinstance(resolved, Path):
            wal_path = resolved.with_name(f"{resolved.name}.wal")
            size = resolved.stat().st_size if resolved.exists() else 0
            if wal_path.exists():
                size += wal_path.stat().st_size
            db_file_size_bytes = size

    def _latest(sql: str):
        rows = db.fetchall(sql)
        return _iso(rows[0][0]) if rows and rows[0][0] is not None else None

    tw_latest = _latest("SELECT MAX(fetched_at) FROM twitch_snapshots")
    bs_latest = _latest("SELECT MAX(received_at) FROM live_posts")
    st_latest = _latest("SELECT MAX(fetched_at) FROM stock_ticks")
    yt_latest = _latest("SELECT MAX(fetched_at) FROM regional_signals WHERE source = 'youtube'")
    nw_latest = _latest("SELECT MAX(fetched_at) FROM news_items")

    has_twitch_keys = bool(os.getenv("TWITCH_CLIENT_ID", "").strip() and os.getenv("TWITCH_CLIENT_SECRET", "").strip())
    has_yt_key = bool(os.getenv("YOUTUBE_API_KEY", "").strip())
    workers_in_api = _env_flag("RUN_WORKERS_IN_API", default=True)

    if not workers_in_api:
        bs_status = "CONNECTED" if bs_latest else "IDLE"
    elif RUNTIME_TELEMETRY["bluesky_connected"]:
        bs_status = "LIVE"
    elif RUNTIME_TELEMETRY["bluesky_last_error"]:
        bs_status = "ERROR"
    else:
        bs_status = "RECONNECTING"

    sources = [
        {
            "name": "Twitch Helix API",
            "status": "MISSING_KEY" if not has_twitch_keys else ("CONNECTED" if tw_latest else "IDLE"),
            "last_at": tw_latest,
            "records": tables["twitch_snapshots"],
        },
        {
            "name": "Bluesky Jetstream",
            "status": bs_status,
            "last_at": RUNTIME_TELEMETRY["bluesky_last_post_at"] or bs_latest,
            "records": tables["live_posts"],
        },
        {
            "name": "Yahoo Finance (TTWO)",
            "status": "CONNECTED" if st_latest else "IDLE",
            "last_at": st_latest,
            "records": tables["stock_ticks"],
        },
        {
            "name": "YouTube Data API v3",
            "status": "MISSING_KEY" if not has_yt_key else ("CONNECTED" if yt_latest else "IDLE"),
            "last_at": yt_latest,
            "records": tables["youtube_trending_videos"],
        },
        {
            "name": "Google News & Wikipedia",
            "status": "CONNECTED" if nw_latest else "IDLE",
            "last_at": nw_latest,
            "records": tables["news_items"],
        },
    ]

    latencies = list(RUNTIME_TELEMETRY["nlp_latencies_ms"])
    avg_nlp_ms = round(sum(latencies) / len(latencies), 1) if latencies else None
    uptime_s = int((datetime.now(timezone.utc) - RUNTIME_TELEMETRY["started_at"]).total_seconds())

    return {
        "storage": {
            "mode": db.mode,
            "db_file_size_bytes": db_file_size_bytes,
            "tables": tables,
        },
        "sources": sources,
        "compute": {
            "worker_status": "DEGRADED" if RUNTIME_TELEMETRY["last_cycle_error"] else "HEALTHY",
            "workers_in_api": workers_in_api,
            "uptime_seconds": uptime_s,
            "sse_clients": len(sse_clients),
            "avg_nlp_latency_ms": avg_nlp_ms,
            "posts_session": RUNTIME_TELEMETRY["posts_session"],
            "last_cycle_at": RUNTIME_TELEMETRY["last_cycle_at"],
            "last_error": RUNTIME_TELEMETRY["last_cycle_error"] or RUNTIME_TELEMETRY["bluesky_last_error"],
        },
    }


@app.get("/api/stream")
async def live_sse_stream():
    queue: asyncio.Queue = asyncio.Queue(maxsize=100)
    sse_clients.add(queue)

    async def event_generator():
        try:
            yield f"event: connected\ndata: {json.dumps({'status': 'live'})}\n\n"
            while True:
                try:
                    msg = await asyncio.wait_for(queue.get(), timeout=20.0)
                    yield msg
                except asyncio.TimeoutError:
                    yield ": keep-alive\n\n"
        finally:
            sse_clients.discard(queue)

    return StreamingResponse(event_generator(), media_type="text/event-stream")
