"""Global GTA 6 Demand Index computation across YouTube, Twitch, and Wikipedia signals."""

import math
from datetime import datetime, timezone

from db.client import get_db

# Maps ISO-2 Country -> (Twitch language key, Wikipedia region key)
COUNTRY_MAP: dict[str, tuple[str | None, str | None]] = {
    "US": ("EN", "US_EN"),
    "GB": ("EN", "US_EN"),
    "CA": ("EN", "US_EN"),
    "AU": ("EN", "US_EN"),
    "IN": ("EN", "US_EN"),
    "DE": ("DE", "DE"),
    "FR": ("FR", "FR"),
    "ES": ("ES", "ES_LATAM"),
    "MX": ("ES", "ES_LATAM"),
    "BR": ("PT", "BR_PT"),
    "IT": ("IT", "IT"),
    "JP": ("JA", "JP"),
    "RU": ("RU", None),
}

YOUTUBE_WEIGHT = 0.65
TWITCH_WEIGHT = 0.20
WIKI_WEIGHT = 0.15

YT_DOMINANCE_WEIGHT = 0.65
YT_VIEWS_WEIGHT = 0.35

MINMAX_BLEND_WEIGHT = 0.65
PERCENTILE_BLEND_WEIGHT = 0.35


def _latest_metrics(db, source: str, metric_name: str) -> dict[str, float]:
    """Fetch the most recent metric value per region for a given source and metric name."""
    rows = db.fetchall(
        """
        SELECT region_code, metric_value
        FROM regional_signals
        WHERE source = ? AND metric_name = ?
        ORDER BY fetched_at DESC
        """,
        (source, metric_name),
    )
    latest: dict[str, float] = {}
    for region, val in rows:
        if region not in latest:
            latest[region] = float(val)
    return latest


def _percentile_ranks(values: dict[str, float]) -> dict[str, float]:
    """Compute tie-aware average percentile ranks in [0.0, 100.0] across keys."""
    n = len(values)
    if n == 0:
        return {}
    if n == 1:
        only_key, only_val = next(iter(values.items()))
        return {only_key: 50.0 if only_val > 0.0 else 0.0}

    ordered = sorted(values.items(), key=lambda item: item[1])
    ranks: dict[str, float] = {}
    idx = 0
    while idx < n:
        end = idx
        while end + 1 < n and ordered[end + 1][1] == ordered[idx][1]:
            end += 1
        avg_rank = (idx + end) / 2.0
        pct = (avg_rank / (n - 1)) * 100.0
        for pos in range(idx, end + 1):
            ranks[ordered[pos][0]] = pct
        idx = end + 1
    return ranks


def normalize_cross_region(
    values: dict[str, float],
    *,
    use_log: bool = True,
    minmax_weight: float = MINMAX_BLEND_WEIGHT,
    rank_weight: float = PERCENTILE_BLEND_WEIGHT,
) -> dict[str, float]:
    """
    Normalize raw regional values onto [0, 100] without top-end clustering.

    Blends cross-region min-max scaling (optionally log1p-transformed to tame
    heavy-tailed viewership counts) with tie-aware cross-region percentile ranks.
    Shared top tiers (e.g. multiple EN markets sharing Twitch/Wiki totals) receive
    their tied average percentile rather than saturating identically at 100.0.
    """
    if not values:
        return {}

    transformed = {
        k: (math.log1p(max(float(v), 0.0)) if use_log else max(float(v), 0.0))
        for k, v in values.items()
    }
    lo = min(transformed.values())
    hi = max(transformed.values())

    if hi == lo:
        return {k: (50.0 if float(v) > 0.0 else 0.0) for k, v in values.items()}

    ranks = _percentile_ranks(transformed)
    span = hi - lo
    normalized: dict[str, float] = {}
    for key, t_val in transformed.items():
        mm_score = ((t_val - lo) / span) * 100.0
        blended = minmax_weight * mm_score + rank_weight * ranks[key]
        normalized[key] = round(max(0.0, min(100.0, blended)), 2)
    return normalized


def _log_normalize(values: dict[str, float]) -> dict[str, float]:
    """Backward-compatible alias for log-transformed cross-region normalization."""
    return normalize_cross_region(values, use_log=True)


