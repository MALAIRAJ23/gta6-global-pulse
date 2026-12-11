import { useEffect, useMemo, useRef } from "react";
import * as echarts from "echarts";
import type { KeywordItem, PostTimelinePoint, TopicItem } from "../lib/api";

const FONT = "Rajdhani, Oswald, 'Segoe UI', system-ui, sans-serif";

const C = {
  cyan: "#00f0ff",
  pink: "#ff007f",
  purple: "#a855f7",
  deepPurple: "#7e22ce",
  orange: "#ff8a00",
  text: "#f5e9ff",
  muted: "#c084fc",
  panel: "rgba(12, 5, 23, 0.96)",
};

const tooltipBase = {
  backgroundColor: C.panel,
  borderWidth: 1,
  padding: [8, 12],
  textStyle: { color: "#ffffff", fontSize: 13, fontFamily: FONT },
  extraCssText:
    "border-radius: 8px; backdrop-filter: blur(6px); box-shadow: 0 0 18px rgba(255,0,127,0.35);",
};

function useEChart() {
  const ref = useRef<HTMLDivElement | null>(null);
  const inst = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    if (!ref.current) return;
    const chart = echarts.init(ref.current);
    inst.current = chart;
    const ro = new ResizeObserver(() => chart.resize());
    ro.observe(ref.current);
    return () => {
      ro.disconnect();
      chart.dispose();
      inst.current = null;
    };
  }, []);

  return { ref, inst };
}

function emptyState(text: string) {
  return [
    {
      type: "text",
      left: "center",
      top: "middle",
      style: {
        text,
        fill: C.muted,
        font: `700 14px ${FONT}`,
        letterSpacing: 2,
      },
    },
  ];
}

const SENTIMENT_SLICES = [
  {
    key: "positive",
    name: "POSITIVE",
    color: C.cyan,
    glow: "rgba(0,240,255,0.55)",
  },
  {
    key: "neutral",
    name: "NEUTRAL",
    color: C.deepPurple,
    glow: "rgba(126,34,206,0.5)",
  },
  {
    key: "negative",
    name: "NEGATIVE",
    color: C.pink,
    glow: "rgba(255,0,127,0.6)",
  },
  {
    key: "non-en",
    name: "NON-EN",
    color: C.orange,
    glow: "rgba(255,138,0,0.55)",
  },
] as const;

