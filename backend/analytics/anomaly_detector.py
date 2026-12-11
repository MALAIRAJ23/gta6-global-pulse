"""Rolling EWMA and Z-score anomaly detection across Twitch, TTWO, and Bluesky streams."""

from collections import Counter
from datetime import datetime, timedelta, timezone
import json
import re

import pandas as pd

from analytics.insights_engine import STOPWORDS, WORD_RE
from db.client import get_db

Z_THRESHOLD = 2.0
EWMA_SPAN = 15
TRAILING_WINDOW = 40

MONITORED_METRICS = (
    "twitch_live_viewers",
    "ttwo_stock_volume",
    "ttwo_price_change_pct",
    "bluesky_posts_per_min",
)


def _to_naive_utc(val) -> datetime:
    """Convert a datetime or ISO timestamp string into a naive UTC datetime."""
    if isinstance(val, str):
        val = datetime.fromisoformat(val)
    if getattr(val, "tzinfo", None) is not None:
        return val.astimezone(timezone.utc).replace(tzinfo=None)
    return val


def _parse_ts(val) -> datetime:
    """Parse an ISO timestamp string or return an existing datetime unchanged."""
    if isinstance(val, str):
        return datetime.fromisoformat(val)
    return val


def _iso(val) -> str:
    """Format a timestamp object or string as ISO-8601."""
    return val.isoformat() if hasattr(val, "isoformat") else str(val)


def aggregate_posts_per_minute(timestamps: list[object]) -> list[tuple[datetime, float]]:
    """
    Bucket post timestamps into UTC 1-minute intervals and return sorted (minute, count) pairs.

    Pure helper used to monitor Bluesky chatter velocity (`bluesky_posts_per_min`).
    """
    counts: Counter[datetime] = Counter()
    for raw_ts in timestamps:
        if raw_ts is None:
            continue
        dt = _to_naive_utc(raw_ts).replace(second=0, microsecond=0)
        counts[dt] += 1
    return [(minute_dt, float(cnt)) for minute_dt, cnt in sorted(counts.items())]


def compute_ewma_zscore(
    points: list[tuple[object, float]],
    ewma_span: int = EWMA_SPAN,
    trailing_window: int = TRAILING_WINDOW,
) -> dict | None:
    """
    Compute trailing EWMA mean, std, and Z-score for the latest point in a series.

    Returns None when fewer than 6 points exist. When baseline variance is flat,
    returns a dict with `z_score=None` so callers can skip alerting cleanly.
    """
    if len(points) < 6:
        return None

    latest_ts, raw_current = points[-1]
    current = float(raw_current)
    baseline = [float(val) for _, val in points[-(trailing_window + 1) : -1]]
    series = pd.Series(baseline, dtype=float)

    ewm = series.ewm(span=min(ewma_span, len(series)), adjust=False)
    ewma_mean = float(ewm.mean().iloc[-1])
    ewma_std = float(ewm.std(bias=False).iloc[-1])
    if pd.isna(ewma_std) or ewma_std == 0.0:
        ewma_std = float(series.std(ddof=1))

    if pd.isna(ewma_std) or ewma_std == 0.0:
        return {
            "latest_ts": latest_ts,
            "current": current,
            "ewma_mean": round(ewma_mean, 2),
            "ewma_std": 0.0,
            "z_score": None,
            "direction": None,
        }

    z_score = round((current - ewma_mean) / ewma_std, 2)
    return {
        "latest_ts": latest_ts,
        "current": current,
        "ewma_mean": round(ewma_mean, 2),
        "ewma_std": ewma_std,
        "z_score": z_score,
        "direction": "SURGE" if z_score > 0 else "DROP",
    }


