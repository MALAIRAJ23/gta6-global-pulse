"""Unit tests for rolling EWMA/Z-score anomaly detection across all four streams."""

from datetime import datetime, timedelta, timezone
import json

from analytics.anomaly_detector import (
    aggregate_posts_per_minute,
    compute_ewma_zscore,
    run_anomaly_checks,
)


def test_compute_ewma_zscore_baseline_and_spike():
    t0 = datetime(2026, 12, 1, 12, 0, tzinfo=timezone.utc)
    # Fewer than 6 points -> None
    assert compute_ewma_zscore([(t0 + timedelta(minutes=i), 100.0) for i in range(5)]) is None

    # Flat baseline -> z_score is None
    flat = [(t0 + timedelta(minutes=i), 100.0) for i in range(8)]
    flat_res = compute_ewma_zscore(flat)
    assert flat_res is not None
    assert flat_res["z_score"] is None

    # Surge spike
    surge_pts = [(t0 + timedelta(minutes=i), 100.0 + (i % 3) * 2.0) for i in range(10)]
    surge_pts.append((t0 + timedelta(minutes=10), 160.0))
    surge_res = compute_ewma_zscore(surge_pts)
    assert surge_res is not None
    assert surge_res["z_score"] >= 2.0
    assert surge_res["direction"] == "SURGE"

    # Drop spike
    drop_pts = [(t0 + timedelta(minutes=i), 100.0 + (i % 3) * 2.0) for i in range(10)]
    drop_pts.append((t0 + timedelta(minutes=10), 40.0))
    drop_res = compute_ewma_zscore(drop_pts)
    assert drop_res is not None
    assert drop_res["z_score"] <= -2.0
    assert drop_res["direction"] == "DROP"


def test_aggregate_posts_per_minute():
    t0 = datetime(2026, 12, 1, 12, 0, 15, tzinfo=timezone.utc)
    timestamps = [
        t0,
        t0 + timedelta(seconds=20),
        t0 + timedelta(minutes=1, seconds=5),
        t0 + timedelta(minutes=1, seconds=30),
        t0 + timedelta(minutes=1, seconds=40),
    ]
    buckets = aggregate_posts_per_minute(timestamps)
    assert len(buckets) == 2
    assert buckets[0][1] == 2.0
    assert buckets[1][1] == 3.0


def test_run_anomaly_checks_all_four_streams_and_dedup(mem_db):
    base = datetime(2026, 12, 1, 10, 0, tzinfo=timezone.utc)

    # 1. twitch_live_viewers: 10 baseline + spike
    for i in range(10):
        mem_db.execute(
            "INSERT INTO twitch_snapshots VALUES (?, ?, ?, ?, ?)",
            (base + timedelta(minutes=i), 10_000 + (i % 3) * 150, 50, "en", "{}"),
        )
    mem_db.execute(
        "INSERT INTO twitch_snapshots VALUES (?, ?, ?, ?, ?)",
        (base + timedelta(minutes=10), 25_000, 90, "en", "{}"),
    )

    # 2. ttwo_stock_volume + 3. ttwo_price_change_pct: 10 baseline + spike on both
    for i in range(10):
        mem_db.execute(
            "INSERT INTO stock_ticks VALUES (?, ?, ?, ?, ?)",
            (
                base + timedelta(hours=i),
                "TTWO",
                180.0 + i * 0.1,
                0.1 + (i % 3) * 0.05,
                100_000 + (i % 3) * 2_000,
            ),
        )
    mem_db.execute(
        "INSERT INTO stock_ticks VALUES (?, ?, ?, ?, ?)",
        (base + timedelta(hours=10), "TTWO", 192.0, 5.5, 450_000),
    )

    # 4. bluesky_posts_per_min: 10 baseline minutes (2-3 posts/min) + 1 spike minute (18 posts)
    post_idx = 0
    for minute in range(10):
        count = 2 + (minute % 2)
        for j in range(count):
            mem_db.execute(
                "INSERT INTO live_posts VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                (
                    f"did:test/{post_idx}",
                    base + timedelta(minutes=minute, seconds=j * 5),
                    "did:test",
                    "en",
                    "GTA 6 trailer hype!",
                    0.8,
                    "positive",
                    "Hype/Praise",
                ),
            )
            post_idx += 1

    for j in range(18):
        mem_db.execute(
            "INSERT INTO live_posts VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (
                f"did:test/{post_idx}",
                base + timedelta(minutes=10, seconds=j * 2),
                "did:test",
                "en",
                "Massive GTA 6 frame rate lag on console",
                -0.6,
                "negative",
                "Performance/FPS",
            ),
        )
        post_idx += 1

    alerts = run_anomaly_checks(db=mem_db)
    triggered_metrics = {a["metric_name"] for a in alerts}
    assert triggered_metrics == {
        "twitch_live_viewers",
        "ttwo_stock_volume",
        "ttwo_price_change_pct",
        "bluesky_posts_per_min",
    }

    rows = mem_db.fetchall("SELECT metric_name, context_json FROM spike_alerts")
    assert len(rows) == 4
    for _, ctx_raw in rows:
        ctx = json.loads(ctx_raw)
        assert "snapshot_ts" in ctx
        assert "top_keywords" in ctx

    # Re-running on unchanged data must suppress duplicate alerts
    second_run = run_anomaly_checks(db=mem_db)
    assert second_run == []
    assert len(mem_db.fetchall("SELECT metric_name FROM spike_alerts")) == 4
