# GTA VI Pulse — Global Hype & Real-Time Intelligence Platform

**GTA VI Pulse** is a real-time multi-source data engineering, NLP, time-series forecasting, and financial correlation platform tracking global anticipation for *Grand Theft Auto VI*. It ingests live social chatter, streaming viewership, regional trending videos, news headlines, encyclopedia traffic, and Take-Two Interactive (`TTWO`) market data, serving an interactive Vice City–themed analytics dashboard.

---

## Overview & Purpose

- **Live Social Firehose & Multilingual NLP**: Streams Bluesky posts matching GTA VI / Vice City / Leonida keywords over Jetstream WebSocket, scoring sentiment with multilingual XLM-RoBERTa and classifying posts into 7 domain topics using zero-shot NLI + curated keyword rules.
- **Global Demand Index (0–100)**: Combines YouTube Gaming Trending dominance & views, Twitch live language viewership, and regional Wikipedia daily pageviews across **13 markets** (`US`, `GB`, `CA`, `AU`, `IN`, `DE`, `FR`, `ES`, `MX`, `BR`, `IT`, `JP`, `RU`) using a cross-region min-max + percentile rank blend.
- **Short-Horizon Viewership Forecasting**: Resamples Twitch viewership onto a uniform 2-minute grid and fits a damped Holt's Linear Trend model with analytical 80% and 95% prediction intervals and walk-forward `MAPE` / `RMSE` metrics.
- **4-Stream EWMA Anomaly Detection**: Monitors `twitch_live_viewers`, `ttwo_stock_volume`, `ttwo_price_change_pct`, and `bluesky_posts_per_min`, enriching alerts (`|Z| >= 2.0`) with concurrent keywords, dominant topics, latest news, and cross-signals.
- **Hype vs. Market Correlation**: Buckets Twitch, Bluesky, and `TTWO` stock data into hourly UTC intervals to evaluate Pearson correlations (`r`, `p_value`) and lead-lag relationships (`-3h` to `+3h`).
- **Vice City Glassmorphic UI**: Responsive React 19 + Tailwind CSS v4 + Apache ECharts frontend featuring **Dashboard**, **Analytics**, **Reports**, **Datasets**, and **AI Insights** views with Server-Sent Events (`SSE`) live streaming and automatic polling fallback.

---

## System Architecture

```mermaid
flowchart LR
    subgraph Sources["External Data Sources"]
        BSKY["Bluesky Jetstream (WebSocket)"]
        TW["Twitch Helix API (OAuth2)"]
        YT["YouTube Data API v3"]
        YF["Yahoo Finance (TTWO)"]
        NEWS["Google News RSS & Wikipedia REST"]
    end

    subgraph Workers["Ingestion & ML Pipeline (run_collectors.py / API Lifespan)"]
        COL["APScheduler Collectors & Jetstream Consumer"]
        NLP["Multilingual Sentiment & Topic Classifier (XLM-R + DistilBART/mDeBERTa)"]
        ANA["Analytics Engine (Demand Index & 4-Stream EWMA Anomaly Detector)"]
        COL --> NLP
        COL --> ANA
    end

    subgraph Storage["Dual-Mode Storage (db/client.py)"]
        DB[("DuckDB (Local) or PostgreSQL (Supabase)")]
    end

    subgraph API["FastAPI Backend (api/main.py)"]
        REST["REST Endpoints (/health, /api/*)"]
        SSE["SSE Stream (/api/stream)"]
        FC["Forecaster, Correlation & Insights"]
    end

    subgraph UI["React + Vite + ECharts Frontend (frontend/)"]
        DASH["Dashboard, Analytics, Reports, Datasets, AI Insights"]
    end

    BSKY --> COL
    TW --> COL
    YT --> COL
    YF --> COL
    NEWS --> COL
    NLP --> DB
    ANA --> DB
    DB --> REST
    DB --> FC
    FC --> REST
    COL -. "in-API mode" .-> SSE
    REST --> DASH
    SSE --> DASH
```

