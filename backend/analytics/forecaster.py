"""Holt's Linear Trend forecasting and prediction intervals for Twitch viewership."""

from datetime import timedelta
import math

import numpy as np
import pandas as pd
from statsmodels.tsa.holtwinters import Holt


def _extract_contiguous_grid(rows: list[tuple]) -> pd.Series:
    """Take the latest contiguous session (gap <= 30m) and resample to a uniform 2-min grid."""
    if not rows:
        return pd.Series(dtype=float)

    ordered = rows[::-1]  # oldest -> newest
    cutoff_idx = 0
    for i in range(len(ordered) - 1, 0, -1):
        if ordered[i][0] - ordered[i - 1][0] > timedelta(minutes=30):
            cutoff_idx = i
            break

    session = ordered[cutoff_idx:] if len(ordered) - cutoff_idx >= 8 else ordered[-60:]
    idx = pd.to_datetime([r[0] for r in session])
    vals = [float(r[1]) for r in session]
    series = pd.Series(vals, index=idx).groupby(level=0).mean().sort_index()

    grid = series.resample("2min").mean().interpolate(method="linear").dropna()
    return grid


def _fit_holt(values: np.ndarray):
    """Fit damped Holt's Linear Trend model, falling back to undamped if optimization fails."""
    try:
        model = Holt(values, initialization_method="estimated", damped_trend=True)
        return model.fit(optimized=True)
    except Exception:
        model = Holt(values, initialization_method="estimated", damped_trend=False)
        return model.fit(optimized=True)


def _interval_sigmas(fit_model, values: np.ndarray, steps: int) -> list[float]:
    """Compute h-step-ahead forecast error standard deviations for Holt's Linear Trend."""
    residuals = values - np.asarray(fit_model.fittedvalues, dtype=float)
    dof = max(len(values) - 2, 1)
    sigma = float(np.sqrt(np.sum(residuals ** 2) / dof))

    alpha = float(fit_model.params.get("smoothing_level") or 0.3)
    beta = float(fit_model.params.get("smoothing_trend") or 0.1)
    phi = float(fit_model.params.get("damping_trend") or 1.0)

    sigmas = []
    cum_sq = 1.0
    phi_sum = 0.0
    for h in range(1, steps + 1):
        sigmas.append(sigma * math.sqrt(cum_sq))
        phi_sum += phi ** h
        c_h = alpha + alpha * beta * phi_sum
        cum_sq += c_h ** 2
    return sigmas


def _backtest_holt(values: np.ndarray) -> tuple[float | None, float | None]:
    """Run a walk-forward holdout evaluation returning (MAPE_pct, RMSE) or (None, None)."""
    if len(values) < 12:
        return None, None
    holdout = min(5, len(values) // 4)
    train = values[:-holdout]
    actual = values[-holdout:]
    try:
        fit = _fit_holt(train)
        preds = np.maximum(np.asarray(fit.forecast(holdout), dtype=float), 0.0)
        rmse = round(float(np.sqrt(np.mean((actual - preds) ** 2))), 1)
        mape = round(float(np.mean(np.abs(actual - preds) / np.maximum(actual, 1.0)) * 100.0), 2)
        return mape, rmse
    except Exception:
        return None, None


def forecast_from_rows(rows: list[tuple], steps: int = 5) -> dict:
    """
    Pure helper that forecasts Twitch viewership from newest-first `(timestamp, viewers)` rows.

    Returns a dictionary containing `forecast` points (with 80% and 95% prediction
    intervals) and `metrics` (`mape`, `rmse`, `sample_size`, `grid_interval_min`).
    """
    if len(rows) < 10:
        return {"forecast": [], "metrics": None}

    grid = _extract_contiguous_grid(rows)
    if len(grid) < 8:
        return {"forecast": [], "metrics": None}

    values = grid.values.astype(float)
    fit_model = _fit_holt(values)
    forecast = np.asarray(fit_model.forecast(steps), dtype=float)
    sigmas = _interval_sigmas(fit_model, values, steps)
    mape, rmse = _backtest_holt(values)

    last_time = grid.index[-1].to_pydatetime()
    interval = timedelta(minutes=2)
    predictions = []
    for i, (pred_val, sig) in enumerate(zip(forecast, sigmas)):
        future_time = last_time + interval * (i + 1)
        predictions.append(
            {
                "time": future_time.isoformat(),
                "predicted_viewers": max(int(round(pred_val)), 0),
                "lower_80": max(int(round(pred_val - 1.2816 * sig)), 0),
                "upper_80": max(int(round(pred_val + 1.2816 * sig)), 0),
                "lower_95": max(int(round(pred_val - 1.9600 * sig)), 0),
                "upper_95": max(int(round(pred_val + 1.9600 * sig)), 0),
            }
        )

    return {
        "forecast": predictions,
        "metrics": {
            "mape": mape,
            "rmse": rmse,
            "sample_size": int(len(values)),
            "grid_interval_min": 2,
        },
    }


def forecast_twitch_with_metrics(db, steps: int = 5) -> dict:
    """
    Resample Twitch viewership onto a uniform 2-min grid, fit Holt's Linear Trend,
    return point forecasts with 80%/95% prediction intervals and walk-forward MAPE/RMSE.
    """
    rows = db.fetchall(
        """
        SELECT fetched_at, total_viewers
        FROM twitch_snapshots
        ORDER BY fetched_at DESC
        LIMIT 180
        """
    )
    return forecast_from_rows(rows, steps=steps)


def predict_twitch_viewers(db, steps: int = 5) -> list[dict]:
    """Backward-compatible wrapper returning forecast points with confidence intervals."""
    return forecast_twitch_with_metrics(db, steps=steps)["forecast"]
