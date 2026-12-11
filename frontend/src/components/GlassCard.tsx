import type { ReactNode } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";

export function GlassCard({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`bg-black/30 backdrop-blur-xl border border-white/10 shadow-[0_8px_32px_rgba(0,0,0,0.3)] rounded-2xl ${className}`}
    >
      {children}
    </div>
  );
}

export function SkeletonBlock({ className = "h-24 w-full" }: { className?: string }) {
  return (
    <div
      className={`animate-pulse rounded-xl bg-white/5 border border-white/10 ${className}`}
    />
  );
}

export function SectionErrorCard({
  title = "Signal Interrupted",
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry: () => void;
}) {
  return (
    <GlassCard className="p-6 border-[#ff007f]/35 flex flex-col items-center justify-center text-center gap-3 min-h-[180px]">
      <AlertTriangle className="w-7 h-7 text-[#ff007f]" />
      <div>
        <div className="text-sm font-bold text-white">{title}</div>
        <div className="text-xs font-mono text-slate-400 mt-1">{message}</div>
      </div>
      <button
        onClick={onRetry}
        className="inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-1.5 rounded-lg border border-[#00f0ff]/40 bg-[#00f0ff]/10 text-[#00f0ff] hover:bg-[#00f0ff]/20 transition cursor-pointer"
      >
        <RefreshCw className="w-3.5 h-3.5" />
        Retry
      </button>
    </GlassCard>
  );
}
