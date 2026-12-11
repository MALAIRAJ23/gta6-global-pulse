import { useCallback, useEffect, useState } from "react";
import {
  getAlerts,
  getCorrelation,
  getInsights,
  getNews,
  getSystemHealth,
  getTimeseries,
  type CorrelationData,
  type ForecastMetrics,
  type InsightCard,
  type KeywordItem,
  type NewsItem,
  type PostTimelinePoint,
  type SpikeAlert,
  type StockPoint,
  type SystemHealthData,
  type TwitchForecastPoint,
  type TwitchPoint,
} from "../lib/api";

interface PulseDataState {
  settledNonce: number | null;
  timeseries: {
    twitch: TwitchPoint[];
    stock: StockPoint[];
    twitch_forecast: TwitchForecastPoint[];
  };
  forecastMetrics: ForecastMetrics | null;
  correlation: CorrelationData | null;
  news: NewsItem[];
  alerts: SpikeAlert[];
  insights: InsightCard[];
  keywords: KeywordItem[];
  postTimeline: PostTimelinePoint[];
  systemHealth: SystemHealthData | null;
  error: string | null;
  lastUpdated: number | null;
}

export function usePulseData() {
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [state, setState] = useState<PulseDataState>({
    settledNonce: null,
    timeseries: { twitch: [], stock: [], twitch_forecast: [] },
    forecastMetrics: null,
    correlation: null,
    news: [],
    alerts: [],
    insights: [],
    keywords: [],
    postTimeline: [],
    systemHealth: null,
    error: null,
    lastUpdated: null,
  });

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    Promise.allSettled([
      getTimeseries(500, signal),
      getNews(12, signal),
      getAlerts(6, signal),
      getInsights(signal),
      getSystemHealth(signal),
      getCorrelation(signal),
    ]).then((results) => {
      if (signal.aborted) return;

      const [tsRes, nwRes, alRes, inRes, healthRes, corrRes] = results;
      const coreFailures = [tsRes, nwRes, alRes, inRes].filter(
        (r) => r.status === "rejected"
      );

      setState((prev) => {
        const nextTs =
          tsRes.status === "fulfilled"
            ? {
                twitch: tsRes.value.twitch || [],
                stock: tsRes.value.stock || [],
                twitch_forecast: tsRes.value.twitch_forecast || [],
              }
            : prev.timeseries;

        const nextForecastMetrics =
          tsRes.status === "fulfilled"
            ? tsRes.value.forecast_metrics || null
            : prev.forecastMetrics;

        const nextNews =
          nwRes.status === "fulfilled" ? nwRes.value : prev.news;

        const nextAlerts =
          alRes.status === "fulfilled" ? alRes.value : prev.alerts;

        const nextInsights =
          inRes.status === "fulfilled"
            ? inRes.value.insights || []
            : prev.insights;
        const nextKeywords =
          inRes.status === "fulfilled"
            ? inRes.value.keywords || []
            : prev.keywords;
        const nextTimeline =
          inRes.status === "fulfilled"
            ? inRes.value.post_timeline || []
            : prev.postTimeline;

        const nextHealth =
          healthRes.status === "fulfilled"
            ? healthRes.value
            : prev.systemHealth;

        const nextCorr =
          corrRes.status === "fulfilled" ? corrRes.value : prev.correlation;

        const allCoreFailed = coreFailures.length === 4;
        const firstReason =
          coreFailures[0]?.status === "rejected"
            ? coreFailures[0].reason
            : null;
        const errMessage = allCoreFailed
          ? firstReason instanceof Error
            ? firstReason.message
            : "Backend API unreachable"
          : coreFailures.length > 0
            ? `${coreFailures.length} feed(s) failed to sync`
            : null;

        return {
          settledNonce: refreshNonce,
          timeseries: nextTs,
          forecastMetrics: nextForecastMetrics,
          correlation: nextCorr,
          news: nextNews,
          alerts: nextAlerts,
          insights: nextInsights,
          keywords: nextKeywords,
          postTimeline: nextTimeline,
          systemHealth: nextHealth,
          error: errMessage,
          lastUpdated: allCoreFailed ? prev.lastUpdated : Date.now(),
        };
      });
    });

    return () => controller.abort();
  }, [refreshNonce]);

  const refresh = useCallback(() => {
    setRefreshNonce((n) => n + 1);
  }, []);

  return {
    ...state,
    loading: state.settledNonce !== refreshNonce,
    initialLoading: state.settledNonce === null,
    refresh,
  };
}
