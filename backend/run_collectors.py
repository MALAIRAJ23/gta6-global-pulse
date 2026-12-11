"""Standalone scheduler & streaming runner for all GTA 6 Pulse collectors.

Runs APScheduler (AsyncIOScheduler) for periodic collectors:
  - Twitch viewership: every 1 minute
  - TTWO stock ticks: every 5 minutes
  - Google News & Wikipedia pageviews: every 15 minutes
  - YouTube regional trending: every 60 minutes
  - Demand Index & Anomaly Detector: after each collection cycle

Runs the Bluesky Jetstream WebSocket firehose concurrently as a background
asyncio task and shuts down gracefully on SIGINT / SIGTERM.
"""

import argparse
import asyncio
from datetime import datetime, timedelta, timezone
import json
import logging
import os
from pathlib import Path
import re
import signal
import sys
import time

from apscheduler.schedulers.asyncio import AsyncIOScheduler
import websockets

BACKEND_DIR = Path(__file__).resolve().parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from analytics.anomaly_detector import run_anomaly_checks
from analytics.demand_index import compute_demand_index
from analytics.sentiment_bugs import analyze_text
from collectors.news_wiki_collector import run as collect_news_wiki
from collectors.stock_collector import collect_stock
from collectors.twitch_collector import collect_twitch
from collectors.youtube_collector import collect_youtube
from db.client import close_shared_db, get_db

logging.basicConfig(
    level=os.getenv("LOG_LEVEL", "INFO").upper(),
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
)
logger = logging.getLogger("gta6_pulse.collectors")

JETSTREAM_URL = "wss://jetstream2.us-east.bsky.network/subscribe?wantedCollections=app.bsky.feed.post"
KEYWORDS = re.compile(r"\b(gta\s?6|gta\s?vi|gtavi|vice\s?city|leonida)\b", re.IGNORECASE)

TWITCH_INTERVAL_SECONDS = int(os.getenv("TWITCH_INTERVAL_SECONDS", "60"))
STOCK_INTERVAL_SECONDS = int(os.getenv("STOCK_INTERVAL_SECONDS", "300"))
NEWS_WIKI_INTERVAL_SECONDS = int(os.getenv("NEWS_WIKI_INTERVAL_SECONDS", "900"))
YOUTUBE_INTERVAL_SECONDS = int(os.getenv("YOUTUBE_INTERVAL_SECONDS", "3600"))

_analytics_lock = asyncio.Lock()


async def run_post_collection_analytics(trigger: str) -> None:
    """Recompute demand index and anomaly checks after a collection cycle."""
    async with _analytics_lock:
        started = time.perf_counter()
        try:
            await asyncio.to_thread(compute_demand_index)
        except Exception as exc:
            logger.exception("Demand index computation failed (trigger=%s): %s", trigger, exc)

        try:
            await asyncio.to_thread(run_anomaly_checks)
        except Exception as exc:
            logger.exception("Anomaly detection failed (trigger=%s): %s", trigger, exc)

        elapsed = time.perf_counter() - started
        logger.info("Post-collection analytics finished (trigger=%s, elapsed=%.2fs)", trigger, elapsed)


async def _run_collector_job(name: str, func, run_analytics: bool = True) -> None:
    started = time.perf_counter()
    logger.info("Starting collector job: %s", name)
    try:
        await asyncio.to_thread(func)
        logger.info("Completed collector job: %s (elapsed=%.2fs)", name, time.perf_counter() - started)
    except Exception as exc:
        logger.exception("Collector job failed (%s): %s", name, exc)
        return

    if run_analytics:
        await run_post_collection_analytics(trigger=name)


async def job_twitch() -> None:
    await _run_collector_job("twitch", collect_twitch)


async def job_stock() -> None:
    await _run_collector_job("stock", collect_stock)


async def job_news_wiki() -> None:
    await _run_collector_job("news_wiki", collect_news_wiki)


async def job_youtube() -> None:
    await _run_collector_job("youtube", collect_youtube)


async def run_initial_cycle(stop_event: asyncio.Event) -> None:
    """Run all collectors once on startup, then compute demand index & anomalies."""
    collectors = [
        ("twitch", collect_twitch),
        ("stock", collect_stock),
        ("news_wiki", collect_news_wiki),
        ("youtube", collect_youtube),
    ]
    for name, fn in collectors:
        if stop_event.is_set():
            return
        await _run_collector_job(name, fn, run_analytics=False)

    if not stop_event.is_set():
        await run_post_collection_analytics(trigger="startup")


