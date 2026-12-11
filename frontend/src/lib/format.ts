import type {
  ChartTimeRange,
  StockPoint,
  TwitchForecastPoint,
  TwitchPoint,
} from "./api";

export function filterTimeseries(
  timeseries: {
    twitch: TwitchPoint[];
    stock: StockPoint[];
    twitch_forecast: TwitchForecastPoint[];
  },
  timeRange: ChartTimeRange,
  referenceNow: number
) {
  const hours = timeRange === "1H" ? 1 : timeRange === "24H" ? 24 : 168;
  const cutoff = referenceNow - hours * 3600 * 1000;
  const tw = timeseries.twitch.filter(
    (p) => new Date(p.time).getTime() >= cutoff
  );
  const st = timeseries.stock.filter(
    (p) => new Date(p.time).getTime() >= cutoff
  );
  return {
    twitch: tw.length >= 2 ? tw : timeseries.twitch,
    stock: st.length >= 2 ? st : timeseries.stock,
    twitch_forecast: timeseries.twitch_forecast || [],
  };
}

export function sentimentBadge(label: string): string {
  if (label === "positive") return "bg-[#00f0ff]/10 text-[#00f0ff] border-[#00f0ff]/30";
  if (label === "negative") return "bg-[#ff007f]/10 text-[#ff007f] border-[#ff007f]/30";
  if (label === "non-en") return "bg-[#a855f7]/10 text-[#a855f7] border-[#a855f7]/30";
  return "bg-slate-500/15 text-slate-300 border-slate-500/30";
}

export function newsSentimentLabel(score: number): string {
  if (score >= 0.15) return "positive";
  if (score <= -0.15) return "negative";
  return "neutral";
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null) return "Remote";
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

export function formatUptime(seconds: number | undefined): string {
  if (seconds == null) return "—";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

export function sourceStatusStyle(status: string): { dot: string; text: string } {
  if (status === "LIVE" || status === "CONNECTED") {
    return { dot: "bg-emerald-400", text: "text-emerald-400" };
  }
  if (status === "IDLE" || status === "RECONNECTING") {
    return { dot: "bg-amber-400", text: "text-amber-400" };
  }
  return { dot: "bg-[#ff007f]", text: "text-[#ff007f]" };
}

export function formatTimestamp(ts: number | null): string {
  if (!ts) return "Never";
  return new Date(ts).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}
