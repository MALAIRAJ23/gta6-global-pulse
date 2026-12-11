export const API_BASE: string = (
  import.meta.env.VITE_API_BASE || "http://127.0.0.1:8000"
).replace(/\/+$/, "");

export type NavTab =
  | "Dashboard"
  | "Analytics"
  | "Reports"
  | "Datasets"
  | "AI Insights";

export type OverviewWindow = "1h" | "24h" | "all";
export type ChartTimeRange = "1H" | "24H" | "7D";

export const TOPICS = [
  "All",
  "Hype/Praise",
  "Bugs/Crashes",
  "Leaks/Security",
  "Performance/FPS",
  "Pricing/Editions",
  "Spoilers/Story",
] as const;

export const ISO_TO_MAP_NAME: Record<string, string> = {
  US: "United States of America",
  GB: "United Kingdom",
  CA: "Canada",
  AU: "Australia",
  IN: "India",
  DE: "Germany",
  FR: "France",
  ES: "Spain",
  IT: "Italy",
  BR: "Brazil",
  MX: "Mexico",
  JP: "Japan",
  RU: "Russia",
};

export interface CountryDemand {
  region_code: string;
  demand_score: number;
  youtube: number;
  twitch: number;
  wiki: number;
  computed_at: string;
}

export interface TwitchPoint {
  time: string;
  viewers: number;
  channels: number;
}

export interface StockPoint {
  time: string;
  price: number;
  volume: number;
}

export interface TwitchForecastPoint {
  time: string;
  predicted_viewers: number;
  lower_80?: number;
  upper_80?: number;
  lower_95?: number;
  upper_95?: number;
}

export interface ForecastMetrics {
  mape: number | null;
  rmse: number | null;
  sample_size: number;
  grid_interval_min: number;
}

export interface TimeseriesData {
  twitch: TwitchPoint[];
  stock: StockPoint[];
  twitch_forecast: TwitchForecastPoint[];
  forecast_metrics?: ForecastMetrics | null;
}

export interface CorrelationMetric {
  r: number | null;
  p_value: number | null;
  n: number;
  significant: boolean;
}

export interface CorrelationData {
  status: string;
  overlap_hours: number;
  stock_hours?: number;
  twitch_vs_price: CorrelationMetric | null;
  twitch_vs_return: CorrelationMetric | null;
  social_vs_volume: CorrelationMetric | null;
  sentiment_vs_return: CorrelationMetric | null;
  best_lead_lag: ({ lag_hours: number } & CorrelationMetric) | null;
}

export interface AlertContext {
  concurrent_posts_60m: number;
  top_keywords: string[];
  top_topic: string | null;
  latest_news: { title: string; source: string } | null;
  cross_signal: string | null;
}

export interface SpikeAlert {
  detected_at: string;
  metric_name: string;
  current_value: number;
  baseline_mean: number;
  z_score: number;
  summary: string;
  is_recent?: boolean;
  context?: AlertContext | null;
}

export interface TopicItem {
  topic: string;
  count: number;
}

export interface KeywordItem {
  word: string;
  count: number;
}

export interface PostTimelinePoint {
  minute: string;
  posts: number;
  avg_sentiment: number;
}

export interface TwitchOverview {
  fetched_at: string;
  total_viewers: number;
  active_channels: number;
  top_language: string;
  languages: Record<string, number>;
}

export interface StockOverview {
  fetched_at: string;
  ticker: string;
  price: number;
  change_pct: number;
  volume: number;
}

export interface SocialOverview {
  total_posts: number;
  all_time_posts?: number;
  avg_sentiment: number;
  bug_posts: number;
  leak_posts: number;
  bug_posts_total?: number;
  leak_posts_total?: number;
  active_alerts_24h: number;
  active_alerts?: number;
  topics: TopicItem[];
  sentiments: Record<string, number>;
}

export interface OverviewData {
  window?: string;
  twitch: TwitchOverview | null;
  stock: StockOverview | null;
  social: SocialOverview;
}