export function SentimentDonutChart({
  sentiments,
}: {
  sentiments: Record<string, number>;
}) {
  const { ref, inst } = useEChart();

  const items = useMemo(
    () =>
      SENTIMENT_SLICES.map((s) => ({
        ...s,
        value: sentiments?.[s.key] || 0,
      })).filter((d) => d.value > 0),
    [sentiments]
  );

  const total = useMemo(
    () => items.reduce((acc, cur) => acc + cur.value, 0),
    [items]
  );

  useEffect(() => {
    const chart = inst.current;
    if (!chart) return;

    const data = items.map((s) => ({
      value: s.value,
      name: s.name,
      itemStyle: {
        color: s.color,
        shadowBlur: 14,
        shadowColor: s.glow,
      },
    }));

    chart.setOption(
      {
        backgroundColor: "transparent",
        textStyle: { fontFamily: FONT },
        animationDuration: 700,
        animationEasing: "cubicOut",
        tooltip: {
          ...tooltipBase,
          trigger: "item",
          borderColor: C.pink,
          formatter: (p: any) =>
            `<div style="letter-spacing:1px;text-transform:uppercase;">
              <span style="color:${p.color};font-weight:900;">● ${p.name}</span><br/>
              SIGNALS: <b style="color:${C.cyan}">${p.value}</b>
              <span style="color:#d8b4fe">(${p.percent}%)</span>
            </div>`,
        },
        graphic: total === 0 ? emptyState("NO SIGNALS YET") : [],
        series: [
          {
            type: "pie",
            radius: ["60%", "84%"],
            center: ["50%", "50%"],
            avoidLabelOverlap: true,
            padAngle: 2,
            itemStyle: {
              borderRadius: 6,
              borderColor: "#0c0517",
              borderWidth: 2,
            },
            label: {
              show: total > 0,
              position: "center",
              formatter: () => `{total|${total}}\n{sub|TOTAL SIGNALS}`,
              rich: {
                total: {
                  color: "#ffffff",
                  fontSize: 30,
                  fontWeight: 900,
                  fontStyle: "italic",
                  fontFamily: FONT,
                  lineHeight: 34,
                },
                sub: {
                  color: C.pink,
                  fontSize: 11,
                  fontWeight: 700,
                  fontFamily: FONT,
                  letterSpacing: 1.5,
                  lineHeight: 16,
                },
              },
            },
            emphasis: {
              scaleSize: 5,
              label: {
                show: true,
                formatter: (p: any) => `{val|${p.value}}\n{name|${p.name}}`,
                rich: {
                  val: {
                    color: "#ffffff",
                    fontSize: 30,
                    fontWeight: 900,
                    fontStyle: "italic",
                    fontFamily: FONT,
                    lineHeight: 34,
                  },
                  name: {
                    color: C.cyan,
                    fontSize: 11,
                    fontWeight: 700,
                    fontFamily: FONT,
                    letterSpacing: 1.5,
                    lineHeight: 16,
                  },
                },
              },
            },
            labelLine: { show: false },
            data,
          },
        ],
      },
      true
    );
  }, [inst, items, total]);

  return (
    <div className="w-full h-full min-h-[250px] flex flex-col">
      <div ref={ref} className="w-full flex-1 min-h-[185px]" />
      {total > 0 && (
        <div
          className="grid grid-cols-2 gap-x-4 gap-y-1.5 pt-2.5 border-t border-white/10 shrink-0"
          style={{ fontFamily: FONT }}
        >
          {items.map((item) => {
            const pct = Math.round((item.value / total) * 100);
            return (
              <div
                key={item.key}
                className="flex items-center justify-between gap-1.5 min-w-0 text-xs font-bold tracking-wide"
              >
                <span className="flex items-center gap-1.5 text-purple-100 truncate">
                  <span
                    className="w-2.5 h-2 rounded-xs shrink-0"
                    style={{
                      backgroundColor: item.color,
                      boxShadow: `0 0 8px ${item.glow}`,
                    }}
                  />
                  <span className="truncate">{item.name}</span>
                </span>
                <span className="text-slate-200 font-mono shrink-0">{pct}%</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function TopicBreakdownChart({
  topics,
  onSelectTopic,
}: {
  topics: TopicItem[];
  onSelectTopic: (topic: string) => void;
}) {
  const { ref, inst } = useEChart();

  useEffect(() => {
    const chart = inst.current;
    if (!chart) return;

    const filtered = (topics || [])
      .filter((t) => t.topic !== "General")
      .slice(0, 6)
      .reverse();

    chart.setOption(
      {
        backgroundColor: "transparent",
        textStyle: { fontFamily: FONT },
        animationDuration: 600,
        animationEasing: "cubicOut",
        graphic: filtered.length === 0 ? emptyState("NO TOPICS YET") : [],
        tooltip: {
          ...tooltipBase,
          trigger: "axis",
          borderColor: C.cyan,
          axisPointer: {
            type: "shadow",
            shadowStyle: { color: "rgba(255, 0, 127, 0.08)" },
          },
          formatter: (params: any) => {
            const p = params[0];
            return `<div style="text-transform:uppercase;letter-spacing:1px;">
              <b style="color:${C.pink}">// ${p.name}</b><br/>
              VOLUME: <b style="color:${C.cyan}">${p.value}</b><br/>
              <span style="font-size:11px;color:#f9a8d4">[CLICK TO FILTER FEED]</span>
            </div>`;
          },
        },
        grid: { left: 8, right: 48, top: 8, bottom: 8, containLabel: true },
        xAxis: {
          type: "value",
          max: (v: any) => Math.ceil(v.max * 1.15),
          axisLabel: { show: false },
          axisLine: { show: false },
          axisTick: { show: false },
          splitLine: {
            lineStyle: { color: "rgba(236, 72, 153, 0.10)", type: "dashed" },
          },
        },
        yAxis: {
          type: "category",
          data: filtered.map((t) => t.topic.toUpperCase()),
          axisLine: { show: false },
          axisTick: { show: false },
          axisLabel: {
            color: C.text,
            fontSize: 13,
            fontWeight: 700,
            fontFamily: FONT,
            width: 130,
            overflow: "truncate",
          },
        },
        series: [
          {
            type: "bar",
            data: filtered.map((t) => t.count),
            barWidth: "42%",
            barMaxWidth: 24,
            showBackground: true,
            backgroundStyle: {
              color: "rgba(255, 255, 255, 0.04)",
              borderRadius: 8,
            },
            label: {
              show: true,
              position: "right",
              color: "#ffffff",
              fontSize: 14,
              fontWeight: 700,
              fontFamily: FONT,
            },
            itemStyle: {
              borderRadius: 8,
              shadowBlur: 10,
              shadowColor: "rgba(255, 0, 127, 0.4)",
              color: new echarts.graphic.LinearGradient(0, 0, 1, 0, [
                { offset: 0, color: "#7e22ce" },
                { offset: 0.55, color: C.pink },
                { offset: 1, color: C.orange },
              ]),
            },
            emphasis: {
              itemStyle: {
                shadowBlur: 18,
                shadowColor: "rgba(0, 240, 255, 0.8)",
                color: new echarts.graphic.LinearGradient(0, 0, 1, 0, [
                  { offset: 0, color: C.pink },
                  { offset: 1, color: C.cyan },
                ]),
              },
            },
          },
        ],
      },
      true
    );

    chart.off("click");
    chart.on("click", (params: any) => {
      if (params.dataIndex !== undefined) {
        const originalTopic = filtered[params.dataIndex]?.topic;
        if (originalTopic) onSelectTopic(originalTopic);
      }
    });
  }, [inst, topics, onSelectTopic]);

  return <div ref={ref} className="w-full h-[230px] cursor-pointer" />;
}

export function TrendingKeywordsChart({
  keywords,
  selectedKeyword,
  onSelectKeyword,
}: {
  keywords: KeywordItem[];
  selectedKeyword: string;
  onSelectKeyword: (word: string) => void;
}) {
  const { ref, inst } = useEChart();

  useEffect(() => {
    const chart = inst.current;
    if (!chart) return;

    const top = (keywords || []).slice(0, 10).reverse();
    const hasSelection = !!selectedKeyword;

    chart.setOption(
      {
        backgroundColor: "transparent",
        textStyle: { fontFamily: FONT },
        animationDuration: 600,
        animationEasing: "cubicOut",
        graphic: top.length === 0 ? emptyState("NO KEYWORDS YET") : [],
        tooltip: {
          ...tooltipBase,
          trigger: "axis",
          borderColor: C.pink,
          axisPointer: {
            type: "shadow",
            shadowStyle: { color: "rgba(0, 240, 255, 0.08)" },
          },
          formatter: (params: any) => {
            const p = params[0];
            return `<div style="text-transform:uppercase;letter-spacing:1px;">
              <b style="color:${C.cyan}">#${p.name}</b><br/>
              MENTIONS: <b style="color:${C.orange}">${p.value}</b><br/>
              <span style="font-size:11px;color:${C.pink}">[CLICK TO FILTER FEED]</span>
            </div>`;
          },
        },
        grid: { left: 8, right: 48, top: 8, bottom: 8, containLabel: true },
        xAxis: {
          type: "value",
          max: (v: any) => Math.ceil(v.max * 1.15),
          axisLabel: { show: false },
          axisLine: { show: false },
          axisTick: { show: false },
          splitLine: {
            lineStyle: { color: "rgba(236, 72, 153, 0.10)", type: "dashed" },
          },
        },
        yAxis: {
          type: "category",
          data: top.map((k) => k.word),
          axisLine: { show: false },
          axisTick: { show: false },
          axisLabel: {
            formatter: (val: string) => `#${val.toUpperCase()}`,
            color: "#22d3ee",
            fontSize: 13,
            fontWeight: 700,
            fontFamily: FONT,
            width: 105,
            overflow: "truncate",
          },
        },
        series: [
          {
            type: "bar",
            barWidth: "42%",
            barMaxWidth: 22,
            showBackground: true,
            backgroundStyle: {
              color: "rgba(255, 255, 255, 0.04)",
              borderRadius: 8,
            },
            label: {
              show: true,
              position: "right",
              color: "#ffffff",
              fontSize: 14,
              fontWeight: 700,
              fontFamily: FONT,
            },
            data: top.map((k) => {
              const isSelected = selectedKeyword === k.word;
              return {
                value: k.count,
                itemStyle: {
                  borderRadius: 8,
                  opacity: hasSelection && !isSelected ? 0.35 : 1,
                  shadowBlur: isSelected ? 16 : 8,
                  shadowColor: isSelected
                    ? "rgba(0, 240, 255, 0.8)"
                    : "rgba(255, 0, 127, 0.35)",
                  color: isSelected
                    ? new echarts.graphic.LinearGradient(0, 0, 1, 0, [
                        { offset: 0, color: C.cyan },
                        { offset: 1, color: "#ffffff" },
                      ])
                    : new echarts.graphic.LinearGradient(0, 0, 1, 0, [
                        { offset: 0, color: "#581c87" },
                        { offset: 0.6, color: "#ec4899" },
                        { offset: 1, color: "#fb923c" },
                      ]),
                },
              };
            }),
          },
        ],
      },
      true
    );

    chart.off("click");
    chart.on("click", (params: any) => {
      if (params.name) {
        onSelectKeyword(selectedKeyword === params.name ? "" : params.name);
      }
    });
  }, [inst, keywords, selectedKeyword, onSelectKeyword]);

  return <div ref={ref} className="w-full h-[230px] cursor-pointer" />;
}

export function PostVelocityChart({
  timeline,
}: {
  timeline: PostTimelinePoint[];
}) {
  const { ref, inst } = useEChart();

  useEffect(() => {
    const chart = inst.current;
    if (!chart) return;

    const pts = timeline || [];

    chart.setOption(
      {
        backgroundColor: "transparent",
        textStyle: { fontFamily: FONT },
        animationDuration: 600,
        animationEasing: "cubicOut",
        graphic: pts.length === 0 ? emptyState("NO VELOCITY DATA YET") : [],
        tooltip: {
          ...tooltipBase,
          trigger: "axis",
          borderColor: C.cyan,
          axisPointer: {
            type: "shadow",
            shadowStyle: { color: "rgba(0, 240, 255, 0.08)" },
          },
          formatter: (params: any) => {
            const list = Array.isArray(params) ? params : [params];
            if (!list.length) return "";
            const minute = list[0].axisValue;
            const rows = list
              .map((p: any) => {
                const isMood = p.seriesName === "Avg Mood";
                const val = isMood ? Number(p.value).toFixed(2) : p.value;
                return `<div style="display:flex;justify-content:space-between;gap:14px;">
                  <span style="color:${p.color};font-weight:700;">● ${p.seriesName}</span>
                  <b>${val}</b>
                </div>`;
              })
              .join("");
            return `<div style="letter-spacing:0.5px;">
              <div style="color:#ffd9a8;font-weight:700;margin-bottom:4px;">${minute} UTC</div>
              ${rows}
            </div>`;
          },
        },
        legend: {
          top: 0,
          data: ["Posts / Min", "Avg Mood"],
          textStyle: {
            color: "#e9d5ff",
            fontSize: 12,
            fontFamily: FONT,
            fontWeight: 700,
          },
        },
        grid: { left: 8, right: 12, top: 32, bottom: 8, containLabel: true },
        xAxis: {
          type: "category",
          data: pts.map((p) => p.minute),
          axisLine: { lineStyle: { color: "rgba(168,85,247,0.35)" } },
          axisTick: { show: false },
          axisLabel: { color: C.muted, fontSize: 11, fontFamily: FONT },
        },
        yAxis: [
          {
            type: "value",
            name: "Posts",
            nameTextStyle: {
              color: C.pink,
              fontSize: 11,
              fontWeight: 700,
              fontFamily: FONT,
            },
            splitLine: {
              lineStyle: { color: "rgba(236, 72, 153, 0.10)", type: "dashed" },
            },
            axisLabel: { color: C.muted, fontSize: 11, fontFamily: FONT },
          },
          {
            type: "value",
            name: "Mood",
            min: -1,
            max: 1,
            nameTextStyle: {
              color: C.cyan,
              fontSize: 11,
              fontWeight: 700,
              fontFamily: FONT,
            },
            splitLine: { show: false },
            axisLabel: { color: C.cyan, fontSize: 11, fontFamily: FONT },
          },
        ],
        series: [
          {
            name: "Posts / Min",
            type: "bar",
            data: pts.map((p) => p.posts),
            barMaxWidth: 24,
            itemStyle: {
              borderRadius: [6, 6, 0, 0],
              color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                { offset: 0, color: C.pink },
                { offset: 1, color: "#581c87" },
              ]),
            },
          },
          {
            name: "Avg Mood",
            type: "line",
            yAxisIndex: 1,
            smooth: true,
            symbolSize: 6,
            data: pts.map((p) => p.avg_sentiment),
            lineStyle: {
              color: C.cyan,
              width: 2.5,
              shadowColor: "rgba(0, 240, 255, 0.7)",
              shadowBlur: 8,
            },
            itemStyle: { color: C.cyan },
          },
        ],
      },
      true
    );
  }, [inst, timeline]);

  return <div ref={ref} className="w-full h-[230px]" />;
}