def _gather_spike_context(db, metric_name: str, latest_ts) -> dict:
    """Inspect concurrent Bluesky chatter, news, and cross-signals around an anomaly."""
    center = _parse_ts(latest_ts)
    win_start = center - timedelta(minutes=30)
    win_end = center + timedelta(minutes=30)
    news_start = center - timedelta(hours=6)

    post_rows = db.fetchall(
        "SELECT text, topic_tag FROM live_posts WHERE received_at >= ? AND received_at <= ?",
        (win_start, win_end),
    )

    kw_counter: Counter = Counter()
    topic_counter: Counter = Counter()
    for text, topic in post_rows:
        if topic and topic != "General":
            topic_counter[topic] += 1
        if text:
            cleaned = re.sub(r"https?://\S+", "", text.lower())
            tokens = {
                tok.lstrip("#")
                for tok in WORD_RE.findall(cleaned)
                if tok.lstrip("#") not in STOPWORDS
                and not tok.isdigit()
                and len(tok.lstrip("#")) >= 3
            }
            kw_counter.update(tokens)

    top_keywords = [w for w, _ in kw_counter.most_common(3)]
    top_topic = topic_counter.most_common(1)[0][0] if topic_counter else None

    news_rows = db.fetchall(
        "SELECT title, source FROM news_items WHERE fetched_at >= ? AND fetched_at <= ? ORDER BY fetched_at DESC LIMIT 1",
        (news_start, win_end),
    )
    latest_news = {"title": news_rows[0][0], "source": news_rows[0][1]} if news_rows else None

    cross_signal = None
    if metric_name == "twitch_live_viewers":
        st = db.fetchall("SELECT price, change_pct FROM stock_ticks ORDER BY fetched_at DESC LIMIT 1")
        if st:
            cross_signal = f"TTWO ${st[0][0]:.2f} ({(st[0][1] or 0):+.2f}%)"
    elif metric_name == "bluesky_posts_per_min":
        parts = []
        tw = db.fetchall("SELECT total_viewers FROM twitch_snapshots ORDER BY fetched_at DESC LIMIT 1")
        if tw:
            parts.append(f"Twitch {int(tw[0][0]):,} viewers")
        st = db.fetchall("SELECT price, change_pct FROM stock_ticks ORDER BY fetched_at DESC LIMIT 1")
        if st:
            parts.append(f"TTWO ${st[0][0]:.2f} ({(st[0][1] or 0):+.2f}%)")
        cross_signal = " | ".join(parts) if parts else None
    else:
        tw = db.fetchall("SELECT total_viewers FROM twitch_snapshots ORDER BY fetched_at DESC LIMIT 1")
        if tw:
            cross_signal = f"Twitch {int(tw[0][0]):,} viewers"

    return {
        "snapshot_ts": _iso(latest_ts),
        "concurrent_posts_60m": len(post_rows),
        "top_keywords": top_keywords,
        "top_topic": top_topic,
        "latest_news": latest_news,
        "cross_signal": cross_signal,
    }


def _is_duplicate_alert(db, metric_name: str, latest_ts, current: float, rounded_mean: float, z_score: float) -> bool:
    """Suppress re-inserting alerts for the same snapshot or identical metric state."""
    prev_alert = db.fetchall(
        "SELECT detected_at, current_value, baseline_mean, z_score, context_json "
        "FROM spike_alerts WHERE metric_name = ? ORDER BY detected_at DESC LIMIT 1",
        (metric_name,),
    )
    if not prev_alert:
        return False

    _, prev_val, prev_mean, prev_z, prev_ctx_raw = prev_alert[0]
    same_snapshot = prev_val == current and prev_mean == rounded_mean and prev_z == z_score
    if same_snapshot:
        return True

    if prev_ctx_raw:
        try:
            prev_ctx = json.loads(prev_ctx_raw)
            prev_snap_ts = prev_ctx.get("snapshot_ts")
            if prev_snap_ts and _to_naive_utc(prev_snap_ts) >= _to_naive_utc(latest_ts):
                return True
        except Exception:
            pass
    return False


