# Cross-Agent Coordination Notes

## From `frontend-refactor` (Agent 4)
- **Env Variable Contract**: `frontend/src/lib/api.ts` reads `import.meta.env.VITE_API_BASE || "http://127.0.0.1:8000"`. In Docker/production setups (`README`/deployment), build or pass `VITE_API_BASE` pointing to the backend API origin (with no trailing slash required; trailing slashes are stripped).
- **Backend API Endpoints Consumed**:
  - `GET /api/overview?window={1h|24h|all}`
  - `GET /api/world-demand`
  - `GET /api/timeseries?limit=500`
  - `GET /api/posts?limit=60&topic=...&keyword=...`
  - `GET /api/news?limit=12`
  - `GET /api/alerts?limit=6`
  - `GET /api/insights`
  - `GET /api/correlation`
  - `GET /api/system-health`
  - `GET /api/country/{region_code}`
  - `GET /api/stream` (SSE events: `connected`, `post`, `refresh`)
- **Frontend Verification**: `cd frontend && npm run lint && npm run build` passes with 0 warnings and 0 errors (`App.tsx` is 190 lines).


## From `data-science` (Agent 3)
- **YouTube Snapshot Preservation (`youtube_trending_videos`)**: `backend/collectors/youtube_collector.py` no longer executes `DELETE FROM youtube_trending_videos WHERE region_code = ?` on each run; it appends timestamped snapshots (`fetched_at`).
  - **Requested change for `backend-api` (`backend/api/main.py`)**: Update `GET /api/country/{region_code}` (`youtube_trending_videos` query) to pull from the latest snapshot (e.g., `WHERE region_code = ? AND fetched_at = (SELECT MAX(fetched_at) FROM youtube_trending_videos WHERE region_code = ?) ORDER BY view_count DESC LIMIT 5`, which works in both DuckDB and PostgreSQL) so accumulating snapshots do not cause duplicate `video_id` entries in `top_videos`.
- **`pytest` in `backend/venv` & `requirements.txt`**: Installed `pytest==9.2.0` into `backend/venv` to run `backend/tests/`. Please include `pytest>=9.0.0` (or note it as a test/dev dependency in `backend/requirements.txt`).
- **4-Stream Anomaly Monitoring (`spike_alerts`)**: `anomaly_detector.run_anomaly_checks()` now monitors `twitch_live_viewers`, `ttwo_stock_volume`, `ttwo_price_change_pct`, and `bluesky_posts_per_min` using the existing `spike_alerts` schema and `context_json` payload (with `snapshot_ts` added inside `context_json`).


## From `backend-api` (Agent 2)
- **Worker Split (`RUN_WORKERS_IN_API`) & DuckDB Lock Note (for Agent 5 / Docs & Docker)**:
  - `backend/api/main.py` supports `RUN_WORKERS_IN_API` (default `true`). When `true`, the FastAPI lifespan runs `bluesky_background_worker` and `periodic_collectors_worker` in-process (ideal for single-process local dev with DuckDB).
  - When `RUN_WORKERS_IN_API=false`, the API skips starting background workers and lazy-skips importing `torch`/`transformers` ML pipelines, serving read/analytics queries only while `backend/run_collectors.py` runs collection + NLP + analytics separately.
  - **Important DuckDB Caveat**: DuckDB enforces a single-writer process lock across OS processes. In `docker-compose.yml`, the `api` service sets `RUN_WORKERS_IN_API: "false"` and `collectors` runs `python run_collectors.py`. For multi-container/multi-process deployments (`api` + `collectors` running concurrently), set `DB_MODE=postgres` with `DATABASE_URL` in `backend/.env`. For local single-node DuckDB, run the API alone with `RUN_WORKERS_IN_API=true` (or run `run_collectors.py --once` when the API is stopped).
- **Standalone Collector Runner (`backend/run_collectors.py`)**:
  - Uses `APScheduler` (`AsyncIOScheduler`) + structured logging for Twitch (60s), Stock (300s), News/Wiki (900s), and YouTube (3600s), running `compute_demand_index()` and `run_anomaly_checks()` after each cycle under an `asyncio.Lock`, plus concurrent Bluesky Jetstream streaming and graceful `SIGINT`/`SIGTERM` shutdown. Supports `--once` for single-cycle execution.
  - Intervals can be overridden via `TWITCH_INTERVAL_SECONDS`, `STOCK_INTERVAL_SECONDS`, `NEWS_WIKI_INTERVAL_SECONDS`, and `YOUTUBE_INTERVAL_SECONDS`.
- **API Hardening & Endpoints**:
  - Added `GET /health` liveness/readiness probe alongside existing `GET /api/system-health`.
  - Replaced `allow_origins=["*"]` with env-driven `ALLOWED_ORIGINS` (comma-separated; defaults to `http://localhost:5173,http://127.0.0.1:5173`).
  - Added FastAPI `Query`/`Path` validation bounds on `window`, `limit`, `topic`, `keyword`, and `region_code`.
  - Updated `GET /api/country/{region_code}` to deduplicate `youtube_trending_videos` by `video_id` using `ROW_NUMBER() OVER (PARTITION BY video_id ORDER BY fetched_at DESC)` so historical snapshots added by `youtube_collector.py` never produce duplicate top videos.
- **Dependencies & Testing**:
  - `backend/requirements.txt` pins exact versions matching `backend/venv` (including `scipy==1.15.3`), documents how to skip `transformers`/`torch`/`sentencepiece` for lightweight API-only installs (also wired into `backend/Dockerfile` via `ARG INSTALL_ML=true|false`), and notes `# pytest>=8.3.0` as a dev dependency for `backend/tests/`.
