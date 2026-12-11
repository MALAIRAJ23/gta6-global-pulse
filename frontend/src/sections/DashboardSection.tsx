import {
  ArrowRight,
  BarChart3,
  ExternalLink,
  Globe2,
  Newspaper,
} from "lucide-react";
import { GlassCard, SectionErrorCard, SkeletonBlock } from "../components/GlassCard";
import { LiveTrendChart } from "../components/LiveTrendChart";
import { WorldDemandMap } from "../components/WorldDemandMap";
import {
  ISO_TO_MAP_NAME,
  type ChartTimeRange,
  type CountryDemand,
  type ForecastMetrics,
  type NewsItem,
  type StockPoint,
  type TwitchForecastPoint,
  type TwitchPoint,
} from "../lib/api";
import { newsSentimentLabel, sentimentBadge } from "../lib/format";

interface DashboardSectionProps {
  countries: CountryDemand[];
  selectedCountry: string;
  onSelectCountry: (code: string) => void;
  onInspectCountry: () => void;
  worldLoading: boolean;
  worldError: string | null;
  onRetryWorld: () => void;
  filteredTimeseries: {
    twitch: TwitchPoint[];
    stock: StockPoint[];
    twitch_forecast: TwitchForecastPoint[];
  };
  forecastMetrics: ForecastMetrics | null;
  timeRange: ChartTimeRange;
  onChangeTimeRange: (range: ChartTimeRange) => void;
  news: NewsItem[];
  pulseLoading: boolean;
  pulseError: string | null;
  onRetryPulse: () => void;
}

