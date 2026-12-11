-- 1. Minute-by-minute Twitch viewership & language split
CREATE TABLE IF NOT EXISTS twitch_snapshots (
    fetched_at TIMESTAMP NOT NULL,
    total_viewers INTEGER NOT NULL,
    active_channels INTEGER NOT NULL,
    top_language VARCHAR,
    language_breakdown_json TEXT
);

-- 2. Live Bluesky posts + instant NLP sentiment & category
CREATE TABLE IF NOT EXISTS live_posts (
    post_id VARCHAR PRIMARY KEY,
    received_at TIMESTAMP NOT NULL,
    author_did VARCHAR,
    lang VARCHAR,
    text TEXT NOT NULL,
    sentiment_score DOUBLE PRECISION,
    sentiment_label VARCHAR,
    topic_tag VARCHAR
);

-- 3. Breaking news headlines & official updates
CREATE TABLE IF NOT EXISTS news_items (
    link VARCHAR PRIMARY KEY,
    fetched_at TIMESTAMP NOT NULL,
    title TEXT NOT NULL,
    source VARCHAR,
    published_at VARCHAR,
    sentiment_score DOUBLE PRECISION
);

-- 4. Take-Two Interactive (TTWO) market reaction
CREATE TABLE IF NOT EXISTS stock_ticks (
    fetched_at TIMESTAMP NOT NULL,
    ticker VARCHAR NOT NULL,
    price DOUBLE PRECISION NOT NULL,
    change_pct DOUBLE PRECISION,
    volume BIGINT
);

-- 5. Country / language demand signals (YouTube + Wikipedia + Twitch)
CREATE TABLE IF NOT EXISTS regional_signals (
    fetched_at TIMESTAMP NOT NULL,
    region_code VARCHAR NOT NULL,
    source VARCHAR NOT NULL,
    metric_name VARCHAR NOT NULL,
    metric_value DOUBLE PRECISION NOT NULL
);

-- 6. Computed Global Demand Index (0-100) per country
CREATE TABLE IF NOT EXISTS demand_index_snapshots (
    computed_at TIMESTAMP NOT NULL,
    region_code VARCHAR NOT NULL,
    demand_score DOUBLE PRECISION NOT NULL,
    twitch_component DOUBLE PRECISION,
    youtube_component DOUBLE PRECISION,
    wiki_component DOUBLE PRECISION
);

-- 7. Statistical spike / anomaly alerts (Z-score / EWMA)
CREATE TABLE IF NOT EXISTS spike_alerts (
    detected_at TIMESTAMP NOT NULL,
    metric_name VARCHAR NOT NULL,
    current_value DOUBLE PRECISION NOT NULL,
    baseline_mean DOUBLE PRECISION NOT NULL,
    z_score DOUBLE PRECISION NOT NULL,
    summary TEXT,
    context_json TEXT
);

ALTER TABLE spike_alerts ADD COLUMN IF NOT EXISTS context_json TEXT;


-- 8. Top trending GTA 6 YouTube videos per country
CREATE TABLE IF NOT EXISTS youtube_trending_videos (
    fetched_at TIMESTAMP NOT NULL,
    region_code VARCHAR NOT NULL,
    video_id VARCHAR NOT NULL,
    title TEXT NOT NULL,
    channel_title VARCHAR,
    view_count BIGINT,
    like_count BIGINT
);