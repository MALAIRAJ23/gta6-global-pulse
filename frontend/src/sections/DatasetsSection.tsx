import { Database, Network, Server } from "lucide-react";
import { GlassCard, SkeletonBlock } from "../components/GlassCard";
import type { LivePost, OverviewData, SystemHealthData } from "../lib/api";
import { formatBytes, formatUptime, sourceStatusStyle } from "../lib/format";

interface DatasetsSectionProps {
  systemHealth: SystemHealthData | null;
  overview: OverviewData | null;
  twitchCount: number;
  stockCount: number;
  sseLive: boolean;
  posts: LivePost[];
  selectedTopic: string;
  selectedKeyword: string;
  onResetFilters: () => void;
  loading: boolean;
}

export function DatasetsSection({
  systemHealth,
  overview,
  twitchCount,
  stockCount,
  sseLive,
  posts,
  selectedTopic,
  selectedKeyword,
  onResetFilters,
  loading,
}: DatasetsSectionProps) {
  return (
    <div className="space-y-6 animate-in fade-in duration-500 slide-in-from-bottom-4">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <GlassCard className="p-4 sm:p-6 border-t-2 border-t-[#00f0ff]">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              <Network className="w-5 h-5 text-[#00f0ff]" /> API Connections
            </h3>
          </div>
          {loading && !systemHealth ? (
            <div className="space-y-3">
              {[0, 1, 2, 3].map((i) => (
                <SkeletonBlock key={i} className="h-9" />
              ))}
            </div>
          ) : (
            <div className="space-y-3.5">
              {(systemHealth?.sources || []).map((src) => {
                const st = sourceStatusStyle(src.status);
                return (
                  <div
                    key={src.name}
                    className="flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-sm text-slate-200 truncate">
                        {src.name}
                      </div>
                      <div className="text-[10px] font-mono text-slate-400">
                        {src.last_at
                          ? `Last: ${new Date(src.last_at).toLocaleTimeString()}`
                          : "No sync yet"}{" "}
                        • {src.records.toLocaleString()} rows
                      </div>
                    </div>
                    <span
                      className={`flex items-center gap-1.5 text-xs font-mono ${st.text} shrink-0`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full ${st.dot} animate-pulse`}
                      />
                      {src.status}
                    </span>
                  </div>
                );
              })}
              {!systemHealth && (
                <div className="text-xs font-mono text-slate-400">
                  Loading pipeline status...
                </div>
              )}
            </div>
          )}
        </GlassCard>

        <GlassCard className="p-4 sm:p-6 border-t-2 border-t-[#ff007f]">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              <Database className="w-5 h-5 text-[#ff007f]" /> Data Warehouse
            </h3>
            <span className="text-[10px] font-mono uppercase bg-white/10 px-2 py-0.5 rounded text-slate-200">
              {systemHealth?.storage.mode || "duckdb"}
            </span>
          </div>
          <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <span className="text-sm text-slate-300">Total Posts Ingested</span>
              <span className="text-lg font-black text-white">
                {(
                  systemHealth?.storage.tables.live_posts ??
                  overview?.social.all_time_posts ??
                  overview?.social.total_posts ??
                  0
                ).toLocaleString()}
              </span>
            </div>
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <span className="text-sm text-slate-300">Regional Signals</span>
              <span className="text-lg font-black text-white">
                {(
                  systemHealth?.storage.tables.regional_signals ?? 0
                ).toLocaleString()}
              </span>
            </div>
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <span className="text-sm text-slate-300">Twitch / Stock Ticks</span>
              <span className="text-sm font-mono font-bold text-[#00f0ff]">
                {systemHealth?.storage.tables.twitch_snapshots ?? twitchCount} /{" "}
                {systemHealth?.storage.tables.stock_ticks ?? stockCount}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-slate-300">Disk Footprint</span>
              <span className="text-xs font-mono bg-white/10 px-2 py-1 rounded text-slate-300">
                {formatBytes(systemHealth?.storage.db_file_size_bytes)}
              </span>
            </div>
          </div>
        </GlassCard>

        <GlassCard className="p-4 sm:p-6 border-t-2 border-t-[#ffd700]">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              <Server className="w-5 h-5 text-[#ffd700]" /> Compute Engine
            </h3>
          </div>
          <div className="space-y-3.5">
            <div className="flex items-center justify-between">
              <span className="text-sm text-slate-300">Worker Status</span>
              <span
                className={`text-xs font-mono font-bold ${
                  systemHealth?.compute.worker_status === "HEALTHY"
                    ? "text-emerald-400"
                    : "text-amber-400"
                }`}
              >
                {systemHealth?.compute.worker_status || "CHECKING"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-slate-300">Avg NLP Latency</span>
              <span className="text-xs font-mono text-slate-200">
                {systemHealth?.compute.avg_nlp_latency_ms != null
                  ? `${systemHealth.compute.avg_nlp_latency_ms} ms`
                  : "Idle / No EN posts yet"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-slate-300">
                Session Posts / SSE Clients
              </span>
              <span className="text-xs font-mono text-slate-200">
                {systemHealth?.compute.posts_session ?? 0} /{" "}
                {systemHealth?.compute.sse_clients ?? (sseLive ? 1 : 0)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-slate-300">API Uptime</span>
              <span className="text-xs font-mono text-[#00f0ff]">
                {formatUptime(systemHealth?.compute.uptime_seconds)}
              </span>
            </div>
          </div>
        </GlassCard>
      </div>

      <GlassCard className="p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h3 className="text-lg font-bold text-white">
            Raw Data Explorer (live_posts table)
          </h3>
          {(selectedTopic !== "All" || selectedKeyword) && (
            <div className="flex items-center gap-2 text-xs font-mono">
              <span className="text-slate-400">Filtered view</span>
              <button
                type="button"
                onClick={onResetFilters}
                className="text-[#ff007f] border border-[#ff007f]/40 px-2 py-0.5 rounded hover:bg-[#ff007f]/20 cursor-pointer"
              >
                Reset Filters
              </button>
            </div>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-slate-300 font-mono">
            <thead className="text-xs text-slate-400 bg-black/40 uppercase border-b border-white/10">
              <tr>
                <th className="px-4 py-3 rounded-tl-lg">Timestamp</th>
                <th className="px-4 py-3">Lang</th>
                <th className="px-4 py-3">Topic_Tag</th>
                <th className="px-4 py-3">Sentiment</th>
                <th className="px-4 py-3 rounded-tr-lg">Text_Snippet</th>
              </tr>
            </thead>
            <tbody>
              {posts.slice(0, 8).map((p) => (
                <tr
                  key={p.post_id}
                  className="border-b border-white/5 hover:bg-white/5 transition-colors"
                >
                  <td className="px-4 py-3 whitespace-nowrap text-[#00f0ff]">
                    {new Date(p.received_at).toLocaleTimeString()}
                  </td>
                  <td className="px-4 py-3 uppercase text-slate-400">
                    {p.lang}
                  </td>
                  <td className="px-4 py-3 text-[#ff007f]">{p.topic_tag}</td>
                  <td className="px-4 py-3">{p.sentiment_label}</td>
                  <td className="px-4 py-3 truncate max-w-md">{p.text}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </GlassCard>
    </div>
  );
}
