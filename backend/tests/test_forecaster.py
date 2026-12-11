"""Unit tests for Holt's Linear Trend Twitch forecaster and prediction intervals."""

from datetime import datetime, timedelta, timezone

from analytics.forecaster import forecast_from_rows, forecast_twitch_with_metrics


def test_forecaster_insufficient_data():
    now = datetime(2026, 12, 1, 12, 0, tzinfo=timezone.utc)
    few_rows = [(now - timedelta(minutes=2 * i), 10_000 + i * 50) for i in range(6)]
    res = forecast_from_rows(few_rows, steps=5)
    assert res == {"forecast": [], "metrics": None}


def test_forecaster_intervals_and_metrics(mem_db):
    now = datetime(2026, 12, 1, 12, 0, tzinfo=timezone.utc)
    # Insert 24 snapshots (newest -> oldest when fetched, 2-min spacing, upward trend + wiggle)
    for i in range(24):
        ts = now - timedelta(minutes=2 * (23 - i))
        viewers = 10_000 + i * 250 + ((i % 3) - 1) * 80
        mem_db.execute(
            "INSERT INTO twitch_snapshots VALUES (?, ?, ?, ?, ?)",
            (ts, viewers, 45, "en", "{}"),
        )

    bundle = forecast_twitch_with_metrics(mem_db, steps=5)
    forecast = bundle["forecast"]
    metrics = bundle["metrics"]

    assert len(forecast) == 5
    assert metrics is not None
    assert metrics["grid_interval_min"] == 2
    assert metrics["sample_size"] >= 12
    assert metrics["mape"] is not None
    assert metrics["rmse"] is not None

    prev_width_95 = -1
    for pt in forecast:
        assert 0 <= pt["lower_95"] <= pt["lower_80"] <= pt["predicted_viewers"]
        assert pt["predicted_viewers"] <= pt["upper_80"] <= pt["upper_95"]
        width_95 = pt["upper_95"] - pt["lower_95"]
        assert width_95 >= prev_width_95
        prev_width_95 = width_95