def compute_country_demand_scores(
    yt_dom: dict[str, float],
    yt_views: dict[str, float],
    twitch_viewers: dict[str, float],
    wiki_views: dict[str, float],
    country_map: dict[str, tuple[str | None, str | None]] = COUNTRY_MAP,
) -> list[dict]:
    """
    Compute ranked per-country Demand Index scores (0-100) from raw signal dicts.

    Preserves the 0.65 YouTube / 0.20 Twitch / 0.15 Wikipedia weighting and the
    single-source floor (`max(weight_total, 0.65)`) so partial-coverage markets
    do not outrank full-coverage countries.
    """
    country_tw_raw = {
        country: float(twitch_viewers[tw_key])
        for country, (tw_key, _) in country_map.items()
        if tw_key and tw_key in twitch_viewers
    }
    country_wk_raw = {
        country: float(wiki_views[wiki_key])
        for country, (_, wiki_key) in country_map.items()
        if wiki_key and wiki_key in wiki_views
    }

    yt_dom_norm = normalize_cross_region(yt_dom, use_log=False)
    yt_views_norm = normalize_cross_region(yt_views, use_log=True)
    tw_norm = normalize_cross_region(country_tw_raw, use_log=True)
    wk_norm = normalize_cross_region(country_wk_raw, use_log=True)

    results: list[dict] = []
    for country in country_map:
        yt_score: float | None = None
        if country in yt_dom_norm or country in yt_views_norm:
            yt_score = round(
                YT_DOMINANCE_WEIGHT * yt_dom_norm.get(country, 0.0)
                + YT_VIEWS_WEIGHT * yt_views_norm.get(country, 0.0),
                2,
            )

        tw_score = tw_norm.get(country)
        wk_score = wk_norm.get(country)

        weighted_sum = 0.0
        weight_total = 0.0
        if yt_score is not None:
            weighted_sum += YOUTUBE_WEIGHT * yt_score
            weight_total += YOUTUBE_WEIGHT
        if tw_score is not None:
            weighted_sum += TWITCH_WEIGHT * tw_score
            weight_total += TWITCH_WEIGHT
        if wk_score is not None:
            weighted_sum += WIKI_WEIGHT * wk_score
            weight_total += WIKI_WEIGHT

        if weight_total == 0.0:
            continue

        # Prevents single-source countries (like RU) from inflating above full-data markets
        demand_score = round(
            max(0.0, min(100.0, weighted_sum / max(weight_total, YOUTUBE_WEIGHT))),
            2,
        )
        results.append(
            {
                "region_code": country,
                "demand_score": demand_score,
                "youtube_component": yt_score or 0.0,
                "twitch_component": tw_score or 0.0,
                "wiki_component": wk_score or 0.0,
            }
        )

    results.sort(key=lambda item: item["demand_score"], reverse=True)
    return results


def compute_demand_index(db=None) -> list[dict]:
    """Compute the latest Global GTA 6 Demand Index and persist snapshots to DB."""
    owns_db = db is None
    if owns_db:
        db = get_db()
    try:
        yt_dom = _latest_metrics(db, "youtube", "trending_dominance_pct")
        yt_views = _latest_metrics(db, "youtube", "trending_gta6_views")
        twitch_viewers = _latest_metrics(db, "twitch", "live_viewers")
        wiki_views = _latest_metrics(db, "wikipedia", "daily_pageviews")

        results = compute_country_demand_scores(
            yt_dom=yt_dom,
            yt_views=yt_views,
            twitch_viewers=twitch_viewers,
            wiki_views=wiki_views,
        )

        now = datetime.now(timezone.utc)
        for row in results:
            db.execute(
                """
                INSERT INTO demand_index_snapshots
                    (computed_at, region_code, demand_score, twitch_component, youtube_component, wiki_component)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    now,
                    row["region_code"],
                    row["demand_score"],
                    row["twitch_component"],
                    row["youtube_component"],
                    row["wiki_component"],
                ),
            )

        print("\n[Demand Index] Global GTA 6 Demand Ranking (0-100):")
        for rank, row in enumerate(results, 1):
            print(
                f"  #{rank:<2} {row['region_code']} | Score: {row['demand_score']:>5.1f}  "
                f"(YT: {row['youtube_component']:>5.1f} | Twitch: {row['twitch_component']:>5.1f} | "
                f"Wiki: {row['wiki_component']:>5.1f})"
            )
        return results
    finally:
        if owns_db:
            db.close()


if __name__ == "__main__":
    compute_demand_index()
