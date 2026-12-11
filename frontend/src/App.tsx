import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAutoRefresh } from "./hooks/useAutoRefresh";
import { useOverview } from "./hooks/useOverview";
import { usePosts } from "./hooks/usePosts";
import { usePulseData } from "./hooks/usePulseData";
import { useSSEStream } from "./hooks/useSSEStream";
import { useWorldDemand } from "./hooks/useWorldDemand";
import type { ChartTimeRange, LivePost, NavTab, OverviewWindow } from "./lib/api";
import { filterTimeseries } from "./lib/format";
import { AnalyticsSection } from "./sections/AnalyticsSection";
import { DashboardSection } from "./sections/DashboardSection";
import { DatasetsSection } from "./sections/DatasetsSection";
import { InsightsSection } from "./sections/InsightsSection";
import { KpiSummaryRow } from "./sections/KpiSummaryRow";
import { OfflineBanner } from "./sections/OfflineBanner";
import { ReportsSection } from "./sections/ReportsSection";
import { SidebarNav } from "./sections/SidebarNav";

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>("Dashboard");
  const [overviewWindow, setOverviewWindow] = useState<OverviewWindow>("24h");
  const [timeRange, setTimeRange] = useState<ChartTimeRange>("24H");
  const [selectedCountry, setSelectedCountry] = useState<string>("IN");
  const [selectedTopic, setSelectedTopic] = useState<string>("All");
  const [selectedKeyword, setSelectedKeyword] = useState<string>("");
  const [fallbackNow] = useState<number>(() => Date.now());

  const inspectorRef = useRef<HTMLDivElement | null>(null);
  const topicRef = useRef(selectedTopic);
  const keywordRef = useRef(selectedKeyword);

  useEffect(() => { topicRef.current = selectedTopic; }, [selectedTopic]);
  useEffect(() => { keywordRef.current = selectedKeyword; }, [selectedKeyword]);

  const overviewHook = useOverview(overviewWindow);
  const worldHook = useWorldDemand();
  const pulseHook = usePulseData();
  const postsHook = usePosts(selectedTopic, selectedKeyword);

  const refreshAll = useCallback(() => {
    overviewHook.refresh();
    worldHook.refresh();
    pulseHook.refresh();
    postsHook.refresh();
  }, [overviewHook, worldHook, pulseHook, postsHook]);

  const handleSsePost = useCallback(
    (newPost: LivePost) => {
      postsHook.prependPost(newPost, topicRef.current, keywordRef.current);
      overviewHook.incrementWithPost(newPost);
    },
    [postsHook, overviewHook]
  );

  const { sseLive } = useSSEStream({ onPost: handleSsePost, onRefresh: refreshAll });
  useAutoRefresh(refreshAll, sseLive ? 120000 : 30000, true);

  const referenceNow = pulseHook.lastUpdated ?? fallbackNow;
  const filteredTimeseries = useMemo(
    () => filterTimeseries(pulseHook.timeseries, timeRange, referenceNow),
    [pulseHook.timeseries, timeRange, referenceNow]
  );

  const handleInspectCountry = useCallback(() => {
    setActiveTab("Reports");
    setTimeout(() => {
      inspectorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 80);
  }, []);

  const handleSelectTopicFromChart = useCallback((topic: string) => {
    setSelectedTopic(topic);
    setActiveTab("Reports");
  }, []);

  const handleSelectKeywordFromChart = useCallback((word: string) => {
    setSelectedKeyword(word);
    if (word) setActiveTab("Reports");
  }, []);

  const handleResetFilters = useCallback(() => {
    setSelectedTopic("All");
    setSelectedKeyword("");
  }, []);

  const combinedError =
    overviewHook.error || worldHook.error || pulseHook.error || postsHook.error;
  const lastUpdated =
    [overviewHook.lastUpdated, worldHook.lastUpdated, pulseHook.lastUpdated, postsHook.lastUpdated]
      .filter((t): t is number => t !== null)
      .sort((a, b) => b - a)[0] ?? null;
  const liveAlertsCount =
    overviewHook.overview?.social?.active_alerts_24h ??
    pulseHook.alerts.filter((a) => a.is_recent).length;

  return (
    <div
      className="flex flex-col md:flex-row min-h-screen md:h-screen w-full text-slate-100 overflow-x-hidden md:overflow-hidden relative"
      style={{
        backgroundImage: "url('/bg-city.png')",
        backgroundSize: "cover",
        backgroundPosition: "center",
        backgroundRepeat: "no-repeat",
      }}
    >
      <div className="absolute inset-0 bg-[#07030e]/20 z-0 pointer-events-none" />
      <SidebarNav activeTab={activeTab} onSelectTab={setActiveTab} sseLive={sseLive} />

      <main className="flex-1 md:overflow-y-auto relative z-10 scroll-smooth">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 sm:py-8 min-h-full flex flex-col gap-6">
          <OfflineBanner
            error={combinedError}
            lastUpdated={lastUpdated}
            onRetry={refreshAll}
            retrying={overviewHook.loading || worldHook.loading || pulseHook.loading}
          />
          <KpiSummaryRow
            overview={overviewHook.overview}
            overviewWindow={overviewWindow}
            onChangeWindow={setOverviewWindow}
            twitchSeries={pulseHook.timeseries.twitch}
            stockSeries={pulseHook.timeseries.stock}
            liveAlertsCount={liveAlertsCount}
            loading={overviewHook.initialLoading}
            error={overviewHook.error}
            onRetry={overviewHook.refresh}
          />
          {activeTab === "Dashboard" && (
            <DashboardSection
              countries={worldHook.countries}
              selectedCountry={selectedCountry}
              onSelectCountry={setSelectedCountry}
              onInspectCountry={handleInspectCountry}
              worldLoading={worldHook.initialLoading}
              worldError={worldHook.error}
              onRetryWorld={worldHook.refresh}
              filteredTimeseries={filteredTimeseries}
              forecastMetrics={pulseHook.forecastMetrics}
              timeRange={timeRange}
              onChangeTimeRange={setTimeRange}
              news={pulseHook.news}
              pulseLoading={pulseHook.initialLoading}
              pulseError={pulseHook.error}
              onRetryPulse={pulseHook.refresh}
            />
          )}
          {activeTab === "Analytics" && (
            <AnalyticsSection
              overview={overviewHook.overview}
              keywords={pulseHook.keywords}
              postTimeline={pulseHook.postTimeline}
              correlation={pulseHook.correlation}
              selectedTopic={selectedTopic}
              selectedKeyword={selectedKeyword}
              onSelectTopicFromChart={handleSelectTopicFromChart}
              onSelectKeywordFromChart={handleSelectKeywordFromChart}
              onClearKeyword={() => setSelectedKeyword("")}
              onClearAllFilters={handleResetFilters}
              onOpenReports={() => setActiveTab("Reports")}
              loading={overviewHook.initialLoading || pulseHook.initialLoading}
            />
          )}
          {activeTab === "Reports" && (
            <ReportsSection
              posts={postsHook.posts}
              postsLoading={postsHook.initialLoading}
              postsError={postsHook.error}
              onRetryPosts={postsHook.refresh}
              selectedTopic={selectedTopic}
              onSelectTopic={setSelectedTopic}
              selectedKeyword={selectedKeyword}
              onChangeKeyword={setSelectedKeyword}
              alerts={pulseHook.alerts}
              alertsLoading={pulseHook.initialLoading}
              countries={worldHook.countries}
              selectedCountry={selectedCountry}
              onSelectCountry={setSelectedCountry}
              inspectorRef={inspectorRef}
            />
          )}
          {activeTab === "Datasets" && (
            <DatasetsSection
              systemHealth={pulseHook.systemHealth}
              overview={overviewHook.overview}
              twitchCount={pulseHook.timeseries.twitch.length}
              stockCount={pulseHook.timeseries.stock.length}
              sseLive={sseLive}
              posts={postsHook.posts}
              selectedTopic={selectedTopic}
              selectedKeyword={selectedKeyword}
              onResetFilters={handleResetFilters}
              loading={pulseHook.initialLoading}
            />
          )}
          {activeTab === "AI Insights" && (
            <InsightsSection
              insights={pulseHook.insights}
              loading={pulseHook.initialLoading}
            />
          )}
        </div>
      </main>
    </div>
  );
}
