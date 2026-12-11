import { useId } from "react";
import { ArrowDownRight, ShieldAlert } from "lucide-react";
import { ISO_TO_MAP_NAME, type CountryDemand } from "../lib/api";

const VC = {
  pink: "#ff2e88",
  orange: "#ff8a3d",
  purple: "#a855f7",
  teal: "#2de2e6",
  gold: "#ffd166",
};

export function MiniSparkline({
  values,
  color = "#fb7185",
}: {
  values: number[];
  color?: string;
}) {
  const uid = useId().replace(/:/g, "");
  const w = 110;
  const h = 34;
  const hasData = values.length >= 2;
  const pts = hasData ? values.slice(-16) : [];

  if (!hasData) {
    return (
      <svg width={w} height={h} className="overflow-visible">
        <line
          x1="0"
          y1={h / 2}
          x2={w}
          y2={h / 2}
          stroke={color}
          strokeOpacity="0.35"
          strokeWidth="2"
          strokeDasharray="4 4"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  const min = Math.min(...pts);
  const max = Math.max(...pts);
  const range = max - min || 1;

  const points = pts.map((v, i) => ({
    x: (i / (pts.length - 1)) * w,
    y: h - ((v - min) / range) * (h - 8) - 4,
  }));

  const line = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const area = `0,${h} ${line} ${w},${h}`;
  const lastPt = points[points.length - 1];

  return (
    <svg width={w} height={h} className="overflow-visible">
      <defs>
        <linearGradient id={`spark-fill-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.35" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>

      <polygon points={area} fill={`url(#spark-fill-${uid})`} />
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={line}
        style={{ filter: `drop-shadow(0 0 4px ${color})` }}
      />
      <circle cx={lastPt.x} cy={lastPt.y} r="5" fill={color} opacity="0.25" />
      <circle
        cx={lastPt.x}
        cy={lastPt.y}
        r="2.5"
        fill="#ffffff"
        stroke={color}
        strokeWidth="1.5"
      />
    </svg>
  );
}

export function SentimentGauge({ score }: { score: number }) {
  const uid = useId().replace(/:/g, "");
  const safe = Number.isFinite(score) ? score : 0;
  const normalized = Math.max(0, Math.min(1, (safe + 1) / 2));

  let mood = "Neutral / Mixed";
  let color = VC.gold;
  if (safe >= 0.15) {
    mood = "Mostly Positive";
    color = VC.teal;
  } else if (safe <= -0.15) {
    mood = "Cautious / Negative";
    color = VC.pink;
  }

  const angle = Math.PI * (1 - normalized);
  const dotX = 40 + 32 * Math.cos(angle);
  const dotY = 40 - 32 * Math.sin(angle);

  return (
    <div className="flex items-center gap-3 mt-1.5">
      <svg
        width="84"
        height="50"
        viewBox="0 0 80 48"
        className="shrink-0 overflow-visible"
      >
        <defs>
          <linearGradient id={`gauge-${uid}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={VC.pink} />
            <stop offset="50%" stopColor={VC.gold} />
            <stop offset="100%" stopColor={VC.teal} />
          </linearGradient>
        </defs>

        <path
          d="M 8 40 A 32 32 0 0 1 72 40"
          fill="none"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth="7"
          strokeLinecap="round"
        />
        <path
          d="M 8 40 A 32 32 0 0 1 72 40"
          fill="none"
          stroke={`url(#gauge-${uid})`}
          strokeWidth="7"
          strokeLinecap="round"
          pathLength="100"
          strokeDasharray="100"
          strokeDashoffset={100 * (1 - normalized)}
          style={{
            filter: `drop-shadow(0 0 5px ${color})`,
            transition: "stroke-dashoffset 0.7s ease",
          }}
        />
        <circle cx={dotX} cy={dotY} r="5.5" fill={color} opacity="0.3" />
        <circle
          cx={dotX}
          cy={dotY}
          r="3"
          fill="#ffffff"
          stroke={color}
          strokeWidth="1.5"
        />

        <text
          x="40"
          y="38"
          textAnchor="middle"
          fill="#ffffff"
          fontSize="13"
          fontWeight="800"
          fontStyle="italic"
        >
          {safe.toFixed(2)}
        </text>
      </svg>

      <div>
        <div className="text-sm font-bold" style={{ color }}>
          {mood}
        </div>
        <div className="text-[11px] text-slate-400">
          Live player mood (-1 to +1)
        </div>
      </div>
    </div>
  );
}

export function RiskMeter({
  bugs,
  leaks,
  alertsCount,
}: {
  bugs: number;
  leaks: number;
  alertsCount: number;
}) {
  const totalRisk = bugs + leaks * 2 + alertsCount * 3;

  let level: "LOW" | "ELEVATED" | "HIGH" = "LOW";
  let activeBars = 1;
  let pillClass = "bg-[#2de2e6]/10 text-[#2de2e6] border-[#2de2e6]/40";

  if (totalRisk >= 15) {
    level = "HIGH";
    activeBars = 3;
    pillClass =
      "bg-[#ff2e88]/15 text-[#ff2e88] border-[#ff2e88]/50 animate-pulse";
  } else if (totalRisk >= 6) {
    level = "ELEVATED";
    activeBars = 2;
    pillClass = "bg-[#ffd166]/10 text-[#ffd166] border-[#ffd166]/40";
  }

  const segments = [
    {
      active: activeBars >= 1,
      bg: "linear-gradient(90deg,#2de2e6,#22d3ee)",
      glow: "rgba(45,226,230,0.6)",
    },
    {
      active: activeBars >= 2,
      bg: "linear-gradient(90deg,#ffd166,#ff8a3d)",
      glow: "rgba(255,138,61,0.6)",
    },
    {
      active: activeBars >= 3,
      bg: "linear-gradient(90deg,#ff8a3d,#ff2e88)",
      glow: "rgba(255,46,136,0.7)",
    },
  ];

  return (
    <div className="mt-2 space-y-2.5">
      <div className="flex items-center justify-between">
        <div className="flex items-baseline gap-4">
          <div>
            <span
              className="text-2xl font-black text-[#ff2e88]"
              style={{ textShadow: "0 0 10px rgba(255,46,136,0.55)" }}
            >
              {bugs}
            </span>
            <span className="text-[11px] text-slate-400 ml-1 uppercase tracking-wider">
              Bugs
            </span>
          </div>
          <div>
            <span
              className="text-2xl font-black text-[#ffd166]"
              style={{ textShadow: "0 0 10px rgba(255,209,102,0.5)" }}
            >
              {leaks}
            </span>
            <span className="text-[11px] text-slate-400 ml-1 uppercase tracking-wider">
              Leaks
            </span>
          </div>
        </div>

        <span
          className={`text-[10px] font-bold px-2 py-0.5 rounded-full border flex items-center gap-1 tracking-wider ${pillClass}`}
        >
          <ShieldAlert className="w-3 h-3" />
          {level} RISK
        </span>
      </div>

      <div className="grid grid-cols-3 gap-1.5">
        {segments.map((s, i) => (
          <div
            key={i}
            className="h-1.5 rounded-full transition-all duration-500"
            style={{
              background: s.active ? s.bg : "rgba(255,255,255,0.08)",
              boxShadow: s.active ? `0 0 8px ${s.glow}` : "none",
            }}
          />
        ))}
      </div>
    </div>
  );
}

export function FloatingCountryCard({
  country,
  onInspectVideos,
}: {
  country: CountryDemand | undefined;
  onInspectVideos: () => void;
}) {
  if (!country) return null;
  const name = ISO_TO_MAP_NAME[country.region_code] || country.region_code;

  return (
    <div
      className="hidden sm:block absolute bottom-3 right-3 z-10 w-60 bg-[#140826]/90 border border-[#ff2e88]/40 backdrop-blur-xl rounded-xl p-3"
      style={{ boxShadow: "0 0 22px rgba(255,46,136,0.3)" }}
    >
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-bold tracking-widest uppercase text-[#ffd166]">
          Selected Market
        </span>
        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-white/10 text-slate-200">
          {country.region_code}
        </span>
      </div>
      <div className="text-sm font-extrabold text-white mt-0.5 truncate">
        {name}
      </div>

      <div className="mt-2 space-y-1 text-[11px]">
        <div className="flex justify-between">
          <span className="text-slate-400">Demand Index</span>
          <span className="font-extrabold text-[#ffd166]">
            {country.demand_score} / 100
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-400">YouTube Trend</span>
          <span className="font-semibold text-slate-200">
            {country.youtube}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-400">Twitch Lang</span>
          <span className="font-semibold text-slate-200">{country.twitch}</span>
        </div>
      </div>

      <button
        onClick={onInspectVideos}
        className="mt-2.5 w-full flex items-center justify-center gap-1 text-[11px] font-semibold py-1.5 rounded-lg bg-[#ff2e88]/20 hover:bg-[#ff2e88]/30 border border-[#ff2e88]/40 text-pink-200 transition cursor-pointer"
      >
        <span>Inspect Top YouTube Videos</span>
        <ArrowDownRight className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
