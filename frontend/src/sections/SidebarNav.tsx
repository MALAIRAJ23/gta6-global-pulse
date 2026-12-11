import { useState } from "react";
import {
  BarChart3,
  BrainCircuit,
  Database,
  FileText,
  LayoutDashboard,
  Menu,
  Radio,
  Sparkles,
  X,
} from "lucide-react";
import type { NavTab } from "../lib/api";

const NAV_ITEMS: { icon: typeof LayoutDashboard; label: NavTab }[] = [
  { icon: LayoutDashboard, label: "Dashboard" },
  { icon: BarChart3, label: "Analytics" },
  { icon: FileText, label: "Reports" },
  { icon: Database, label: "Datasets" },
  { icon: BrainCircuit, label: "AI Insights" },
];

interface SidebarNavProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  sseLive: boolean;
}

function BrandBlock({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <div
        className={`${
          compact ? "w-8 h-8 rounded-lg" : "w-10 h-10 rounded-xl"
        } bg-gradient-to-br from-[#ff007f] to-[#a855f7] flex items-center justify-center shadow-[0_0_15px_rgba(255,0,127,0.5)] shrink-0`}
      >
        <Sparkles className={compact ? "w-4 h-4 text-white" : "w-5 h-5 text-white"} />
      </div>
      <div>
        <h1
          className={`${
            compact ? "text-base" : "text-lg"
          } font-black tracking-tight text-white leading-tight`}
        >
          GTA{" "}
          <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#ff007f] via-[#ff8a3d] to-[#00f0ff] italic pr-0.5">
            VI
          </span>{" "}
          Pulse
        </h1>
        <p className="text-[9px] text-[#00f0ff] uppercase tracking-widest font-semibold">
          Analyze • Forecast
        </p>
      </div>
    </div>
  );
}

function SsePill({ sseLive }: { sseLive: boolean }) {
  return (
    <div className="bg-black/30 border border-white/10 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-3 text-[11px] font-mono">
      <span className="text-slate-300 flex items-center gap-2">
        <Radio
          className={`w-3.5 h-3.5 ${
            sseLive ? "text-[#00f0ff] animate-pulse" : "text-amber-400"
          }`}
        />
        SSE Pipeline
      </span>
      <span
        className={
          sseLive ? "text-emerald-400 font-bold" : "text-amber-400 font-bold"
        }
      >
        {sseLive ? "LIVE" : "RETRY"}
      </span>
    </div>
  );
}

export function SidebarNav({ activeTab, onSelectTab, sseLive }: SidebarNavProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleSelect = (tab: NavTab) => {
    onSelectTab(tab);
    setMobileOpen(false);
  };

  return (
    <>
      {/* MOBILE TOP BAR (< md) */}
      <header className="md:hidden sticky top-0 z-30 bg-[#0c0517]/90 backdrop-blur-xl border-b border-white/10 px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <BrandBlock compact />
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-mono px-2.5 py-1 rounded-lg bg-black/40 border border-white/10">
              <Radio
                className={`w-3 h-3 ${
                  sseLive ? "text-[#00f0ff] animate-pulse" : "text-amber-400"
                }`}
              />
              <span className={sseLive ? "text-emerald-400 font-bold" : "text-amber-400 font-bold"}>
                {sseLive ? "LIVE" : "RETRY"}
              </span>
            </span>
            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={mobileOpen}
              className="p-2 rounded-lg bg-black/40 border border-white/10 text-slate-200 hover:text-white hover:border-[#ff007f]/50 transition cursor-pointer"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <nav className="mt-3 pt-3 border-t border-white/10 grid grid-cols-1 gap-1.5">
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.label;
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => handleSelect(item.label)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all cursor-pointer ${
                    isActive
                      ? "bg-[#ff007f]/20 text-white border-l-2 border-[#ff007f]"
                      : "text-slate-300 hover:text-white hover:bg-white/5"
                  }`}
                >
                  <item.icon
                    className={`w-4 h-4 ${isActive ? "text-[#ff007f]" : "text-slate-400"}`}
                  />
                  {item.label}
                </button>
              );
            })}
          </nav>
        )}
      </header>

      {/* DESKTOP SIDEBAR (>= md) */}
      <aside className="w-64 flex-shrink-0 bg-black/20 backdrop-blur-xl border-r border-white/10 hidden md:flex flex-col justify-between z-10 relative shadow-[4px_0_24px_rgba(0,0,0,0.3)]">
        <div>
          <div className="h-24 flex items-center px-6 border-b border-white/10">
            <BrandBlock />
          </div>

          <nav className="p-4 space-y-2">
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.label;
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => handleSelect(item.label)}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-all cursor-pointer ${
                    isActive
                      ? "bg-[#ff007f]/20 text-white border-l-2 border-[#ff007f] shadow-[inset_4px_0_8px_rgba(255,0,127,0.2)]"
                      : "text-slate-300 hover:text-white hover:bg-white/5"
                  }`}
                >
                  <item.icon
                    className={`w-5 h-5 ${isActive ? "text-[#ff007f]" : "text-slate-400"}`}
                  />
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 mb-4">
          <SsePill sseLive={sseLive} />
        </div>
      </aside>
    </>
  );
}