def _check_series(db, metric_name: str, points: list[tuple[object, float]]) -> dict | None:
    """
    Evaluate the latest point of a time series against its EWMA baseline and persist alerts.

    Returns the inserted alert dictionary if a spike was recorded, otherwise None.
    """
    stats = compute_ewma_zscore(points)
    if stats is None:
        print(f"[Anomaly] {metric_name}: building EWMA baseline ({len(points)}/6 snapshots so far).")
        return None

    if stats["z_score"] is None:
        print(f"[Anomaly] {metric_name}: flat EWMA baseline (mean={stats['ewma_mean']:.2f}), no spike.")
        return None

    latest_ts = stats["latest_ts"]
    current = stats["current"]
    rounded_mean = stats["ewma_mean"]
    z_score = stats["z_score"]
    direction = stats["direction"]

    if _is_duplicate_alert(db, metric_name, latest_ts, current, rounded_mean, z_score):
        return None

    if abs(z_score) >= Z_THRESHOLD:
        context = _gather_spike_context(db, metric_name, latest_ts)
        driver_parts = []
        if context["top_keywords"]:
            driver_parts.append("Keywords: " + ", ".join(f"#{k}" for k in context["top_keywords"]))
        if context["top_topic"]:
            driver_parts.append(f"Topic: {context['top_topic']}")
        if context["concurrent_posts_60m"] > 0:
            driver_parts.append(f"{context['concurrent_posts_60m']} social posts/hr")

        driver_suffix = f" | Drivers: {'; '.join(driver_parts)}" if driver_parts else ""
        summary = (
            f"{metric_name} {direction}: current {current:,.2f} vs EWMA {rounded_mean:,.2f} "
            f"(Z={z_score:+.2f}){driver_suffix}"
        )
        detected_at = datetime.now(timezone.utc)
        ctx_json = json.dumps(context)
        db.execute(
            """
            INSERT INTO spike_alerts
                (detected_at, metric_name, current_value, baseline_mean, z_score, summary, context_json)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                detected_at,
                metric_name,
                current,
                rounded_mean,
                z_score,
                summary,
                ctx_json,
            ),
        )
        print(f"[Anomaly] ALERT -> {summary}")
        return {
            "detected_at": detected_at,
            "metric_name": metric_name,
            "current_value": current,
            "baseline_mean": rounded_mean,
            "z_score": z_score,
            "summary": summary,
            "context": context,
        }

    print(f"[Anomaly] {metric_name}: normal (current={current:,.2f}, EWMA={rounded_mean:,.2f}, Z={z_score:+.2f})")
    return None


def run_anomaly_checks(db=None) -> list[dict]:
    """
    Run rolling EWMA/Z-score anomaly checks across all four monitored streams:
    - `twitch_live_viewers`
    - `ttwo_stock_volume`
    - `ttwo_price_change_pct`
    - `bluesky_posts_per_min`
    """
    owns_db = db is None
    if owns_db:
        db = get_db()
    alerts_triggered: list[dict] = []
    try:
        tw_rows = db.fetchall(
            "SELECT fetched_at, total_viewers FROM twitch_snapshots ORDER BY fetched_at DESC LIMIT 200"
        )
        alert = _check_series(db, "twitch_live_viewers", [(r[0], float(r[1])) for r in reversed(tw_rows)])
        if alert:
            alerts_triggered.append(alert)

        vol_rows = db.fetchall(
            "SELECT fetched_at, volume FROM stock_ticks WHERE volume IS NOT NULL ORDER BY fetched_at DESC LIMIT 200"
        )
        alert = _check_series(db, "ttwo_stock_volume", [(r[0], float(r[1])) for r in reversed(vol_rows)])
        if alert:
            alerts_triggered.append(alert)

        chg_rows = db.fetchall(
            "SELECT fetched_at, change_pct FROM stock_ticks WHERE change_pct IS NOT NULL ORDER BY fetched_at DESC LIMIT 200"
        )
        alert = _check_series(db, "ttwo_price_change_pct", [(r[0], float(r[1])) for r in reversed(chg_rows)])
        if alert:
            alerts_triggered.append(alert)

        post_rows = db.fetchall(
            "SELECT received_at FROM live_posts ORDER BY received_at DESC LIMIT 5000"
        )
        post_points = aggregate_posts_per_minute([r[0] for r in post_rows])
        alert = _check_series(db, "bluesky_posts_per_min", post_points[-200:])
        if alert:
            alerts_triggered.append(alert)

        return alerts_triggered
    finally:
        if owns_db:
            db.close()


if __name__ == "__main__":
    run_anomaly_checks()
