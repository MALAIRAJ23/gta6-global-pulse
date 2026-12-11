import { useEffect, useRef } from "react";
import * as echarts from "echarts";
import { feature } from "topojson-client";
import worldAtlas from "world-atlas/countries-110m.json";
import { ISO_TO_MAP_NAME, type CountryDemand } from "../lib/api";

const MAP_NAME_TO_ISO: Record<string, string> = Object.fromEntries(
  Object.entries(ISO_TO_MAP_NAME).map(([iso, name]) => [name, iso])
);

const VC = {
  pink: "#ff2e88",
  orange: "#ff8a3d",
  purple: "#a855f7",
  violet: "#6d3df0",
  teal: "#2de2e6",
  gold: "#ffd166",
  sand: "#ffd9a8",
  muted: "#b49ac9",
  land: "#1e1245",
  landBorder: "rgba(168, 85, 247, 0.35)",
};

const FONT = "Rajdhani, Oswald, 'Segoe UI', system-ui, sans-serif";

const HIGH_MIN = 70;
const MEDIUM_MIN = 45;

function tierColor(score: number): string {
  if (score >= HIGH_MIN) return VC.pink;
  if (score >= MEDIUM_MIN) return VC.purple;
  return VC.violet;
}

function cleanAntimeridianRing(ring: number[][]): number[][] {
  let crossesAntimeridian = false;
  for (let i = 1; i < ring.length; i++) {
    if (Math.abs(ring[i][0] - ring[i - 1][0]) > 180) {
      crossesAntimeridian = true;
      break;
    }
  }
  if (!crossesAntimeridian) return ring;

  const posCount = ring.filter(([lng]) => lng >= 0).length;
  const mostlyEast = posCount >= ring.length / 2;

  return ring.map(([lng, lat]) => {
    if (mostlyEast && lng < 0) return [180, lat];
    if (!mostlyEast && lng > 0) return [-180, lat];
    return [lng, lat];
  });
}

function fixAntimeridian(geoJson: any) {
  return {
    ...geoJson,
    features: geoJson.features
      .filter((f: any) => f.properties?.name !== "Antarctica")
      .map((f: any) => {
        if (!f.geometry) return f;

        if (f.geometry.type === "Polygon") {
          return {
            ...f,
            geometry: {
              ...f.geometry,
              coordinates: f.geometry.coordinates.map(cleanAntimeridianRing),
            },
          };
        }

        if (f.geometry.type === "MultiPolygon") {
          return {
            ...f,
            geometry: {
              ...f.geometry,
              coordinates: f.geometry.coordinates.map((poly: number[][][]) =>
                poly.map(cleanAntimeridianRing)
              ),
            },
          };
        }

        return f;
      }),
  };
}

interface Props {
  countries: CountryDemand[];
  selectedCountry: string;
  onSelectCountry: (code: string) => void;
}