export interface LivePost {
  post_id: string;
  received_at: string;
  lang: string;
  text: string;
  sentiment_score: number;
  sentiment_label: string;
  topic_tag: string;
}

export interface NewsItem {
  title: string;
  source: string;
  published_at: string;
  link: string;
  sentiment_score: number;
}

export interface InsightCard {
  tag: string;
  title: string;
  detail: string;
  tone: string;
}

export interface InsightsResponse {
  insights: InsightCard[];
  keywords: KeywordItem[];
  post_timeline: PostTimelinePoint[];
}

export interface SourceStatus {
  name: string;
  status: string;
  last_at: string | null;
  records: number;
}

export interface SystemHealthData {
  storage: {
    mode: string;
    db_file_size_bytes: number | null;
    tables: Record<string, number>;
  };
  sources: SourceStatus[];
  compute: {
    worker_status: string;
    uptime_seconds: number;
    sse_clients: number;
    avg_nlp_latency_ms: number | null;
    posts_session: number;
    last_cycle_at: string | null;
    last_error: string | null;
  };
}

export interface TopVideo {
  video_id: string;
  title: string;
  channel: string;
  views: number;
  likes: number;
  url: string;
}

export interface CountryDetails {
  region_code: string;
  demand: {
    demand_score: number;
    youtube: number;
    twitch: number;
    wiki: number;
    computed_at: string;
  } | null;
  youtube_dominance_pct: number | null;
  youtube_trending_views: number;
  top_videos: TopVideo[];
}

export async function fetchJson<T>(
  path: string,
  signal?: AbortSignal,
  baseUrl: string = API_BASE
): Promise<T> {
  const res = await fetch(`${baseUrl}${path}`, { signal });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} (${path})`);
  }
  return (await res.json()) as T;
}

export function getOverview(window: OverviewWindow, signal?: AbortSignal) {
  return fetchJson<OverviewData>(`/api/overview?window=${window}`, signal);
}

export async function getWorldDemand(signal?: AbortSignal) {
  const data = await fetchJson<{ countries?: CountryDemand[] }>(
    "/api/world-demand",
    signal
  );
  return data.countries || [];
}

export function getTimeseries(limit = 500, signal?: AbortSignal) {
  return fetchJson<TimeseriesData>(`/api/timeseries?limit=${limit}`, signal);
}

export async function getPosts(
  {
    limit = 60,
    topic,
    keyword,
  }: { limit?: number; topic?: string; keyword?: string },
  signal?: AbortSignal
) {
  const params = new URLSearchParams({ limit: String(limit) });
  if (topic && topic !== "All") params.set("topic", topic);
  if (keyword && keyword.trim()) params.set("keyword", keyword.trim());
  const data = await fetchJson<{ posts?: LivePost[] }>(
    `/api/posts?${params.toString()}`,
    signal
  );
  return data.posts || [];
}

export async function getNews(limit = 12, signal?: AbortSignal) {
  const data = await fetchJson<{ news?: NewsItem[] }>(
    `/api/news?limit=${limit}`,
    signal
  );
  return data.news || [];
}

export async function getAlerts(limit = 6, signal?: AbortSignal) {
  const data = await fetchJson<{ alerts?: SpikeAlert[] }>(
    `/api/alerts?limit=${limit}`,
    signal
  );
  return data.alerts || [];
}

export function getInsights(signal?: AbortSignal) {
  return fetchJson<InsightsResponse>("/api/insights", signal);
}

export function getCorrelation(signal?: AbortSignal) {
  return fetchJson<CorrelationData>("/api/correlation", signal);
}

export function getSystemHealth(signal?: AbortSignal) {
  return fetchJson<SystemHealthData>("/api/system-health", signal);
}

export function getCountryDetails(
  regionCode: string,
  signal?: AbortSignal,
  baseUrl: string = API_BASE
) {
  return fetchJson<CountryDetails>(
    `/api/country/${encodeURIComponent(regionCode)}`,
    signal,
    baseUrl
  );
}
