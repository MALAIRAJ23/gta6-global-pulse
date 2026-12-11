import type { RefObject } from "react";
import { AlertTriangle, Radio, Search, X } from "lucide-react";
import { CountryInspector } from "../components/CountryInspector";
import { GlassCard, SectionErrorCard, SkeletonBlock } from "../components/GlassCard";
import {
  API_BASE,
  TOPICS,
  type CountryDemand,
  type LivePost,
  type SpikeAlert,
} from "../lib/api";
import { sentimentBadge } from "../lib/format";

interface ReportsSectionProps {
  posts: LivePost[];
  postsLoading: boolean;
  postsError: string | null;
  onRetryPosts: () => void;
  selectedTopic: string;
  onSelectTopic: (topic: string) => void;
  selectedKeyword: string;
  onChangeKeyword: (kw: string) => void;
  alerts: SpikeAlert[];
  alertsLoading: boolean;
  countries: CountryDemand[];
  selectedCountry: string;
  onSelectCountry: (code: string) => void;
  inspectorRef: RefObject<HTMLDivElement | null>;
}

export function ReportsSection({
  posts,
  postsLoading,
  postsError,
  onRetryPosts,
  selectedTopic,
  onSelectTopic,
  selectedKeyword,
  onChangeKeyword,
  alerts,
  alertsLoading,
  countries,
  selectedCountry,
  onSelectCountry,
  inspectorRef,
}: ReportsSectionProps) {
  const selectedCountryObj = countries.find(
    (c) => c.region_code === selectedCountry
  );

  return (
    <div className="space-y-6 animate-in fade-in duration-500 slide-in-from-right-4">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Live Social Feed */}
        <GlassCard className="lg:col-span-8 p-4 sm:p-6 flex flex-col h-[500px]">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4 border-b border-white/10 pb-4">
            <div className="flex items-center gap-2">
              <Radio className="w-5 h-5 text-[#00f0ff] animate-pulse shadow-[0_0_10px_#00f0ff] rounded-full shrink-0" />
              <h3 className="text-lg font-bold text-white drop-shadow-md">
                Live Social Firehose
              </h3>
            </div>
            <div className="relative flex items-center w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3" />
              <input
                type="text"
                value={selectedKeyword}
                onChange={(e) => onChangeKeyword(e.target.value)}
                placeholder="Search intercepted signals..."
                className="bg-black/50 border border-[#a855f7]/30 rounded-lg pl-9 pr-8 py-1.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#00f0ff] focus:ring-1 focus:ring-[#00f0ff] transition-all w-full backdrop-blur-md"
              />
              {selectedKeyword && (
                <button
                  type="button"
                  onClick={() => onChangeKeyword("")}
                  aria-label="Clear search keyword"
                  className="absolute right-2 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Topic Filters */}
          <div className="flex flex-wrap gap-2 mb-4">
            {TOPICS.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => onSelectTopic(t)}
                className={`text-xs px-3 py-1.5 rounded-full border transition-all cursor-pointer ${
                  selectedTopic === t
                    ? "bg-[#ff007f]/20 border-[#ff007f] text-white shadow-[0_0_10px_rgba(255,0,127,0.3)]"
                    : "bg-black/40 border-white/10 text-slate-400 hover:text-white hover:border-white/30"
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto space-y-3 pr-2 custom-scrollbar">
            {postsLoading && posts.length === 0 ? (
              <div className="space-y-3">
                {[0, 1, 2, 3].map((i) => (
                  <SkeletonBlock key={i} className="h-20" />
                ))}
              </div>
            ) : postsError && posts.length === 0 ? (
              <SectionErrorCard
                title="Live Firehose Unavailable"
                message={postsError}
                onRetry={onRetryPosts}
              />
            ) : posts.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-slate-500 space-y-3">
                <Radio className="w-8 h-8 opacity-20" />
                <p className="text-sm font-mono">
                  No matching posts in current filter...
                </p>
              </div>
            ) : (
              posts.map((p) => (
                <div
                  key={p.post_id}
                  className="bg-black/40 border border-white/5 rounded-xl p-4 space-y-2 hover:border-[#a855f7]/50 transition-colors"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="uppercase font-bold text-[10px] px-2 py-0.5 rounded bg-white/10 text-slate-300 border border-white/10">
                        {p.lang}
                      </span>
                      <span className="text-[10px] px-2 py-0.5 rounded border border-[#a855f7]/40 bg-[#a855f7]/10 text-[#a855f7]">
                        {p.topic_tag}
                      </span>
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded border ${sentimentBadge(p.sentiment_label)}`}
                      >
                        {p.sentiment_label}
                      </span>
                    </div>
                    <span className="text-[10px] text-slate-500 font-mono">
                      {new Date(p.received_at).toLocaleTimeString()}
                    </span>
                  </div>
                  <p className="text-slate-200 text-sm leading-relaxed break-words">
                    {p.text}
                  </p>
                </div>
              ))
            )}
          </div>
        </GlassCard>

        {/* Z-Score Spike Alerts */}
        <GlassCard className="lg:col-span-4 p-4 sm:p-6 flex flex-col h-[500px]">
          <div className="flex items-center gap-2 mb-4 border-b border-white/10 pb-4">
            <AlertTriangle className="w-5 h-5 text-[#ff007f]" />
            <div>
              <h3 className="text-lg font-bold text-white drop-shadow-md">
                Z-Score Anomalies
              </h3>
              <p className="text-xs text-slate-300">
                Statistical spikes (+2σ deviation)
              </p>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto space-y-3 pr-2">
            {alertsLoading && alerts.length === 0 ? (
              <div className="space-y-3">
                {[0, 1, 2].map((i) => (
                  <SkeletonBlock key={i} className="h-24" />
                ))}
              </div>
            ) : alerts.length === 0 ? (
              <div className="text-xs text-slate-400 bg-black/40 rounded-xl p-4 border border-white/5 font-mono text-center">
                Building rolling baseline...
              </div>
            ) : (
              alerts.map((a, i) => (
                <div
                  key={i}
                  className="text-sm bg-gradient-to-r from-[#ff007f]/10 to-transparent border-l-2 border-[#ff007f] rounded-r-lg p-3 text-slate-200 shadow-md space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`text-[9px] font-mono uppercase px-1.5 py-0.5 rounded border ${
                        a.is_recent
                          ? "bg-[#ff007f]/20 text-[#ff007f] border-[#ff007f]/40"
                          : "bg-white/5 text-slate-400 border-white/10"
                      }`}
                    >
                      {a.is_recent ? "LIVE (<24H)" : "HISTORICAL"}
                    </span>
                    <span className="text-[10px] font-mono text-slate-400">
                      {new Date(a.detected_at).toLocaleString()}
                    </span>
                  </div>
                  <div>{a.summary}</div>
                  {a.context && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {a.context.top_topic && (
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#a855f7]/15 text-[#d8b4fe] border border-[#a855f7]/30">
                          {a.context.top_topic}
                        </span>
                      )}
                      {a.context.top_keywords.map((kw) => (
                        <span
                          key={kw}
                          className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#00f0ff]/10 text-[#00f0ff] border border-[#00f0ff]/25"
                        >
                          #{kw}
                        </span>
                      ))}
                      {a.context.cross_signal && (
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/5 text-slate-300 border border-white/10">
                          {a.context.cross_signal}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </GlassCard>
      </div>

      {/* Country Inspector */}
      <div ref={inspectorRef}>
        {selectedCountryObj && (
          <CountryInspector
            regionCode={selectedCountry}
            apiBase={API_BASE}
            allCountries={countries}
            onSelectCountry={onSelectCountry}
          />
        )}
      </div>
    </div>
  );
}