export function DashboardSection({
  countries,
  selectedCountry,
  onSelectCountry,
  onInspectCountry,
  worldLoading,
  worldError,
  onRetryWorld,
  filteredTimeseries,
  forecastMetrics,
  timeRange,
  onChangeTimeRange,
  news,
  pulseLoading,
  pulseError,
  onRetryPulse,
}: DashboardSectionProps) {
  const selectedCountryObj = countries.find(
    (c) => c.region_code === selectedCountry
  );

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* World Map */}
        <GlassCard className="lg:col-span-7 p-4 sm:p-6 relative">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-lg font-bold text-white flex items-center gap-2 drop-shadow-md">
                <Globe2 className="w-5 h-5 text-[#00f0ff]" /> Global Demand Insights
              </h3>
              <p className="text-xs text-slate-300 mt-1">
                Real-time heat distribution across regions (hover or click a market)
              </p>
            </div>
            {selectedCountryObj && (
              <div className="flex items-center gap-2.5 bg-black/40 border border-[#ff2e88]/40 rounded-xl px-3 py-1.5 backdrop-blur-md">
                <div className="text-xs font-mono flex items-center gap-1.5">
                  <span className="text-[#ffd166] font-bold">
                    {selectedCountryObj.region_code}
                  </span>
                  <span className="text-slate-400">•</span>
                  <span className="text-slate-200 hidden sm:inline">
                    {ISO_TO_MAP_NAME[selectedCountryObj.region_code] ||
                      selectedCountryObj.region_code}
                  </span>
                  <span className="text-slate-400 hidden sm:inline">•</span>
                  <span className="text-white font-bold">
                    {selectedCountryObj.demand_score}/100
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onInspectCountry}
                  className="text-[11px] font-semibold flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#ff2e88]/20 hover:bg-[#ff2e88]/35 border border-[#ff2e88]/50 text-pink-200 transition cursor-pointer"
                >
                  Inspect <ArrowRight className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>

          {worldLoading && countries.length === 0 ? (
            <SkeletonBlock className="h-[260px] sm:h-[360px]" />
          ) : worldError && countries.length === 0 ? (
            <SectionErrorCard
              title="World Demand Unavailable"
              message={worldError}
              onRetry={onRetryWorld}
            />
          ) : (
            <div className="h-[260px] sm:h-[360px] relative">
              <WorldDemandMap
                countries={countries}
                selectedCountry={selectedCountry}
                onSelectCountry={onSelectCountry}
              />
            </div>
          )}
        </GlassCard>

        {/* Live Forecast Chart */}
        <GlassCard className="lg:col-span-5 p-4 sm:p-6 flex flex-col">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
            <div>
              <h3 className="text-lg font-bold text-white flex items-center gap-2 drop-shadow-md">
                <BarChart3 className="w-5 h-5 text-[#ff007f]" /> Market Trajectory
              </h3>
              <p className="text-xs text-slate-300 mt-1">
                Twitch Hype vs Holt 80%/95% CI vs TTWO Stock
              </p>
              {forecastMetrics && (
                <div className="flex flex-wrap items-center gap-2 mt-2 text-[10px] font-mono">
                  <span className="px-2 py-0.5 rounded bg-[#ffd166]/10 border border-[#ffd166]/30 text-[#ffd166]">
                    MAPE:{" "}
                    {forecastMetrics.mape != null
                      ? `${forecastMetrics.mape}%`
                      : "N/A"}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-[#00f0ff]/10 border border-[#00f0ff]/30 text-[#00f0ff]">
                    RMSE:{" "}
                    {forecastMetrics.rmse != null
                      ? forecastMetrics.rmse.toLocaleString()
                      : "N/A"}
                  </span>
                  <span className="text-slate-400">
                    2m grid ({forecastMetrics.sample_size} pts)
                  </span>
                </div>
              )}
            </div>
            <div className="flex items-center gap-1 bg-black/40 border border-white/10 rounded-lg p-1 shrink-0">
              {(["1H", "24H", "7D"] as const).map((range) => (
                <button
                  key={range}
                  type="button"
                  onClick={() => onChangeTimeRange(range)}
                  className={`text-[11px] font-mono font-bold px-2.5 py-1 rounded-md transition cursor-pointer ${
                    timeRange === range
                      ? "bg-[#ff007f] text-white shadow-[0_0_10px_rgba(255,0,127,0.5)]"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  {range}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-auto">
            {pulseLoading && filteredTimeseries.twitch.length === 0 ? (
              <SkeletonBlock className="h-[250px]" />
            ) : pulseError && filteredTimeseries.twitch.length === 0 ? (
              <SectionErrorCard
                title="Trajectory Feed Unavailable"
                message={pulseError}
                onRetry={onRetryPulse}
              />
            ) : (
              <LiveTrendChart
                twitch={filteredTimeseries.twitch}
                stock={filteredTimeseries.stock}
                forecast={filteredTimeseries.twitch_forecast}
              />
            )}
          </div>
        </GlassCard>
      </div>

      {/* Breaking News & Press Sentiment */}
      <GlassCard className="p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4 border-b border-white/10 pb-3">
          <div>
            <h3 className="text-lg font-bold text-white flex items-center gap-2 drop-shadow-md">
              <Newspaper className="w-5 h-5 text-[#ffd700]" /> Breaking News
              &amp; Media Sentiment
            </h3>
            <p className="text-xs text-slate-300 mt-0.5">
              Live Google News headlines scored by RoBERTa NLP
            </p>
          </div>
          <span className="text-[11px] font-mono text-slate-400">
            {news.length} Headlines
          </span>
        </div>

        {pulseLoading && news.length === 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {[0, 1, 2].map((i) => (
              <SkeletonBlock key={i} className="h-32" />
            ))}
          </div>
        ) : pulseError && news.length === 0 ? (
          <SectionErrorCard
            title="News Feed Unavailable"
            message={pulseError}
            onRetry={onRetryPulse}
          />
        ) : news.length === 0 ? (
          <div className="text-xs font-mono text-slate-400 text-center py-6">
            Waiting for news headlines...
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {news.slice(0, 6).map((item, idx) => {
              const label = newsSentimentLabel(item.sentiment_score);
              return (
                <a
                  key={`${item.link}-${idx}`}
                  href={item.link}
                  target="_blank"
                  rel="noreferrer"
                  className="group bg-black/40 border border-white/10 hover:border-[#00f0ff]/60 rounded-xl p-4 flex flex-col justify-between gap-3 transition-all hover:-translate-y-0.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-[#00f0ff] truncate">
                      {item.source || "Google News"}
                    </span>
                    <span
                      className={`text-[10px] font-mono px-2 py-0.5 rounded border shrink-0 ${sentimentBadge(label)}`}
                    >
                      {label}
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-slate-100 group-hover:text-white line-clamp-2 leading-snug">
                    {item.title}
                  </p>
                  <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono pt-1 border-t border-white/5">
                    <span className="truncate">
                      {item.published_at || "Recent"}
                    </span>
                    <ExternalLink className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#00f0ff] shrink-0" />
                  </div>
                </a>
              );
            })}
          </div>
        )}
      </GlassCard>
    </div>
  );
}
