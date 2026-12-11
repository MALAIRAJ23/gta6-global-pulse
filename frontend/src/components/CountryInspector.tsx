import { useCallback, useEffect, useId, useState } from "react";
import {
  AlertTriangle,
  ExternalLink,
  Flame,
  Heart,
  MapPin,
  PlayCircle,
  Radio,
  RefreshCw,
} from "lucide-react";
import {
  API_BASE,
  getCountryDetails,
  ISO_TO_MAP_NAME,
  type CountryDemand,
  type CountryDetails,
} from "../lib/api";

const FONT = "Rajdhani, Oswald, 'Segoe UI', system-ui, sans-serif";

// Same tiers as the world map legend
const HIGH_MIN = 70;
const MEDIUM_MIN = 45;

function formatCompact(n: number) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

const clamp = (v: number) => Math.max(0, Math.min(100, Number(v) || 0));

function tierOf(score: number) {
  if (score >= HIGH_MIN)
    return {
      label: "HIGH HEAT",
      cls: "text-[#ff2e88] border-[#ff2e88]/50 bg-[#ff2e88]/10",
    };
  if (score >= MEDIUM_MIN)
    return {
      label: "WARM",
      cls: "text-[#a855f7] border-[#a855f7]/50 bg-[#a855f7]/10",
    };
  return {
    label: "COOL",
    cls: "text-[#6d3df0] border-[#6d3df0]/50 bg-[#6d3df0]/10",
  };
}

function HypeRing({ score }: { score: number | null }) {
  const uid = useId().replace(/:/g, "");
  const r = 44;
  const circ = 2 * Math.PI * r;
  const pct = score === null ? 0 : clamp(score);

  return (
    <div className="relative w-[116px] h-[116px] shrink-0">
      <svg viewBox="0 0 110 110" className="w-full h-full -rotate-90">
        <defs>
          <linearGradient id={`hype-${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#ffd166" />
            <stop offset="50%" stopColor="#ff2e88" />
            <stop offset="100%" stopColor="#a855f7" />
          </linearGradient>
        </defs>
        <circle
          cx="55"
          cy="55"
          r={r}
          fill="none"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth="9"
        />
        <circle
          cx="55"
          cy="55"
          r={r}
          fill="none"
          stroke={`url(#hype-${uid})`}
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={circ * (1 - pct / 100)}
          style={{
            filter: "drop-shadow(0 0 6px rgba(255,46,136,0.7))",
            transition: "stroke-dashoffset 0.8s ease",
          }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-3xl font-black italic text-white leading-none drop-shadow-[0_0_10px_rgba(236,72,153,0.5)]">
          {score === null ? "—" : score}
        </span>
        <span className="text-[10px] font-mono text-purple-300/70 mt-0.5">/100</span>
      </div>
    </div>
  );
}

function StatBar({
  label,
  value,
  gradient,
  glow,
}: {
  label: string;
  value: number;
  gradient: string;
  glow: string;
}) {
  const pct = clamp(value);
  return (
    <div className="space-y-1.5">
      <div className="flex justify-between items-center text-[11px] uppercase tracking-wider font-bold text-pink-100/90">
        <span>{label}</span>
        <span className="font-mono text-sm text-cyan-300">{value}</span>
      </div>
      <div className="relative w-full h-2.5 bg-black/70 rounded-sm border border-white/10 overflow-hidden">
        <div
          className={`h-full bg-gradient-to-r ${gradient} transition-all duration-700 ease-out`}
          style={{ width: `${pct}%`, boxShadow: glow }}
        />
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            backgroundImage:
              "repeating-linear-gradient(90deg, transparent 0, transparent calc(10% - 1px), rgba(0,0,0,0.55) calc(10% - 1px), rgba(0,0,0,0.55) 10%)",
          }}
        />
      </div>
    </div>
  );
}

function Skeleton() {
  return (
    <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-5 animate-pulse">
      <div className="lg:col-span-4 h-[420px] rounded-xl bg-white/5 border border-white/5" />
      <div className="lg:col-span-8 space-y-3.5">
        <div className="h-10 rounded-lg bg-white/5" />
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-[230px] rounded-lg bg-white/5" />
          ))}
        </div>
      </div>
    </div>
  );
}

