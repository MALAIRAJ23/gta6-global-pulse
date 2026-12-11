import { RefreshCw, WifiOff } from "lucide-react";
import { formatTimestamp } from "../lib/format";

interface OfflineBannerProps {
  error: string | null;
  lastUpdated: number | null;
  onRetry: () => void;
  retrying?: boolean;
}

export function OfflineBanner({
  error,
  lastUpdated,
  onRetry,
  retrying = false,
}: OfflineBannerProps) {
  if (!error) return null;

  return (
    <div
      role="status"
      className="bg-[#1a0826]/90 backdrop-blur-xl border border-[#ff007f]/50 shadow-[0_0_20px_rgba(255,0,127,0.2)] rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
    >
      <div className="flex items-start sm:items-center gap-3 min-w-0">
        <div className="p-2 rounded-lg bg-[#ff007f]/15 border border-[#ff007f]/40 shrink-0">
          <WifiOff className="w-4 h-4 text-[#ff007f]" />
        </div>
        <div className="min-w-0">
          <div className="text-xs font-mono font-bold uppercase tracking-wider text-white">
            API Offline — Showing Cached Telemetry
          </div>
          <div className="text-[11px] font-mono text-slate-300 truncate">
            {error} • Last updated: {formatTimestamp(lastUpdated)}
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={onRetry}
        disabled={retrying}
        className="inline-flex items-center justify-center gap-1.5 text-xs font-mono font-bold uppercase tracking-wider px-3.5 py-1.5 rounded-lg bg-[#ff007f]/20 hover:bg-[#ff007f]/35 border border-[#ff007f]/50 text-pink-100 transition cursor-pointer shrink-0 disabled:opacity-60"
      >
        <RefreshCw className={`w-3.5 h-3.5 ${retrying ? "animate-spin" : ""}`} />
        Retry
      </button>
    </div>
  );
}
