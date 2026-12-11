import { Activity, ArrowRight, BrainCircuit, TrendingUp } from "lucide-react";
import { GlassCard, SkeletonBlock } from "../components/GlassCard";
import {
  PostVelocityChart,
  SentimentDonutChart,
  TopicBreakdownChart,
  TrendingKeywordsChart,
} from "../components/IntelligenceCharts";
import type {
  CorrelationData,
  KeywordItem,
  OverviewData,
  PostTimelinePoint,
} from "../lib/api";

interface AnalyticsSectionProps {
  overview: OverviewData | null;
  keywords: KeywordItem[];
  postTimeline: PostTimelinePoint[];
  correlation: CorrelationData | null;
  selectedTopic: string;
  selectedKeyword: string;
  onSelectTopicFromChart: (topic: string) => void;
  onSelectKeywordFromChart: (word: string) => void;
  onClearKeyword: () => void;
  onClearAllFilters: () => void;
  onOpenReports: () => void;
  loading: boolean;
}

export function AnalyticsSection({
  overview,
  keywords,
  postTimeline,
  correlation,
  selectedTopic,
  selectedKeyword,
  onSelectTopicFromChart,
  onSelectKeywordFromChart,
  onClearKeyword,
  onClearAllFilters,
  onOpenReports,
  loading,
}: AnalyticsSectionProps) {
  return (
    <div className="flex-1 flex flex-col gap-6 animate-in fade-in duration-500 slide-in-from-right-4">
      {(selectedTopic !== "All" || selectedKeyword) && (
        <GlassCard className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 border-[#00f0ff]/30">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-200">
            <span className="text-[#00f0ff] font-bold">ACTIVE FILTER:</span>
            {selectedTopic !== "All" && (
              <span className="px-2 py-0.5 rounded bg-[#ff007f]/20 border border-[#ff007f]/50 text-white">
                {selectedTopic}
              </span>
            )}
            {selectedKeyword && (
              <span className="px-2 py-0.5 rounded bg-[#00f0ff]/15 border border-[#00f0ff]/40 text-[#00f0ff]">
                #{selectedKeyword}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenReports}
              className="text-xs font-semibold flex items-center gap-1 text-[#00f0ff] hover:underline cursor-pointer"
            >
              View in Reports <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onClearAllFilters}
              className="text-xs text-slate-400 hover:text-white px-2 py-0.5 rounded border border-white/10 cursor-pointer"
            >
              Clear
            </button>
          </div>
        </GlassCard>
      )}

      {/* NLP Intelligence Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <GlassCard className="lg:col-span-4 p-4 sm:p-6 flex flex-col">
          <div className="mb-2">
            <h3 className="text-lg font-bold text-white flex items-center gap-2 drop-shadow-md">
              <BrainCircuit className="w-5 h-5 text-[#00f0ff]" /> ML Topic Radar
            </h3>
            <p className="text-xs text-slate-300 mt-1">
              Zero-shot classification of social chatter (Click bar to filter feed)
            </p>
          </div>
          <div className="flex-1 min-h-[250px] [&>div]:!h-full">
            {loading && !overview ? (
              <SkeletonBlock className="h-[230px]" />
            ) : (
              <TopicBreakdownChart
                topics={overview?.social.topics || []}
                onSelectTopic={onSelectTopicFromChart}
              />
            )}
          </div>
        </GlassCard>

        <GlassCard className="lg:col-span-4 p-4 sm:p-6 flex flex-col">
          <div className="mb-2">
            <h3 className="text-lg font-bold text-white drop-shadow-md">
              Polarity Split
            </h3>
            <p className="text-xs text-slate-300 mt-1">
              Hugging Face RoBERTa Sentiment
            </p>
          </div>
          <div className="flex-1 min-h-[250px] [&>div]:!h-full">
            {loading && !overview ? (
              <SkeletonBlock className="h-[250px]" />
            ) : (
              <SentimentDonutChart sentiments={overview?.social.sentiments || {}} />
            )}
          </div>
        </GlassCard>

        <GlassCard className="lg:col-span-4 p-4 sm:p-6 flex flex-col">
          <div className="flex items-center justify-between mb-2">
            <div>
              <h3 className="text-lg font-bold text-white drop-shadow-md">
                Viral Buzzwords
              </h3>
              <p className="text-xs text-slate-300 mt-1">
                Click a term to filter live posts
              </p>
            </div>
            {selectedKeyword && (
              <button
                type="button"
                onClick={onClearKeyword}
                className="text-[10px] text-[#ff007f] border border-[#ff007f]/50 px-2 py-1 rounded bg-[#ff007f]/10 hover:bg-[#ff007f]/30 transition cursor-pointer"
              >
                Clear Filter
              </button>
            )}
          </div>
          <div className="flex-1 min-h-[250px] [&>div]:!h-full">
            {loading && keywords.length === 0 ? (
              <SkeletonBlock className="h-[230px]" />
            ) : (
              <TrendingKeywordsChart
                keywords={keywords}
                selectedKeyword={selectedKeyword}
                onSelectKeyword={onSelectKeywordFromChart}
              />
            )}
          </div>
        </GlassCard>
      </div>

      {/* Post Velocity & TTWO Correlation Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <GlassCard className="lg:col-span-7 p-4 sm:p-6 flex flex-col">
          <div className="mb-2 flex items-center justify-between">
            <div>
              <h3 className="text-lg font-bold text-white flex items-center gap-2 drop-shadow-md">
                <Activity className="w-5 h-5 text-[#ff007f]" /> Post Velocity
                &amp; Sentiment Pulse
              </h3>
              <p className="text-xs text-slate-300 mt-1">
                Minute-by-minute Bluesky volume overlaid with multilingual RoBERTa mood
              </p>
            </div>
          </div>
          {loading && postTimeline.length === 0 ? (
            <SkeletonBlock className="h-[230px]" />
          ) : (
            <PostVelocityChart timeline={postTimeline} />
          )}
        </GlassCard>

        <GlassCard className="lg:col-span-5 p-4 sm:p-6 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-2 mb-3">
            <div>
              <h3 className="text-lg font-bold text-white flex items-center gap-2 drop-shadow-md">
                <TrendingUp className="w-5 h-5 text-[#00f0ff]" /> Hype ↔ TTWO
                Correlation
              </h3>
              <p className="text-xs text-slate-300 mt-1">
                Hourly Pearson &amp; lead-lag market alignment
              </p>
            </div>
            {correlation && (
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/10 text-slate-200 shrink-0">
                {correlation.overlap_hours}h overlap
              </span>
            )}
          </div>

          {loading && !correlation ? (
            <div className="space-y-2.5 flex-1">
              {[0, 1, 2, 3].map((i) => (
                <SkeletonBlock key={i} className="h-10" />
              ))}
            </div>
          ) : (
            <div className="space-y-2.5 flex-1">
              {[
                {
                  label: "Twitch Viewers ↔ TTWO Price",
                  m: correlation?.twitch_vs_price,
                },
                {
                  label: "Twitch Viewers ↔ TTWO Return",
                  m: correlation?.twitch_vs_return,
                },
                {
                  label: "Social Velocity ↔ TTWO Volume",
                  m: correlation?.social_vs_volume,
                },
                {
                  label: "Net Sentiment ↔ TTWO Return",
                  m: correlation?.sentiment_vs_return,
                },
              ].map(({ label, m }) => (
                <div
                  key={label}
                  className="bg-black/35 border border-white/10 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2"
                >
                  <span className="text-xs text-slate-200">{label}</span>
                  {m && m.r != null ? (
                    <div className="flex items-center gap-2 font-mono text-xs shrink-0">
                      <span
                        className={
                          m.r >= 0
                            ? "text-[#00f0ff] font-bold"
                            : "text-[#ff007f] font-bold"
                        }
                      >
                        r = {m.r >= 0 ? `+${m.r.toFixed(2)}` : m.r.toFixed(2)}
                      </span>
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded border ${
                          m.significant
                            ? "bg-emerald-500/15 text-emerald-300 border-emerald-400/40"
                            : "bg-white/5 text-slate-400 border-white/10"
                        }`}
                      >
                        p={m.p_value?.toFixed(2)}
                      </span>
                    </div>
                  ) : (
                    <span className="text-[10px] font-mono text-slate-400">
                      Need ≥4h ({m?.n ?? 0}h)
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}

          {correlation?.best_lead_lag && (
            <div className="mt-3 pt-3 border-t border-white/10 text-xs font-mono text-[#ffd166] flex items-center justify-between">
              <span>
                Lead-Lag Peak (
                {correlation.best_lead_lag.lag_hours >= 0
                  ? `+${correlation.best_lead_lag.lag_hours}h`
                  : `${correlation.best_lead_lag.lag_hours}h`}
                )
              </span>
              <span>r = {correlation.best_lead_lag.r}</span>
            </div>
          )}
        </GlassCard>
      </div>
    </div>
  );
}
