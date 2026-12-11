"""Unit tests for Global Demand Index normalization and scoring."""

from analytics.demand_index import (
    compute_country_demand_scores,
    compute_demand_index,
    normalize_cross_region,
)


def test_normalize_cross_region_edge_cases():
    assert normalize_cross_region({}) == {}
    assert normalize_cross_region({"US": 100.0}) == {"US": 50.0}
    assert normalize_cross_region({"US": 0.0}) == {"US": 0.0}
    assert normalize_cross_region({"US": 50.0, "GB": 50.0, "CA": 50.0}) == {
        "US": 50.0,
        "GB": 50.0,
        "CA": 50.0,
    }


def test_normalize_cross_region_prevents_top_tie_saturation():
    # Five English-speaking countries share identical Twitch viewer totals
    values = {
        "US": 130_000.0,
        "GB": 130_000.0,
        "CA": 130_000.0,
        "AU": 130_000.0,
        "IN": 130_000.0,
        "FR": 30_000.0,
        "DE": 23_000.0,
        "ES": 19_000.0,
        "IT": 2_700.0,
        "JP": 1_900.0,
    }
    norm = normalize_cross_region(values, use_log=True)
    # Top tied group should NOT saturate at 100.0 because tie-aware percentile pulls below 100
    assert 85.0 <= norm["US"] < 98.0
    assert norm["US"] == norm["GB"] == norm["CA"] == norm["AU"] == norm["IN"]
    assert norm["JP"] == 0.0
    assert norm["FR"] > norm["DE"] > norm["ES"] > norm["IT"] > norm["JP"]


def test_compute_country_demand_scores_spread_and_weights():
    yt_dom = {
        "AU": 30.0, "GB": 29.2, "US": 25.0, "CA": 24.5, "IN": 15.2,
        "IT": 54.3, "ES": 34.0, "FR": 26.5, "DE": 20.0, "BR": 19.6,
        "MX": 12.0, "JP": 8.0,
    }
    yt_views = {
        "IN": 14_200_000.0, "AU": 13_200_000.0, "ES": 8_800_000.0, "GB": 5_600_000.0,
        "US": 5_300_000.0, "CA": 5_200_000.0, "MX": 2_900_000.0, "IT": 2_500_000.0,
        "JP": 2_400_000.0, "FR": 1_500_000.0, "BR": 1_400_000.0, "DE": 1_170_000.0,
    }
    twitch_viewers = {
        "EN": 132_721.0, "RU": 64_662.0, "FR": 30_706.0, "DE": 23_021.0,
        "ES": 19_548.0, "PT": 10_615.0, "IT": 2_770.0, "JA": 1_924.0,
    }
    wiki_views = {
        "US_EN": 109_088.0, "FR": 6_555.0, "DE": 5_914.0, "JP": 4_629.0,
        "IT": 4_455.0, "ES_LATAM": 4_090.0, "BR_PT": 1_574.0,
    }

    ranked = compute_country_demand_scores(yt_dom, yt_views, twitch_viewers, wiki_views)
    scores = [row["demand_score"] for row in ranked]
    by_code = {row["region_code"]: row for row in ranked}

    assert len(ranked) == 13
    # Scores spread meaningfully across 0-100 without AU/CA/GB/US saturating at 99-100
    assert max(scores) < 95.0
    assert min(scores) < 30.0
    assert max(scores) - min(scores) >= 45.0
    for code in ("AU", "CA", "GB", "US"):
        assert by_code[code]["demand_score"] < 95.0
        assert by_code[code]["twitch_component"] < 99.0
        assert by_code[code]["wiki_component"] < 99.0
    # Single-source RU must not inflate above top full-coverage markets
    assert by_code["RU"]["demand_score"] < by_code["US"]["demand_score"]


def test_compute_demand_index_persists_to_memory_db(mem_db):
    from datetime import datetime, timezone

    now = datetime.now(timezone.utc)
    signals = [
        ("US", "youtube", "trending_dominance_pct", 28.0),
        ("JP", "youtube", "trending_dominance_pct", 8.0),
        ("US", "youtube", "trending_gta6_views", 9_000_000.0),
        ("JP", "youtube", "trending_gta6_views", 1_500_000.0),
        ("EN", "twitch", "live_viewers", 120_000.0),
        ("JA", "twitch", "live_viewers", 2_000.0),
        ("US_EN", "wikipedia", "daily_pageviews", 100_000.0),
        ("JP", "wikipedia", "daily_pageviews", 4_000.0),
    ]
    for region, src, metric, val in signals:
        mem_db.execute(
            "INSERT INTO regional_signals (fetched_at, region_code, source, metric_name, metric_value) "
            "VALUES (?, ?, ?, ?, ?)",
            (now, region, src, metric, val),
        )

    results = compute_demand_index(db=mem_db)
    assert len(results) >= 2
    rows = mem_db.fetchall(
        "SELECT region_code, demand_score, twitch_component, youtube_component, wiki_component "
        "FROM demand_index_snapshots"
    )
    assert len(rows) == len(results)