---

## Prerequisites

- **Python** `3.10+`
- **Node.js** `20+` and `npm`
- **Docker & Docker Compose** *(optional, for containerized execution)*
- **API Credentials** *(optional for sample DB viewing; required for Twitch & YouTube live collection)*:
  - **Twitch Developer App**: `TWITCH_CLIENT_ID` and `TWITCH_CLIENT_SECRET` from [dev.twitch.tv/console/apps](https://dev.twitch.tv/console/apps)
  - **YouTube Data API v3 Key**: `YOUTUBE_API_KEY` from [Google Cloud Console](https://console.cloud.google.com/apis/library/youtube.googleapis.com)
  - *(Bluesky Jetstream, Yahoo Finance, Google News RSS, and Wikipedia Pageviews require no API keys.)*

---

## How to Run Locally

### 1. Clone the Repository

```bash
git clone <your-repo-url>
cd gta6-pulse
```

### 2. Backend Environment & Dependencies

Create a virtual environment inside `backend/` and install dependencies.

**Windows (PowerShell):**

```powershell
cd backend
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

**macOS / Linux:**

```bash
cd backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
```

#### Lightweight API-Only Install (Optional)

If `RUN_WORKERS_IN_API=false` and collectors run elsewhere, `backend/api/main.py` lazy-skips importing `torch`, `transformers`, and `sentencepiece`. You can install only the API & analytics dependencies:

```powershell
# PowerShell (from backend/)
Get-Content requirements.txt | Where-Object { $_ -notmatch '^(torch|transformers|sentencepiece)==' } | Set-Content requirements-api.txt
pip install -r requirements-api.txt
```

```bash
# macOS / Linux (from backend/)
grep -vE '^(torch|transformers|sentencepiece)==' requirements.txt > requirements-api.txt
pip install -r requirements-api.txt
```

### 3. Configure `backend/.env`

Copy the template and add your local settings (never commit `backend/.env`):

```powershell
# From repo root
Copy-Item backend\.env.example backend\.env
```

```bash
# macOS / Linux
cp backend/.env.example backend/.env
```

| Variable | Default / Example | Description |
| :--- | :--- | :--- |
| `DB_MODE` | `duckdb` | Storage backend: `duckdb` (local) or `postgres` (Supabase/PostgreSQL) |
| `DUCKDB_PATH` | `data/gta6_pulse.duckdb` | DuckDB file path (`:memory:`, `~`, absolute, or relative to repo root) |
| `DATABASE_URL` | *(empty)* | PostgreSQL connection string (required when `DB_MODE=postgres`) |
| `TWITCH_CLIENT_ID` | *(empty)* | Twitch Helix API Client ID |
| `TWITCH_CLIENT_SECRET` | *(empty)* | Twitch Helix API Client Secret |
| `YOUTUBE_API_KEY` | *(empty)* | YouTube Data API v3 key |
| `ALLOWED_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | Comma-separated CORS origins allowed by FastAPI |
| `RUN_WORKERS_IN_API` | `true` | Run Bluesky stream & periodic collectors inside FastAPI lifespan (`true`/`false`) |
| `TWITCH_INTERVAL_SECONDS` | `60` | Standalone `run_collectors.py` Twitch polling interval |
| `STOCK_INTERVAL_SECONDS` | `300` | Standalone `run_collectors.py` `TTWO` polling interval |
| `NEWS_WIKI_INTERVAL_SECONDS` | `900` | Standalone `run_collectors.py` News & Wikipedia interval |
| `YOUTUBE_INTERVAL_SECONDS` | `3600` | Standalone `run_collectors.py` YouTube trending interval |
| `LOG_LEVEL` | `INFO` | Python logging verbosity (`DEBUG`, `INFO`, `WARNING`, `ERROR`) |

### 4. Loading the Sample Database (`data/gta6_pulse.duckdb`)

A pre-populated DuckDB snapshot (`data/gta6_pulse.duckdb`) is included in `data/`. `backend/db/client.py` uses `resolve_duckdb_path()` to resolve `DUCKDB_PATH=data/gta6_pulse.duckdb` relative to the repository root regardless of your current working directory.

- **Read/serve immediately**: With `DB_MODE=duckdb` and `DUCKDB_PATH=data/gta6_pulse.duckdb` in `backend/.env`, starting the API loads the sample dataset automatically.
- **Tip**: Copy `data/gta6_pulse.duckdb` to a backup file before running live collectors against it, or point `DUCKDB_PATH` to a fresh file such as `data/local_dev.duckdb`.
- **Unit tests**: Running `pytest` inside `backend/tests/` always uses `:memory:` DuckDB and never modifies `data/gta6_pulse.duckdb`.

### 5. Start the Backend API

From `backend/` (with `venv` activated):

```bash
uvicorn api.main:app --reload
```

- API runs at `http://127.0.0.1:8000`
- Interactive OpenAPI docs: `http://127.0.0.1:8000/docs`
- Health probe: `http://127.0.0.1:8000/health`

> **Single-Process DuckDB vs. Standalone Collector Runner**:
> By default (`RUN_WORKERS_IN_API=true`), the FastAPI process runs both the Bluesky Jetstream WebSocket listener and periodic collectors (every 2 min for Twitch + anomaly checks, every 14 min for Stock/News/Wiki/YouTube/Demand Index).
>
> **DuckDB enforces a single-writer process lock.** Do **not** run `python run_collectors.py` at the same time as `uvicorn` against the same `.duckdb` file. Stop the API first if using local DuckDB, or switch to `DB_MODE=postgres` with `RUN_WORKERS_IN_API=false` to run them concurrently.

### 6. Run the Standalone Collector Runner (Optional)

`backend/run_collectors.py` uses `APScheduler` (`AsyncIOScheduler`) plus a concurrent Bluesky Jetstream consumer with graceful `SIGINT`/`SIGTERM` shutdown:

```bash
# From backend/ (stop uvicorn first if using DuckDB)
python run_collectors.py

# Or execute one full batch collection + Demand Index + anomaly cycle and exit:
python run_collectors.py --once
```

### 7. Frontend Setup

In a second terminal:

```bash
cd frontend
npm install
```

Copy `frontend/.env.example` to `frontend/.env`:

```powershell
# PowerShell (from frontend/)
Copy-Item .env.example .env
```

```bash
# macOS / Linux (from frontend/)
cp .env.example .env
```

`frontend/.env` sets:

```env
VITE_API_BASE=http://127.0.0.1:8000
```

Start the Vite dev server:

```bash
npm run dev
```

Open `http://localhost:5173`. To lint and build for production:

```bash
npm run lint
npm run build
```

### 8. Docker Compose Usage

The root [`docker-compose.yml`](file:///e:/gta6-pulse/docker-compose.yml) defines two services built from [`backend/Dockerfile`](file:///e:/gta6-pulse/backend/Dockerfile):
- **`api`**: Built with `INSTALL_ML=false`, runs `uvicorn api.main:app --host 0.0.0.0 --port 8000` with `RUN_WORKERS_IN_API=false` and a `/health` Docker healthcheck.
- **`collectors`**: Built with `INSTALL_ML=true`, runs `python run_collectors.py`, and waits for `api` to become healthy.

> **Important DuckDB vs. PostgreSQL Note for Docker Compose**:
> Because `api` and `collectors` are two separate OS containers mounting `./data:/app/data`, **DuckDB's single-writer process lock prevents both containers from writing/locking the same `.duckdb` file simultaneously**.
> - **Recommended for two-container Compose**: Set `DB_MODE=postgres` and `DATABASE_URL=<your-postgres-url>` in `backend/.env` before running `docker compose up --build`.
> - **Local single-container DuckDB option**: Run only the `api` service with `RUN_WORKERS_IN_API=true` (requires building with `INSTALL_ML=true` if you want transformer NLP inside that container).

```bash
docker compose up --build
```

### 9. Running Backend Tests

```bash
# From backend/ with venv activated (uses isolated :memory: DuckDB)
python -m pytest tests -v
```

---

## API Endpoints Reference

All endpoints are served by [`backend/api/main.py`](file:///e:/gta6-pulse/backend/api/main.py).

| Method & Path | Query / Path Parameters | Description |
| :--- | :--- | :--- |
| `GET /health` | — | Lightweight liveness and DB readiness probe (`SELECT 1`); returns `status`, `db_mode`, `workers_in_api`, `timestamp` (`503` on DB failure) |
| `GET /api/overview` | `window`: `1h \| 24h \| all` (default `24h`) | Latest Twitch snapshot, latest `TTWO` stock tick, windowed & all-time social counts, bug/leak counts, active alert count, topic & sentiment breakdown |
| `GET /api/world-demand` | — | Latest Demand Index (`0–100`) and YouTube/Twitch/Wikipedia components across all tracked countries, ranked descending |
| `GET /api/timeseries` | `limit`: `1..5000` (default `500`) | Historical Twitch viewers/channels, `TTWO` price/volume, 5-step Holt forecast (`twitch_forecast`) with 80%/95% intervals, and `forecast_metrics` (`MAPE`, `RMSE`) |
| `GET /api/posts` | `limit`: `1..500` (default `50`), `topic` (max 64 chars), `keyword` (max 120 chars) | Recent Bluesky posts filtered by exact `topic_tag` and/or case-insensitive substring `keyword` |
| `GET /api/news` | `limit`: `1..200` (default `15`) | Recent Google News GTA VI headlines with source, publish time, URL, and sentiment score |
| `GET /api/alerts` | `limit`: `1..200` (default `10`) | Recent statistical EWMA Z-score spike alerts with `is_recent` (last 24h) flag and parsed driver `context` JSON |
| `GET /api/insights` | — | Executive intelligence cards (`DEMAND LEADER`, `GLOBAL REACH`, `COMMUNITY MOOD`, `VIRAL BUZZ`), top 14 trending keywords, and 20-bucket minute post velocity timeline |
| `GET /api/correlation` | — | Hourly UTC Pearson correlations (`twitch_vs_price`, `twitch_vs_return`, `social_vs_volume`, `sentiment_vs_return`) and `-3..+3h` lead-lag scan vs. `TTWO` |
| `GET /api/country/{region_code}` | `region_code`: `2..10` alphanumeric/`_`/`-` (e.g. `US`, `IN`, `GB`) | Country demand breakdown, YouTube dominance %, trending GTA VI views, and top 5 deduplicated trending videos (`ROW_NUMBER()` over `fetched_at DESC`) |
| `GET /api/system-health` | — | Row counts across all 8 tables, DuckDB file + WAL size, per-source ingestion status (`CONNECTED`/`LIVE`/`MISSING_KEY`/`IDLE`), and compute telemetry |
| `GET /api/stream` | — | Server-Sent Events (`text/event-stream`) emitting `connected`, `post`, and `refresh` events with 20s keep-alive heartbeats |

---

## Database Schema (8 Tables)

Defined in [`backend/db/schema.sql`](file:///e:/gta6-pulse/backend/db/schema.sql) and compatible with both DuckDB and PostgreSQL DDL:

| Table | Primary Key / Granularity | Key Columns | Purpose |
| :--- | :--- | :--- | :--- |
| `twitch_snapshots` | Append-only time series | `fetched_at`, `total_viewers`, `active_channels`, `top_language`, `language_breakdown_json` | Minute-level Twitch *Grand Theft Auto VI* viewership & language split |
| `live_posts` | `post_id` (`VARCHAR PRIMARY KEY`) | `post_id`, `received_at`, `author_did`, `lang`, `text`, `sentiment_score`, `sentiment_label`, `topic_tag` | Real-time Bluesky posts with NLP sentiment & topic classification |
| `news_items` | `link` (`VARCHAR PRIMARY KEY`) | `link`, `fetched_at`, `title`, `source`, `published_at`, `sentiment_score` | Deduplicated Google News GTA VI headlines & headline sentiment |
| `stock_ticks` | Append-only hourly bars | `fetched_at`, `ticker`, `price`, `change_pct`, `volume` | 5-day hourly `TTWO` (Take-Two Interactive) market price & volume |
| `regional_signals` | Append-only regional metrics | `fetched_at`, `region_code`, `source`, `metric_name`, `metric_value` | Raw YouTube dominance/views, Twitch language viewers, and Wikipedia pageviews |
| `demand_index_snapshots` | Append-only country scores | `computed_at`, `region_code`, `demand_score`, `twitch_component`, `youtube_component`, `wiki_component` | Computed 0–100 Global Demand Index and normalized sub-components |
| `spike_alerts` | Append-only anomaly log | `detected_at`, `metric_name`, `current_value`, `baseline_mean`, `z_score`, `summary`, `context_json` | Statistical EWMA Z-score surge/drop alerts with driver context |
| `youtube_trending_videos` | Append-only video snapshots | `fetched_at`, `region_code`, `video_id`, `title`, `channel_title`, `view_count`, `like_count` | Historical top-5 trending GTA VI YouTube videos per country |

---

## Data Science Methods

### 1. Global Demand Index (`backend/analytics/demand_index.py`)
- **Weights**: Combines **YouTube (`0.65`)** (`0.65 * dominance_pct + 0.35 * gta6_views`), **Twitch (`0.20`)**, and **Wikipedia (`0.15`)** across 13 markets in `COUNTRY_MAP`, applying a single-source denominator floor (`max(weight_total, 0.65)`) so partial-coverage countries (such as `RU`, which lacks YouTube/Wikipedia targets) do not artificially outrank full-coverage markets.
- **Cross-Region Normalization (`normalize_cross_region`)**: Blends cross-region min-max scaling (`0.65` weight, using `log1p` for heavy-tailed view/viewer counts and linear scaling for YouTube dominance `%`) with tie-aware average percentile ranks (`0.35` weight via `_percentile_ranks()`). Shared language tiers (e.g. English-speaking markets sharing `EN` Twitch and `US_EN` Wikipedia keys) receive tied average percentile scores rather than saturating at `99–100`.

### 2. Multilingual Sentiment & Topic Modeling (`backend/analytics/sentiment_bugs.py`)
- **Sentiment Pipeline**: Uses `cardiffnlp/twitter-xlm-roberta-base-sentiment` (`512`-token truncation) with automatic fallback to `cardiffnlp/twitter-roberta-base-sentiment-latest` and `vaderSentiment` (or neutral `0.0`) if transformer weights are unavailable.
- **Topic Classification**: Routes English/unknown posts to `valhalla/distilbart-mnli-12-3` (`EN_HYPOTHESIS_TEMPLATE`) and non-English posts to `MoritzLaurer/mDeBERTa-v3-base-mnli-xnli` (`MULTI_HYPOTHESIS_TEMPLATE`).
- **Threshold Tuning & Keyword Fallback**: Uses `DEFAULT_MIN_CONFIDENCE = 0.24` (`0.36` EN / `0.32` multilingual for threat tags `Bugs/Crashes` and `Leaks/Security`). `select_topic_from_zero_shot()` inspects the runner-up label when top-1 is `"General"`. Any post still tagged `"General"` passes through `classify_topic_keywords()`—priority-ordered English and multilingual regex rules—before returning one of the 7 exact topic tags: `Leaks/Security`, `Bugs/Crashes`, `Performance/FPS`, `Pricing/Editions`, `Spoilers/Story`, `Hype/Praise`, `General`.

### 3. Short-Horizon Viewership Forecasting (`backend/analytics/forecaster.py`)
- **Contiguous Grid**: Isolates the latest contiguous Twitch session (splitting at gaps `> 30 min`) and resamples onto a uniform **2-minute grid** with linear interpolation (`_extract_contiguous_grid()`).
- **Model & Intervals**: Fits damped Holt's Linear Trend (`statsmodels.tsa.holtwinters.Holt`, falling back to undamped if optimization fails) via `forecast_from_rows()` to predict the next 5 steps (`+10 min`). Computes analytical $h$-step forecast error standard deviations ($\sigma_h$) to produce **80%** ($\pm 1.2816\,\sigma_h$) and **95%** ($\pm 1.9600\,\sigma_h$) prediction intervals.
- **Backtesting**: Runs walk-forward holdout validation (`_backtest_holt()`) on the trailing holdout window (up to 5 steps) to report live `MAPE` (%) and `RMSE`.

### 4. Four-Stream EWMA Anomaly Detection (`backend/analytics/anomaly_detector.py`)
- **Monitored Streams**: `run_anomaly_checks()` evaluates four metrics:
  1. `twitch_live_viewers`
  2. `ttwo_stock_volume`
  3. `ttwo_price_change_pct`
  4. `bluesky_posts_per_min` (bucketed into UTC 1-minute counts via `aggregate_posts_per_minute()`)
- **EWMA Z-Score (`compute_ewma_zscore`)**: Requires at least 6 snapshots; computes trailing EWMA mean and std (`EWMA_SPAN = 15`, `TRAILING_WINDOW = 40`) and triggers when `|Z| >= 2.0`.
- **Context & Deduplication**: `_gather_spike_context()` attaches `snapshot_ts`, concurrent 60-minute post count, top 3 hashtags/keywords, dominant non-General topic, latest news headline, and cross-signal values in `context_json`. `_is_duplicate_alert()` compares both metric values and `snapshot_ts` so identical or older bars are never double-alerted.

### 5. Hype vs. Market Correlation (`backend/analytics/correlation.py`)
- **Hourly Alignment**: Floors Twitch snapshots, Bluesky posts, and `TTWO` stock bars to UTC 1-hour buckets (`dt.floor("1h")`) and computes hourly `TTWO` percentage returns.
- **Statistical Tests**: Runs `scipy.stats.pearsonr` (`n >= 4`, non-zero variance, `significant = p < 0.05`) across 4 pairs (`twitch_vs_price`, `twitch_vs_return`, `social_vs_volume`, `sentiment_vs_return`) and scans hourly lags from `-3` to `+3` hours (`_lead_lag_scan()`) to identify whether hype leads or lags `TTWO` returns.

---

## Screenshots

Store captured UI screenshots in `docs/screenshots/` (see [`docs/SCREENSHOTS.md`](file:///e:/gta6-pulse/docs/SCREENSHOTS.md) for viewport and state instructions):

| View | Preview Path | Caption |
| :--- | :--- | :--- |
| **Main Dashboard** | `docs/screenshots/dashboard-overview.png` | Global Demand Choropleth Map, 2-min Twitch Forecast with 80%/95% CI, and Live News Feed |
| **Analytics & Correlation** | `docs/screenshots/analytics-correlation.png` | Sentiment Split, Topic Distribution, Trending Keywords, and TTWO Pearson / Lead-Lag Matrix |
| **Live Firehose & Reports** | `docs/screenshots/reports-firehose-alerts.png` | Filterable Bluesky Firehose, 4-Stream EWMA Spike Alerts, and Country Demand Inspector |
| **Datasets & System Health** | `docs/screenshots/datasets-health.png` | Source Ingestion Telemetry, Storage Metrics across 8 Tables, and Filtered CSV/JSON Export |
| **AI Executive Insights** | `docs/screenshots/ai-insights.png` | Automated Executive Cards (Demand Leader, Global Reach, Community Mood, Viral Buzz) & Minute Velocity |

---

## Production Deployment

Full step-by-step instructions live in [`docs/DEPLOYMENT.md`](file:///e:/gta6-pulse/docs/DEPLOYMENT.md). Summary:

- **Frontend on Vercel** ([`vercel.json`](file:///e:/gta6-pulse/vercel.json)):
  - Root directory: repository root using `vercel.json` (which builds `frontend/` into `frontend/dist` with SPA rewrites), or set Vercel Root Directory to `frontend` using its Vite preset.
  - Set environment variable `VITE_API_BASE` to your public backend URL (e.g. `https://gta6-pulse-api.onrender.com`, no trailing slash needed).
- **Backend + Collector Worker on Render / Railway + Supabase Postgres** ([`render.yaml`](file:///e:/gta6-pulse/render.yaml)):
  - Provision a **Supabase PostgreSQL** database and copy its direct/session `DATABASE_URL`.
  - Deploy two backend services:
    1. **API Web Service**: `DB_MODE=postgres`, `DATABASE_URL`, `RUN_WORKERS_IN_API=false`, `ALLOWED_ORIGINS=https://<your-vercel-app>.vercel.app` (lightweight install skipping `torch`/`transformers`/`sentencepiece`).
    2. **Collector Background Worker**: `DB_MODE=postgres`, `DATABASE_URL`, `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET`, `YOUTUBE_API_KEY`, running `python run_collectors.py` with full ML dependencies.

---

## Known Limitations & Future Work

1. **PostgreSQL SQL Dialect in `insights_engine.py`**: Line 135 of [`backend/analytics/insights_engine.py`](file:///e:/gta6-pulse/backend/analytics/insights_engine.py#L135) uses DuckDB's `STRFTIME(received_at, '%H:%M')`. PostgreSQL does not provide `STRFTIME` (it uses `TO_CHAR(received_at, 'HH24:MI')`), so `GET /api/insights` will raise a SQL function error under `DB_MODE=postgres` until dialect-branched in code.
2. **DuckDB Single-Writer Process Lock**: DuckDB permits only one writer OS process at a time. Multi-process setups (`uvicorn` + `run_collectors.py`, or `docker-compose.yml` running `api` + `collectors`) must use `DB_MODE=postgres` with `DATABASE_URL`, or run single-process DuckDB (`RUN_WORKERS_IN_API=true`).
3. **Legacy Workspace `.zip` Archives**: Existing archives (`data/data.zip`, `backend/backend.zip`, `frontend/frontend.zip`) remain in the workspace tree; review and remove them before pushing a clean public Git history.
4. **Process-Local SSE & Telemetry**: `sse_clients` and `RUNTIME_TELEMETRY` in `backend/api/main.py` are held in memory. When `RUN_WORKERS_IN_API=false`, `GET /api/stream` will not receive real-time events from a separate `run_collectors.py` worker (the frontend automatically falls back to 30s polling via `useAutoRefresh`). Scaling to multiple API replicas would require Redis or PostgreSQL `LISTEN/NOTIFY`.
5. **Transformer Cold-Start Size**: Running live NLP loads `cardiffnlp/twitter-xlm-roberta-base-sentiment`, `valhalla/distilbart-mnli-12-3`, and `MoritzLaurer/mDeBERTa-v3-base-mnli-xnli` from Hugging Face (~1.5–2 GB total); pre-warming or mounting a persistent Hugging Face cache is recommended in production.
6. **Public Read Endpoints**: `/api/*` endpoints currently have no authentication or rate limiting; add API gateway throttling or auth middleware before exposing at high traffic.
