import { Cpu, Sparkles } from "lucide-react";
import { GlassCard, SkeletonBlock } from "../components/GlassCard";
import type { InsightCard } from "../lib/api";

interface InsightsSectionProps {
  insights: InsightCard[];
  loading: boolean;
}

export function InsightsSection({ insights, loading }: InsightsSectionProps) {
  return (
    <div className="space-y-6 animate-in fade-in duration-500 slide-in-from-bottom-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {loading && insights.length === 0 ? (
          [0, 1].map((i) => (
            <GlassCard key={i} className="p-6 sm:p-8 space-y-3">
              <SkeletonBlock className="h-4 w-40" />
              <SkeletonBlock className="h-7 w-3/4" />
              <SkeletonBlock className="h-16 w-full" />
            </GlassCard>
          ))
        ) : insights.length === 0 ? (
          <GlassCard className="p-8 md:col-span-2 text-center text-sm font-mono text-slate-400">
            Generating insights...
          </GlassCard>
        ) : (
          insights.map((ins, idx) => (
            <GlassCard
              key={idx}
              className="p-6 sm:p-8 relative overflow-hidden group"
            >
              <div className="absolute -right-10 -top-10 w-40 h-40 bg-white/5 rounded-full blur-3xl group-hover:bg-[#a855f7]/20 transition-all" />
              <div className="flex items-center gap-2 text-[#a855f7] font-bold text-xs uppercase tracking-widest mb-3">
                <Sparkles className="w-4 h-4" />{" "}
                {ins.tag || "AUTO-GENERATED INTELLIGENCE"}
              </div>
              <h3 className="text-xl sm:text-2xl font-black text-white mb-2 leading-tight">
                {ins.title}
              </h3>
              <p className="text-slate-300 leading-relaxed text-sm">
                {ins.detail}
              </p>
            </GlassCard>
          ))
        )}
      </div>

      <GlassCard className="p-6 sm:p-8 border-l-4 border-l-[#ff007f]">
        <h3 className="text-xl font-bold text-white mb-4 flex items-center gap-2">
          <Cpu className="w-6 h-6 text-[#ff007f]" /> ML Model Architecture
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mt-6">
          <div>
            <h4 className="text-[#00f0ff] font-bold mb-2">
              Multilingual NLP &amp; Zero-Shot Modeling
            </h4>
            <p className="text-sm text-slate-300 leading-relaxed">
              Combines Hugging Face's multilingual{" "}
              <code>twitter-xlm-roberta-base-sentiment</code> with{" "}
              <code>distilbart-mnli-12-3</code> (EN) and{" "}
              <code>mDeBERTa-v3-base-mnli-xnli</code> (non-EN) to classify
              topics and sentiment across English, Spanish, Portuguese, French,
              German, and Japanese chatter without skipping global signals.
            </p>
          </div>
          <div>
            <h4 className="text-[#ffd700] font-bold mb-2">
              Damped Holt Forecast, EWMA &amp; TTWO Correlation
            </h4>
            <p className="text-sm text-slate-300 leading-relaxed">
              Resamples live Twitch snapshots onto a uniform 2-minute grid to
              fit damped Holt Exponential Smoothing with 80%/95% prediction
              intervals and walk-forward MAPE/RMSE backtesting, paired with EWMA
              anomaly driver attribution and hourly Pearson lead-lag
              correlation against TTWO stock.
            </p>
          </div>
        </div>
      </GlassCard>
    </div>
  );
}