async def bluesky_stream_worker(stop_event: asyncio.Event) -> None:
    """Maintain a resilient Bluesky Jetstream WebSocket connection until stop_event is set."""
    backoff_seconds = 2
    while not stop_event.is_set():
        try:
            db = get_db()
            async with websockets.connect(JETSTREAM_URL, ping_interval=20, ping_timeout=20) as ws:
                backoff_seconds = 2
                logger.info("Connected to Bluesky Jetstream firehose.")
                while not stop_event.is_set():
                    try:
                        raw = await asyncio.wait_for(ws.recv(), timeout=1.0)
                    except asyncio.TimeoutError:
                        continue

                    try:
                        msg = json.loads(raw)
                    except json.JSONDecodeError as exc:
                        logger.warning("Skipping malformed Jetstream JSON: %s", exc)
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

                    nlp = await asyncio.to_thread(analyze_text, text, lang)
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
                    logger.debug(
                        "Stored Bluesky post %s (lang=%s, sentiment=%s, topic=%s)",
                        post_id,
                        lang,
                        nlp["sentiment_label"],
                        nlp["topic_tag"],
                    )
        except asyncio.CancelledError:
            logger.info("Bluesky stream worker cancelled.")
            raise
        except Exception as exc:
            if stop_event.is_set():
                break
            logger.warning("Bluesky stream error (%s); reconnecting in %ss", exc, backoff_seconds)
            try:
                await asyncio.wait_for(stop_event.wait(), timeout=backoff_seconds)
            except asyncio.TimeoutError:
                pass
            backoff_seconds = min(backoff_seconds * 2, 30)


def _install_signal_handlers(loop: asyncio.AbstractEventLoop, stop_event: asyncio.Event) -> None:
    def _request_shutdown(sig_name: str) -> None:
        if not stop_event.is_set():
            logger.info("Received %s; shutting down collector runner...", sig_name)
            stop_event.set()

    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, _request_shutdown, sig.name)
        except NotImplementedError:
            # Windows Proactor/Selector loops do not support add_signal_handler
            def _win_handler(_signum, _frame, name=sig.name):
                loop.call_soon_threadsafe(_request_shutdown, name)

            signal.signal(sig, _win_handler)


def build_scheduler() -> AsyncIOScheduler:
    """Create and configure the APScheduler instance with all collector intervals."""
    scheduler = AsyncIOScheduler(timezone=timezone.utc)
    now = datetime.now(timezone.utc)
    common_opts = {
        "coalesce": True,
        "max_instances": 1,
        "misfire_grace_time": 30,
    }
    scheduler.add_job(
        job_twitch,
        "interval",
        seconds=TWITCH_INTERVAL_SECONDS,
        next_run_time=now + timedelta(seconds=TWITCH_INTERVAL_SECONDS),
        id="collect_twitch",
        **common_opts,
    )
    scheduler.add_job(
        job_stock,
        "interval",
        seconds=STOCK_INTERVAL_SECONDS,
        next_run_time=now + timedelta(seconds=STOCK_INTERVAL_SECONDS),
        id="collect_stock",
        **common_opts,
    )
    scheduler.add_job(
        job_news_wiki,
        "interval",
        seconds=NEWS_WIKI_INTERVAL_SECONDS,
        next_run_time=now + timedelta(seconds=NEWS_WIKI_INTERVAL_SECONDS),
        id="collect_news_wiki",
        **common_opts,
    )
    scheduler.add_job(
        job_youtube,
        "interval",
        seconds=YOUTUBE_INTERVAL_SECONDS,
        next_run_time=now + timedelta(seconds=YOUTUBE_INTERVAL_SECONDS),
        id="collect_youtube",
        **common_opts,
    )
    return scheduler


async def run_service(once: bool = False) -> None:
    # Ensure database connection and schema are initialized before starting tasks
    get_db()
    stop_event = asyncio.Event()
    loop = asyncio.get_running_loop()
    _install_signal_handlers(loop, stop_event)

    if once:
        logger.info("Running single collection + analytics cycle (--once).")
        try:
            await run_initial_cycle(stop_event)
        finally:
            close_shared_db()
        return

    scheduler = build_scheduler()
    scheduler.start()
    logger.info(
        "APScheduler started (twitch=%ss, stock=%ss, news_wiki=%ss, youtube=%ss).",
        TWITCH_INTERVAL_SECONDS,
        STOCK_INTERVAL_SECONDS,
        NEWS_WIKI_INTERVAL_SECONDS,
        YOUTUBE_INTERVAL_SECONDS,
    )

    bluesky_task = asyncio.create_task(bluesky_stream_worker(stop_event), name="bluesky_stream")
    bootstrap_task = asyncio.create_task(run_initial_cycle(stop_event), name="initial_cycle")

    try:
        await stop_event.wait()
    finally:
        logger.info("Stopping scheduler and background tasks...")
        scheduler.shutdown(wait=False)
        for task in (bootstrap_task, bluesky_task):
            if not task.done():
                task.cancel()
        await asyncio.gather(bootstrap_task, bluesky_task, return_exceptions=True)
        close_shared_db()
        logger.info("Collector runner stopped cleanly.")


def main() -> None:
    parser = argparse.ArgumentParser(description="GTA 6 Pulse standalone collector runner")
    parser.add_argument(
        "--once",
        action="store_true",
        help="Run a single batch collection + analytics cycle and exit.",
    )
    args = parser.parse_args()

    if sys.platform == "win32":
        asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

    try:
        asyncio.run(run_service(once=args.once))
    except KeyboardInterrupt:
        logger.info("Collector runner interrupted by user.")


if __name__ == "__main__":
    main()
