from datetime import datetime, timezone
import pandas as pd
import yfinance as yf
from db.client import get_db


def _to_epoch(val) -> float:
    if isinstance(val, str):
        val = datetime.fromisoformat(val)
    if getattr(val, "tzinfo", None) is not None:
        return val.astimezone(timezone.utc).timestamp()
    return val.timestamp()


def collect_stock():
    """Fetch 5-day hourly TTWO history and backfill any missing bars without duplicating."""
    db = get_db()
    try:
        hist = yf.Ticker("TTWO").history(period="5d", interval="1h")
        if hist.empty:
            print("[Stock] No data returned from yfinance.")
            return

        existing_rows = db.fetchall("SELECT fetched_at FROM stock_ticks WHERE ticker = 'TTWO'")
        existing_epochs = [_to_epoch(r[0]) for r in existing_rows]

        inserted = 0
        prev_close = None
        for ts, row in hist.iterrows():
            if pd.isna(row.get("Close")):
                continue
            price = round(float(row["Close"]), 2)
            volume = 0 if pd.isna(row.get("Volume")) else int(row["Volume"])
            change_pct = (
                round(((price - prev_close) / prev_close) * 100, 3)
                if prev_close
                else 0.0
            )
            prev_close = price

            bar_utc = ts.to_pydatetime().astimezone(timezone.utc)
            bar_epoch = bar_utc.timestamp()
            if any(abs(bar_epoch - ex) < 1800 for ex in existing_epochs):
                continue

            db.execute(
                "INSERT INTO stock_ticks (fetched_at, ticker, price, change_pct, volume) VALUES (?, ?, ?, ?, ?)",
                (bar_utc, "TTWO", price, change_pct, volume),
            )
            existing_epochs.append(bar_epoch)
            inserted += 1

        latest = hist.iloc[-1]
        latest_price = round(float(latest["Close"]), 2)
        latest_vol = 0 if pd.isna(latest.get("Volume")) else int(latest["Volume"])
        print(f"[Stock] TTWO ${latest_price} | Vol: {latest_vol:,} | Backfilled/Added: {inserted} bars")
    finally:
        db.close()


if __name__ == "__main__":
    collect_stock()