interface Props {
  regionCode: string;
  apiBase?: string;
  allCountries: CountryDemand[];
  onSelectCountry: (code: string) => void;
}

interface FetchState {
  settledKey: string | null;
  details: CountryDetails | null;
  error: string | null;
}

export function CountryInspector({
  regionCode,
  apiBase = API_BASE,
  allCountries,
  onSelectCountry,
}: Props) {
  const [retryKey, setRetryKey] = useState(0);
  const [brokenThumbs, setBrokenThumbs] = useState<Record<string, boolean>>({});
  const requestKey = `${apiBase}:${regionCode}:${retryKey}`;

  const [fetchState, setFetchState] = useState<FetchState>({
    settledKey: null,
    details: null,
    error: null,
  });

  useEffect(() => {
    const controller = new AbortController();
    getCountryDetails(regionCode, controller.signal, apiBase)
      .then((data) => {
        setFetchState({
          settledKey: requestKey,
          details: data,
          error: null,
        });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        console.error("Country fetch error:", err);
        setFetchState((prev) => ({
          ...prev,
          settledKey: requestKey,
          error: "Signal lost",
        }));
      });
    return () => controller.abort();
  }, [regionCode, apiBase, requestKey]);

  const retry = useCallback(() => setRetryKey((k) => k + 1), []);

  const fullName = ISO_TO_MAP_NAME[regionCode] || regionCode;
  const loading = fetchState.settledKey !== requestKey;
  const isStale =
    !!fetchState.details && fetchState.details.region_code !== regionCode;
  const showSkeleton = loading && (!fetchState.details || isStale);
  const current = fetchState.details && !isStale ? fetchState.details : null;
  const error = fetchState.settledKey === requestKey ? fetchState.error : null;

  const score = current?.demand ? current.demand.demand_score : null;
  const tier = score !== null ? tierOf(score) : null;

  return (
    <section
      style={{ fontFamily: FONT }}
      className="relative overflow-hidden bg-[#0c0517]/90 border-2 border-pink-500/30 shadow-[0_0_35px_rgba(236,72,153,0.12)] backdrop-blur-2xl rounded-xl p-5 md:p-6 space-y-6"
    >
      <div className="pointer-events-none absolute -top-24 -left-24 w-72 h-72 bg-pink-600/20 rounded-full blur-[90px]" />
      <div className="pointer-events-none absolute -bottom-24 -right-24 w-72 h-72 bg-cyan-500/15 rounded-full blur-[90px]" />

      <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-cyan-400 via-pink-500 to-orange-500" />

      {/* Header + country switcher */}
      <div className="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-pink-500/20 pb-4">
        <div className="flex items-center gap-3.5">
          <div className="p-2.5 rounded-lg bg-gradient-to-br from-pink-500/20 to-orange-500/20 border border-pink-500/50 shadow-[0_0_15px_rgba(236,72,153,0.3)]">
            <MapPin className="w-5 h-5 text-pink-400 drop-shadow-[0_0_6px_rgba(244,114,182,0.8)]" />
          </div>
          <div>
            <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-[0.25em] text-cyan-400 font-black">
              <Radio className="w-3 h-3 animate-pulse text-pink-500" />
              <span>Leonida Satellite // Sector Intel</span>
            </div>
            <h2 className="text-2xl md:text-3xl font-black italic uppercase tracking-wider text-transparent bg-clip-text bg-gradient-to-r from-white via-pink-100 to-orange-300 drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]">
              {fullName}{" "}
              <span className="text-pink-500 not-italic text-lg font-mono">
                [{regionCode}]
              </span>
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {allCountries.map((c) => {
            const isSelected = c.region_code === regionCode;
            return (
              <button
                key={c.region_code}
                onClick={() => onSelectCountry(c.region_code)}
                aria-pressed={isSelected}
                className={`text-xs px-3 py-1.5 -skew-x-12 border transition-all duration-200 cursor-pointer font-mono uppercase tracking-wider focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                  isSelected
                    ? "bg-gradient-to-r from-pink-600 to-orange-500 border-pink-300 text-white font-black shadow-[0_0_15px_rgba(236,72,153,0.6)] scale-105"
                    : "bg-[#160a29]/80 border-purple-500/30 text-purple-300/70 hover:text-cyan-300 hover:border-cyan-400/60 hover:bg-cyan-950/30"
                }`}
              >
                <span className="inline-block skew-x-12">{c.region_code}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Body */}
      {error && !current ? (
        <div className="relative z-10 flex flex-col items-center gap-3 py-14 text-center">
          <AlertTriangle className="w-8 h-8 text-pink-500 drop-shadow-[0_0_8px_rgba(236,72,153,0.7)]" />
          <div className="text-xs font-mono uppercase tracking-[0.2em] text-pink-300">
            [ {error} // could not reach Vice Network for {fullName} ]
          </div>
          <button
            onClick={retry}
            className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider px-4 py-1.5 rounded-lg border border-cyan-400/50 text-cyan-300 bg-cyan-500/10 hover:bg-cyan-500/20 transition cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Retry
          </button>
        </div>
      ) : showSkeleton ? (
        <Skeleton />
      ) : (
        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* LEFT: stat box */}
          <div className="lg:col-span-4 bg-[#130824]/90 border-l-4 border-l-pink-500 border-t border-r border-b border-purple-500/20 rounded-r-xl p-5 flex flex-col gap-6 shadow-inner">
            <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-5">
              <div className="space-y-2">
                <div className="text-[11px] font-black uppercase tracking-[0.15em] text-purple-300">
                  Hype Wanted Level
                </div>
                {tier && (
                  <span
                    className={`inline-block text-[10px] font-black tracking-widest px-2 py-0.5 rounded border ${tier.cls}`}
                  >
                    {tier.label}
                  </span>
                )}
                <div className="bg-black/40 px-3 py-2 rounded-lg border border-cyan-500/20 w-fit">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-purple-300">
                    YT Chart Share
                  </div>
                  <div className="text-xl font-black text-cyan-400 flex items-center gap-1 drop-shadow-[0_0_8px_rgba(34,211,238,0.5)]">
                    <Flame className="w-4 h-4 text-orange-500 fill-orange-500" />
                    {current?.youtube_dominance_pct !== null &&
                    current?.youtube_dominance_pct !== undefined
                      ? `${current.youtube_dominance_pct}%`
                      : "N/A"}
                  </div>
                </div>
              </div>
              <HypeRing score={score} />
            </div>

            <div className="space-y-4">
              <StatBar
                label="YouTube Trending Velocity"
                value={current?.demand?.youtube ?? 0}
                gradient="from-pink-600 via-rose-500 to-orange-400"
                glow="0 0 10px rgba(244,63,94,0.6)"
              />
              <StatBar
                label="Twitch Language Viewership"
                value={current?.demand?.twitch ?? 0}
                gradient="from-purple-600 via-fuchsia-500 to-pink-400"
                glow="0 0 10px rgba(217,70,239,0.6)"
              />
              <StatBar
                label="Wikipedia Curiosity"
                value={current?.demand?.wiki ?? 0}
                gradient="from-blue-500 via-cyan-400 to-teal-300"
                glow="0 0 10px rgba(34,211,238,0.6)"
              />
            </div>

            <div className="mt-auto pt-3 border-t border-purple-500/20 flex items-center justify-between text-xs">
              <span className="uppercase tracking-wider text-[11px] font-bold text-purple-300">
                Trending GTA VI Views
              </span>
              <span className="font-mono text-sm font-black text-orange-400 bg-orange-500/10 px-2.5 py-1 rounded border border-orange-500/30">
                {current?.youtube_trending_views
                  ? current.youtube_trending_views.toLocaleString()
                  : "NO FEED"}
              </span>
            </div>
          </div>

          {/* RIGHT: top videos */}
          <div className="lg:col-span-8 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-[#160a29]/70 px-3.5 py-2 rounded-lg border border-purple-500/20">
              <div className="flex items-center gap-2 text-xs font-black italic uppercase tracking-wider text-white">
                <PlayCircle className="w-4 h-4 text-pink-500 shrink-0" />
                <span>
                  Vice Feed // Top Trending in{" "}
                  <span className="text-cyan-400">{fullName}</span>
                </span>
              </div>
              <span className="text-[10px] font-mono uppercase tracking-widest text-pink-400 bg-pink-500/10 px-2 py-0.5 rounded border border-pink-500/30">
                ● Live Chart
              </span>
            </div>

            {!current?.top_videos?.length ? (
              <div className="bg-[#120721]/60 border border-dashed border-purple-500/30 rounded-xl p-10 text-center text-xs font-mono uppercase tracking-widest text-purple-300/60">
                [ No Broadcast Signals Captured for {fullName} ]
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
                {current.top_videos.map((v, idx) => (
                  <a
                    key={v.video_id}
                    href={v.url}
                    target="_blank"
                    rel="noreferrer"
                    className="group relative bg-[#130824]/90 hover:bg-[#1c0c36] border border-purple-500/25 hover:border-pink-500 rounded-lg overflow-hidden transition-all duration-300 flex flex-col hover:-translate-y-1 hover:shadow-[0_10px_25px_-5px_rgba(236,72,153,0.4)] focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                  >
                    <div className="relative aspect-video bg-gradient-to-br from-[#2a1250] to-[#0c0517] overflow-hidden">
                      {!brokenThumbs[v.video_id] ? (
                        <img
                          src={`https://i.ytimg.com/vi/${v.video_id}/mqdefault.jpg`}
                          alt={v.title}
                          className="w-full h-full object-cover group-hover:scale-110 transition duration-500 opacity-90 group-hover:opacity-100"
                          loading="lazy"
                          onError={() =>
                            setBrokenThumbs((prev) => ({
                              ...prev,
                              [v.video_id]: true,
                            }))
                          }
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center">
                          <PlayCircle className="w-10 h-10 text-pink-500/50" />
                        </div>
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-[#130824] via-transparent to-transparent opacity-90" />

                      <span className="absolute top-2 left-2 bg-pink-600 text-white text-[10px] font-black italic px-2 py-0.5 -skew-x-12 shadow-md">
                        #{idx + 1}
                      </span>

                      <span className="absolute bottom-2 right-2 bg-black/80 backdrop-blur-md border border-cyan-400/40 text-[10px] font-mono font-bold text-cyan-300 px-2 py-0.5 rounded-sm shadow-[0_0_10px_rgba(0,0,0,0.8)]">
                        {formatCompact(v.views)} VIEWS
                      </span>
                    </div>

                    <div className="p-3 flex-1 flex flex-col justify-between gap-2.5">
                      <div className="text-xs font-bold text-white/90 line-clamp-2 leading-snug group-hover:text-pink-300 transition-colors">
                        {v.title}
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-purple-300/70 pt-1.5 border-t border-white/5">
                        <span className="truncate group-hover:text-cyan-300 transition-colors">
                          @{v.channel}
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          {v.likes > 0 && (
                            <span className="flex items-center gap-1 text-pink-400/90">
                              <Heart className="w-3 h-3 fill-pink-500/60" />
                              {formatCompact(v.likes)}
                            </span>
                          )}
                          <ExternalLink className="w-3.5 h-3.5 text-purple-400 group-hover:text-pink-400 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                        </div>
                      </div>
                    </div>
                  </a>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
