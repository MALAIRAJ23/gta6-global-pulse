import { useEffect, useRef } from "react";
import * as echarts from "echarts";
import type {
  StockPoint,
  TwitchForecastPoint,
  TwitchPoint,
} from "../lib/api";

const VC = {
  pink: "#ff2e88",
  orange: "#ff8a3d",
  purple: "#a855f7",
  teal: "#2de2e6",
  gold: "#ffd166",
  sand: "#ffd9a8",
  muted: "#b49ac9",
  grid: "rgba(255, 46, 136, 0.10)",
  axis: "rgba(168, 85, 247, 0.35)",
};

const FONT = "Rajdhani, Oswald, 'Segoe UI', system-ui, sans-serif";

const fmtViewers = (v: number) =>
  v >= 1000 ? `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}k` : String(Math.round(v));

const fmtTime = (ms: number) =>
  new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

export function LiveTrendChart({
  twitch,
  stock,
  forecast = [],
}: {
  twitch: TwitchPoint[];
  stock: StockPoint[];
  forecast?: TwitchForecastPoint[];
}) {
  const chartRef = useRef<HTMLDivElement | null>(null);
  const instanceRef = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    if (!chartRef.current) return;
    const chart = echarts.init(chartRef.current);
    instanceRef.current = chart;

    const resizeObserver = new ResizeObserver(() => chart.resize());
    resizeObserver.observe(chartRef.current);

    return () => {
      resizeObserver.disconnect();
      chart.dispose();
      instanceRef.current = null;
    };
  }, []);

  useEffect(() => {
    const chart = instanceRef.current;
    if (!chart) return;

    const viewerData = twitch.map((t) => [new Date(t.time).getTime(), t.viewers]);
    const stockData = stock.map((s) => [new Date(s.time).getTime(), s.price]);

    const last = twitch.length > 0 ? twitch[twitch.length - 1] : null;
    const lastTs = last ? new Date(last.time).getTime() : null;

    const forecastData: number[][] = [];
    const ci95Base: number[][] = [];
    const ci95Span: number[][] = [];
    const ci80Base: number[][] = [];
    const ci80Span: number[][] = [];

    if (last && lastTs !== null && forecast.length > 0) {
      forecastData.push([lastTs, last.viewers]);
      ci95Base.push([lastTs, last.viewers]);
      ci95Span.push([lastTs, 0]);
      ci80Base.push([lastTs, last.viewers]);
      ci80Span.push([lastTs, 0]);
    }
    const forecastByTs = new Map<number, TwitchForecastPoint>();
    forecast.forEach((f) => {
      const ts = new Date(f.time).getTime();
      if (lastTs === null || ts > lastTs) {
        forecastData.push([ts, f.predicted_viewers]);
        forecastByTs.set(ts, f);
        const l95 = f.lower_95 ?? f.predicted_viewers;
        const u95 = f.upper_95 ?? f.predicted_viewers;
        const l80 = f.lower_80 ?? f.predicted_viewers;
        const u80 = f.upper_80 ?? f.predicted_viewers;
        ci95Base.push([ts, l95]);
        ci95Span.push([ts, Math.max(0, u95 - l95)]);
        ci80Base.push([ts, l80]);
        ci80Span.push([ts, Math.max(0, u80 - l80)]);
      }
    });

    const hasData = viewerData.length > 0;

    chart.setOption(
      {
        backgroundColor: "transparent",
        textStyle: { fontFamily: FONT },
        animationDuration: 700,
        animationEasing: "cubicOut",
        graphic: hasData
          ? []
          : [
              {
                type: "text",
                left: "center",
                top: "middle",
                style: {
                  text: "NO DATA YET",
                  fill: VC.muted,
                  font: `700 12px ${FONT}`,
                  letterSpacing: 2,
                },
              },
            ],
        tooltip: {
          trigger: "axis",
          backgroundColor: "rgba(20, 8, 38, 0.96)",
          borderColor: VC.pink,
          borderWidth: 1,
          padding: [8, 12],
          textStyle: { color: "#fff4e6", fontSize: 13, fontFamily: FONT },
          extraCssText:
            "box-shadow: 0 0 18px rgba(255,46,136,0.45); border-radius: 8px;",
          axisPointer: {
            type: "line",
            lineStyle: { color: VC.orange, width: 1, type: "dashed" },
          },
          formatter: (params: any) => {
            const list = (Array.isArray(params) ? params : [params]).filter(
              (p: any) =>
                p.value &&
                p.value[1] !== null &&
                p.value[1] !== undefined &&
                !String(p.seriesName).startsWith("CI ")
            );
            if (list.length === 0) return "";
            const header = `<div style="font-weight:700;letter-spacing:0.06em;color:${VC.sand};margin-bottom:6px">${fmtTime(
              list[0].value[0]
            )}</div>`;
            const rows = list
              .map((p: any) => {
                const isStock = p.seriesName.startsWith("TTWO");
                const val = isStock
                  ? `$${Number(p.value[1]).toFixed(2)}`
                  : Math.round(p.value[1]).toLocaleString();
                let extra = "";
                if (p.seriesName === "ML Forecast") {
                  const pt = forecastByTs.get(p.value[0]);
                  if (pt && pt.lower_95 != null && pt.upper_95 != null) {
                    extra = `<div style="font-size:11px;color:${VC.muted};text-align:right">95% CI: ${pt.lower_95.toLocaleString()} – ${pt.upper_95.toLocaleString()}</div>`;
                  }
                }
                return `<div style="display:flex;justify-content:space-between;gap:18px;align-items:center">
                  <span><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${p.color};margin-right:6px"></span>${p.seriesName}</span>
                  <b>${val}</b>
                </div>${extra}`;
              })
              .join("");
            return header + rows;
          },
        },
        legend: {
          data: ["Live Viewers", "ML Forecast", "TTWO Stock ($)"],
          icon: "roundRect",
          itemWidth: 16,
          itemHeight: 4,
          itemGap: 16,
          textStyle: {
            color: VC.sand,
            fontSize: 11,
            fontFamily: FONT,
            fontWeight: 600,
          },
          top: 0,
        },
        grid: { left: 8, right: 8, top: 36, bottom: 8, containLabel: true },
        xAxis: {
          type: "time",
          axisLine: { lineStyle: { color: VC.axis } },
          axisTick: { show: false },
          splitLine: { show: false },
          axisLabel: {
            color: VC.muted,
            fontSize: 11,
            fontFamily: FONT,
            hideOverlap: true,
            formatter: (v: number) => fmtTime(v),
          },
        },
        yAxis: [
          {
            type: "value",
            name: "Viewers",
            nameTextStyle: {
              color: VC.pink,
              fontSize: 11,
              fontWeight: 700,
              fontFamily: FONT,
              align: "left",
            },
            splitLine: { lineStyle: { color: VC.grid, type: "dashed" } },
            axisLine: { show: false },
            axisTick: { show: false },
            axisLabel: {
              color: VC.muted,
              fontSize: 10,
              fontFamily: FONT,
              formatter: (v: number) => fmtViewers(v),
            },
          },
          {
            type: "value",
            name: "TTWO ($)",
            scale: true,
            nameTextStyle: {
              color: VC.teal,
              fontSize: 11,
              fontWeight: 700,
              fontFamily: FONT,
              align: "right",
            },
            splitLine: { show: false },
            axisLine: { show: false },
            axisTick: { show: false },
            axisLabel: {
              color: VC.teal,
              fontSize: 10,
              fontFamily: FONT,
              formatter: (v: number) => `$${v}`,
            },
          },
        ],
        series: [
          {
            name: "Live Viewers",
            type: "line",
            smooth: true,
            showSymbol: false,
            symbolSize: 7,
            data: viewerData,
            lineStyle: {
              width: 3,
              color: new echarts.graphic.LinearGradient(0, 0, 1, 0, [
                { offset: 0, color: VC.purple },
                { offset: 0.5, color: VC.pink },
                { offset: 1, color: VC.orange },
              ]),
              shadowColor: "rgba(255, 46, 136, 0.7)",
              shadowBlur: 12,
            },
            itemStyle: { color: VC.pink, borderColor: "#fff", borderWidth: 1 },
            emphasis: { focus: "series" },
            areaStyle: {
              color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                { offset: 0, color: "rgba(255, 46, 136, 0.40)" },
                { offset: 0.6, color: "rgba(168, 85, 247, 0.14)" },
                { offset: 1, color: "rgba(168, 85, 247, 0.01)" },
              ]),
            },
            markLine:
              lastTs !== null && forecastData.length > 0
                ? {
                    silent: true,
                    symbol: "none",
                    animation: false,
                    lineStyle: {
                      color: "rgba(255, 217, 168, 0.55)",
                      type: "dashed",
                      width: 1,
                    },
                    label: {
                      formatter: "NOW",
                      color: VC.sand,
                      fontSize: 10,
                      fontWeight: 700,
                      fontFamily: FONT,
                      letterSpacing: 1.5,
                      position: "insideEndTop",
                    },
                    data: [{ xAxis: lastTs }],
                  }
                : undefined,
          },
          {
            name: "CI 95 Base",
            type: "line",
            stack: "ci95",
            smooth: true,
            showSymbol: false,
            silent: true,
            lineStyle: { opacity: 0 },
            areaStyle: { opacity: 0 },
            data: ci95Base,
          },
          {
            name: "CI 95 Band",
            type: "line",
            stack: "ci95",
            smooth: true,
            showSymbol: false,
            silent: true,
            lineStyle: { opacity: 0 },
            areaStyle: { color: "rgba(255, 209, 102, 0.12)" },
            data: ci95Span,
          },
          {
            name: "CI 80 Base",
            type: "line",
            stack: "ci80",
            smooth: true,
            showSymbol: false,
            silent: true,
            lineStyle: { opacity: 0 },
            areaStyle: { opacity: 0 },
            data: ci80Base,
          },
          {
            name: "CI 80 Band",
            type: "line",
            stack: "ci80",
            smooth: true,
            showSymbol: false,
            silent: true,
            lineStyle: { opacity: 0 },
            areaStyle: { color: "rgba(255, 209, 102, 0.22)" },
            data: ci80Span,
          },
          {
            name: "ML Forecast",
            type: "line",
            smooth: true,
            showSymbol: false,
            data: forecastData,
            lineStyle: {
              width: 3,
              type: "dashed",
              color: VC.gold,
              shadowColor: "rgba(255, 209, 102, 0.8)",
              shadowBlur: 10,
            },
            itemStyle: { color: VC.gold },
          },
          {
            name: "TTWO Stock ($)",
            type: "line",
            yAxisIndex: 1,
            smooth: true,
            showSymbol: false,
            data: stockData,
            lineStyle: {
              color: VC.teal,
              width: 2,
              type: "dashed",
              shadowColor: "rgba(45, 226, 230, 0.6)",
              shadowBlur: 8,
            },
            itemStyle: { color: VC.teal },
          },
        ],
      },
      true
    );
  }, [twitch, stock, forecast]);

  return <div ref={chartRef} className="w-full h-[250px]" />;
}
