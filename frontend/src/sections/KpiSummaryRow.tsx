import { Activity, Bug, TrendingDown, TrendingUp, Tv } from "lucide-react";
import { GlassCard, SectionErrorCard, SkeletonBlock } from "../components/GlassCard";
import { MiniSparkline, RiskMeter, SentimentGauge } from "../components/SeniorWidgets";
import type {
  OverviewData,
  OverviewWindow,
  StockPoint,
  TwitchPoint,
} from "../lib/api";

interface KpiSummaryRowProps {
  overview: OverviewData | null;
  overviewWindow: OverviewWindow;
  onChangeWindow: (w: OverviewWindow) => void;
  twitchSeries: TwitchPoint[];
  stockSeries: StockPoint[];
  liveAlertsCount: number;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}

export function KpiSummaryRow({
  overview,
  overviewWindow,
  onChangeWindow,
  twitchSeries,
  stockSeries,
  liveAlertsCount,
  loading,
  error,
  onRetry,
}: KpiSummaryRowProps) {
  const stockChange = overview?.stock?.change_pct ?? 0;

  return (
    <div className="space-y-4">
      {/* KPI ROLLING WINDOW BAR */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-[11px] font-mono uppercase tracking-widest text-slate-300 flex flex-wrap items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-[#00f0ff] animate-pulse shrink-0" />
          <span>
            Signal Window:{" "}
            <strong className="text-white">{overviewWindow.toUpperCase()}</strong>
          </span>
          <span className="text-slate-500">•</span>
          <span className="text-slate-400">
            {(overview?.social?.total_posts ?? 0).toLocaleString()} posts in window
          </span>
        </div>
        <div className="flex items-center gap-1 bg-black/40 border border-white/10 rounded-lg p-1">
          {(
            [
              { id: "1h", label: "1H" },
              { id: "24h", label: "24H" },
              { id: "all", label: "ALL" },
            ] as const
          ).map((w) => (
            <button
              key={w.id}
              type="button"
              onClick={() => onChangeWindow(w.id)}
              className={`text-[11px] font-mono font-bold px-2.5 py-1 rounded-md transition cursor-pointer ${
                overviewWindow === w.id
                  ? "bg-[#00f0ff] text-[#07030e] shadow-[0_0_10px_rgba(0,240,255,0.5)]"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              {w.label}
            </button>
          ))}
        </div>
      </div>

      {/* KPI CARDS */}
      {loading && !overview ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          {[0, 1, 2, 3].map((idx) => (
            <GlassCard key={idx} className="p-5 space-y-3">
              <SkeletonBlock className="h-4 w-32" />
              <SkeletonBlock className="h-9 w-24" />
              <SkeletonBlock className="h-7 w-full" />
            </GlassCard>
          ))}
        </div>
      ) : error && !overview ? (
        <SectionErrorCard
          title="Telemetry Summary Unavailable"
          message={error}
          onRetry={onRetry}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          <GlassCard className="p-5 flex flex-col justify-between relative overflow-hidden group">
            <div className="absolute -right-6 -top-6 w-24 h-24 bg-[#ff007f]/20 rounded-full blur-2xl group-hover:bg-[#ff007f]/40 transition-all" />
            <div className="flex items-center justify-between text-slate-200 text-sm font-medium mb-3 relative z-10">
              <span className="flex items-center gap-2">
                <Tv className="w-5 h-5 text-[#ff007f]" /> Live Twitch Viewers
              </span>
              {overview?.twitch?.top_language && (
                <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-white/10 text-slate-300">
                  Top: {overview.twitch.top_language}
                </span>
              )}
            </div>
            <div className="text-3xl font-black text-[#ff007f] drop-shadow-[0_0_8px_rgba(255,0,127,0.5)] mb-1 relative z-10">
              {overview?.twitch
                ? `${(overview.twitch.total_viewers / 1000).toFixed(1)}K`
                : "—"}
            </div>
            <div className="flex items-center justify-between mt-auto relative z-10">
              <span className="text-[11px] text-[#00f0ff] bg-[#00f0ff]/10 px-2 py-0.5 rounded font-mono border border-[#00f0ff]/20 backdrop-blur-md">
                {overview?.twitch?.active_channels ?? 0} Channels
              </span>
              <MiniSparkline
                values={twitchSeries.map((t) => t.viewers)}
                color="#ff007f"
              />
            </div>
          </GlassCard>

          <GlassCard className="p-5 flex flex-col justify-between relative overflow-hidden group">
            <div className="absolute -right-6 -top-6 w-24 h-24 bg-[#00f0ff]/20 rounded-full blur-2xl group-hover:bg-[#00f0ff]/40 transition-all" />
            <div className="flex items-center gap-2 text-slate-200 text-sm font-medium mb-3 relative z-10">
              {stockChange >= 0 ? (
                <TrendingUp className="w-5 h-5 text-[#00f0ff]" />
              ) : (
                <TrendingDown className="w-5 h-5 text-[#ff007f]" />
              )}
              TTWO Stock Price
            </div>
            <div className="text-3xl font-black text-[#00f0ff] drop-shadow-[0_0_8px_rgba(0,240,255,0.5)] mb-1 relative z-10">
              {overview?.stock?.price != null
                ? `$${overview.stock.price.toFixed(2)}`
                : "—"}
            </div>
            <div className="flex items-center justify-between mt-auto relative z-10">
              <span
                className={`text-[11px] px-2 py-0.5 rounded font-mono border backdrop-blur-md ${
                  stockChange >= 0
                    ? "text-[#00f0ff] bg-[#00f0ff]/10 border-[#00f0ff]/20"
                    : "text-[#ff007f] bg-[#ff007f]/10 border-[#ff007f]/20"
                }`}
              >
                {overview?.stock?.change_pct != null
                  ? `${stockChange >= 0 ? "+" : ""}${overview.stock.change_pct.toFixed(2)}%`
                  : "—"}
              </span>
              <MiniSparkline
                values={stockSeries.map((t) => t.price)}
                color="#00f0ff"
              />
            </div>
          </GlassCard>

          <GlassCard className="p-5 flex flex-col justify-between relative overflow-hidden group">
            <div className="absolute -right-6 -top-6 w-24 h-24 bg-[#ffd700]/15 rounded-full blur-2xl group-hover:bg-[#ffd700]/30 transition-all" />
            <div className="flex items-center gap-2 text-slate-200 text-sm font-medium mb-1 relative z-10">
              <Activity className="w-5 h-5 text-[#ffd700]" /> Net Sentiment
            </div>
            <div className="relative z-10">
              <SentimentGauge score={overview?.social.avg_sentiment ?? 0} />
            </div>
          </GlassCard>

          <GlassCard className="p-5 flex flex-col justify-between relative overflow-hidden group">
            <div className="absolute -right-6 -top-6 w-24 h-24 bg-[#a855f7]/20 rounded-full blur-2xl group-hover:bg-[#a855f7]/40 transition-all" />
            <div className="flex items-center justify-between text-slate-200 text-sm font-medium mb-2 relative z-10">
              <div className="flex items-center gap-2">
                <Bug className="w-5 h-5 text-[#a855f7]" /> Threat Alerts
                <span className="text-[10px] font-mono text-slate-400 uppercase">
                  {overviewWindow}
                </span>
              </div>
              <span
                className={`text-[10px] font-black px-2 py-0.5 rounded ${
                  liveAlertsCount > 0
                    ? "bg-[#ff007f] text-white shadow-[0_0_10px_rgba(255,0,127,0.8)] animate-pulse"
                    : "bg-[#00f0ff]/10 text-[#00f0ff] border border-[#00f0ff]/30"
                }`}
              >
                {liveAlertsCount} LIVE
              </span>
            </div>
            <div className="relative z-10">
              <RiskMeter
                bugs={overview?.social.bug_posts ?? 0}
                leaks={overview?.social.leak_posts ?? 0}
                alertsCount={liveAlertsCount}
              />
            </div>
          </GlassCard>
        </div>
      )}
    </div>
  );
}