export function WorldDemandMap({
  countries,
  selectedCountry,
  onSelectCountry,
}: Props) {
  const chartRef = useRef<HTMLDivElement | null>(null);
  const instanceRef = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    const rawGeoJson = feature(
      worldAtlas as any,
      (worldAtlas as any).objects.countries
    );
    const cleanGeoJson = fixAntimeridian(rawGeoJson);
    echarts.registerMap("world", cleanGeoJson as any);

    if (!chartRef.current) return;
    const chart = echarts.init(chartRef.current);
    instanceRef.current = chart;

    const resizeObserver = new ResizeObserver(() => chart.resize());
    resizeObserver.observe(chartRef.current);

    return () => {
      resizeObserver.disconnect();
      chart.dispose();
    };
  }, []);

  useEffect(() => {
    const chart = instanceRef.current;
    if (!chart) return;

    const lookup = new Map<string, CountryDemand>();
    const mapData = countries
      .filter((c) => ISO_TO_MAP_NAME[c.region_code])
      .map((c) => {
        const mapName = ISO_TO_MAP_NAME[c.region_code];
        lookup.set(mapName, c);
        const isSelected = c.region_code === selectedCountry;
        return {
          name: mapName,
          value: c.demand_score,
          label: { show: false },
          itemStyle: isSelected
            ? {
                borderColor: VC.teal,
                borderWidth: 2,
                shadowColor: "rgba(45, 226, 230, 0.9)",
                shadowBlur: 14,
              }
            : {
                borderColor: "rgba(255, 255, 255, 0.25)",
                borderWidth: 0.6,
                shadowColor: tierColor(c.demand_score),
                shadowBlur: 18,
              },
        };
      });

    chart.setOption({
      backgroundColor: "transparent",
      textStyle: { fontFamily: FONT },
      tooltip: {
        trigger: "item",
        backgroundColor: "rgba(20, 8, 38, 0.95)",
        borderColor: VC.pink,
        borderWidth: 1,
        padding: [10, 14],
        textStyle: { color: "#fff4e6", fontSize: 15, fontFamily: FONT },
        extraCssText:
          "box-shadow: 0 0 18px rgba(255,46,136,0.45); border-radius: 6px;",
        formatter: (params: any) => {
          const item = lookup.get(params.name);
          if (!item) {
            return `<div style="font-weight:700;font-size:16px;letter-spacing:0.04em">${params.name}</div><div style="font-size:14px;color:${VC.muted}">No direct tracker yet</div>`;
          }
          return `
            <div style="min-width:210px">
              <div style="font-weight:700;font-size:16px;margin-bottom:4px;letter-spacing:0.04em;text-transform:uppercase">${params.name} (${item.region_code})</div>
              <div style="font-size:15px;color:${VC.gold};font-weight:700;margin-bottom:6px">Demand Index: ${item.demand_score} / 100</div>
              <div style="display:flex;justify-content:space-between;font-size:15px;color:${VC.sand}"><span>YouTube Trend:</span><b>${item.youtube}</b></div>
              <div style="display:flex;justify-content:space-between;font-size:15px;color:${VC.sand}"><span>Twitch Lang:</span><b>${item.twitch}</b></div>
              <div style="display:flex;justify-content:space-between;font-size:15px;color:${VC.sand}"><span>Wiki Curiosity:</span><b>${item.wiki}</b></div>
              <div style="margin-top:6px;font-size:12px;color:${VC.pink}">Click to select market</div>
            </div>
          `;
        },
      },
      visualMap: {
        type: "piecewise",
        left: 16,
        bottom: 12,
        orient: "vertical",
        itemWidth: 16,
        itemHeight: 16,
        itemGap: 12,
        itemSymbol: "circle",
        selectedMode: false,
        textStyle: { color: VC.sand, fontSize: 15, fontFamily: FONT },
        pieces: [
          { gte: HIGH_MIN, label: "High", color: VC.pink },
          { gte: MEDIUM_MIN, lt: HIGH_MIN, label: "Medium", color: VC.purple },
          { lt: MEDIUM_MIN, label: "Low", color: VC.violet },
        ],
      },
      series: [
        {
          name: "GTA 6 Global Demand",
          type: "map",
          map: "world",
          roam: false,
          selectedMode: false,
          zoom: 1,
          left: 0,
          right: 0,
          top: 0,
          bottom: 0,
          label: { show: false },
          emphasis: {
            label: { show: false },
            itemStyle: {
              areaColor: VC.gold,
              shadowColor: "rgba(255, 209, 102, 0.8)",
              shadowBlur: 14,
            },
          },
          select: {
            label: { show: false },
          },
          itemStyle: {
            areaColor: VC.land,
            borderColor: VC.landBorder,
            borderWidth: 0.6,
          },
          data: mapData,
        },
      ],
    });

    chart.off("click");
    chart.on("click", (params: any) => {
      const iso = MAP_NAME_TO_ISO[params.name];
      if (iso) onSelectCountry(iso);
    });
  }, [countries, selectedCountry, onSelectCountry]);

  return <div ref={chartRef} className="w-full h-[260px] sm:h-[360px] cursor-pointer" />;
}
