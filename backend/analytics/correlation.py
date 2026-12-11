"""Cross-signal Pearson and lead-lag correlation analytics between GTA 6 hype and TTWO."""

import math

import pandas as pd
from scipy import stats


def _safe_pearson(x: pd.Series, y: pd.Series) -> dict:
    """Compute Pearson r and p-value on overlapping non-null, non-constant series."""
    df = pd.concat([x, y], axis=1).dropna()
    n = len(df)
    if n < 4 or df.iloc[:, 0].std() == 0 or df.iloc[:, 1].std() == 0:
        return {"r": None, "p_value": None, "n": int(n), "significant": False}
    r, p = stats.pearsonr(df.iloc[:, 0], df.iloc[:, 1])
    if math.isnan(r) or math.isnan(p):
        return {"r": None, "p_value": None, "n": int(n), "significant": False}
    return {
        "r": round(float(r), 3),
        "p_value": round(float(p), 4),
        "n": int(n),
        "significant": bool(p < 0.05),
    }


def _lead_lag_scan(hype: pd.Series, market: pd.Series, max_lag: int = 3) -> dict | None:
    """Scan lags -max_lag..+max_lag hours. Positive lag means hype leads market by k hours."""
    best = None
    for lag in range(-max_lag, max_lag + 1):
        shifted = hype.shift(lag)
        res = _safe_pearson(shifted, market)
        if res["r"] is None:
            continue
        if best is None or abs(res["r"]) > abs(best["r"]):
            best = {"lag_hours": lag, **res}
    return best


def compute_correlation_from_rows(
    tw_rows: list[tuple],
    st_rows: list[tuple],
    post_rows: list[tuple],
) -> dict:
    """Pure helper computing hourly hype-vs-market correlations from raw table row tuples."""
    if len(st_rows) < 4:
        return {
            "status": "insufficient_data",
            "overlap_hours": 0,
            "twitch_vs_price": None,
            "twitch_vs_return": None,
            "social_vs_volume": None,
            "sentiment_vs_return": None,
            "best_lead_lag": None,
        }

    st_df = pd.DataFrame(st_rows, columns=["ts", "price", "volume"])
    st_df["ts"] = pd.to_datetime(st_df["ts"]).dt.floor("1h")
    st_hourly = st_df.groupby("ts").agg({"price": "last", "volume": "mean"}).sort_index()
    st_hourly["return_pct"] = st_hourly["price"].pct_change() * 100.0

    merged = st_hourly.copy()

    if tw_rows:
        tw_df = pd.DataFrame(tw_rows, columns=["ts", "viewers"])
        tw_df["ts"] = pd.to_datetime(tw_df["ts"]).dt.floor("1h")
        tw_hourly = tw_df.groupby("ts")["viewers"].mean()
        merged["twitch_viewers"] = tw_hourly
    else:
        merged["twitch_viewers"] = pd.Series(dtype=float)

    if post_rows:
        p_df = pd.DataFrame(post_rows, columns=["ts", "sentiment_score", "sentiment_label"])
        p_df["ts"] = pd.to_datetime(p_df["ts"]).dt.floor("1h")
        p_df["valid_sent"] = p_df.apply(
            lambda r: r["sentiment_score"] if r["sentiment_label"] != "non-en" else None,
            axis=1,
        )
        p_hourly = p_df.groupby("ts").agg(post_count=("ts", "size"), avg_sentiment=("valid_sent", "mean"))
        merged = merged.join(p_hourly, how="left")
    else:
        merged["post_count"] = pd.Series(dtype=float)
        merged["avg_sentiment"] = pd.Series(dtype=float)

    twitch_vs_price = _safe_pearson(merged["twitch_viewers"], merged["price"])
    twitch_vs_return = _safe_pearson(merged["twitch_viewers"], merged["return_pct"])
    social_vs_volume = _safe_pearson(merged["post_count"], merged["volume"])
    sentiment_vs_return = _safe_pearson(merged["avg_sentiment"], merged["return_pct"])
    best_lead_lag = _lead_lag_scan(merged["twitch_viewers"], merged["return_pct"], max_lag=3)

    overlap = int(merged[["price", "twitch_viewers"]].dropna().shape[0])
    has_signal = any(
        m["r"] is not None
        for m in (twitch_vs_price, twitch_vs_return, social_vs_volume, sentiment_vs_return)
    )

    return {
        "status": "ready" if has_signal else "insufficient_overlap",
        "overlap_hours": overlap,
        "stock_hours": int(len(st_hourly)),
        "twitch_vs_price": twitch_vs_price,
        "twitch_vs_return": twitch_vs_return,
        "social_vs_volume": social_vs_volume,
        "sentiment_vs_return": sentiment_vs_return,
        "best_lead_lag": best_lead_lag,
    }


def compute_hype_market_correlation(db) -> dict:
    """
    Align Twitch viewership, social post velocity/sentiment, and TTWO price returns
    onto hourly UTC buckets and compute Pearson & lead-lag cross-correlations.
    """
    tw_rows = db.fetchall("SELECT fetched_at, total_viewers FROM twitch_snapshots ORDER BY fetched_at ASC")
    st_rows = db.fetchall("SELECT fetched_at, price, volume FROM stock_ticks ORDER BY fetched_at ASC")
    post_rows = db.fetchall(
        "SELECT received_at, sentiment_score, sentiment_label FROM live_posts ORDER BY received_at ASC"
    )
    return compute_correlation_from_rows(tw_rows, st_rows, post_rows)
