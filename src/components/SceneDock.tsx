import { useEffect, useRef, useState } from "react";
import { SlidersHorizontal, ChevronDown } from "lucide-react";
import {
  Aperture,
  Camera,
  CloudFog,
  CloudRain,
  Eye,
  Footprints,
  Gauge,
  Lightbulb,
  Moon,
  RotateCcw,
  Snowflake,
  Sun,
  Sunset,
} from "lucide-react";
import type { Adjust, DayMode } from "../tour/world";
import type { Feel } from "../tour/engine";

export interface DockState {
  mode: DayMode;
  adjust: Adjust;
  feel: Feel;
  highQuality: boolean;
  rain: boolean;
  snow: boolean;
  realism: boolean;
}

interface Props {
  readStats: () =>
    | {
        calls: number;
        triangles: number;
        rayCacheReady: boolean;
        fps: number;
        hidden: number;
        software: boolean;
        cachedView: boolean;
      }
    | undefined;
  rays: boolean;
  onRays: (on: boolean) => void;
  state: DockState;
  locked: boolean;
  coarse: boolean;
  onMode: (m: DayMode) => void;
  onAdjust: (a: Partial<Adjust>) => void;
  onFeel: (f: Partial<Feel>) => void;
  onQuality: (high: boolean) => void;
  onRain: (on: boolean) => void;
  onSnow: (on: boolean) => void;
  onRealism: (on: boolean) => void;
  onReset: () => void;
  onSnapshot: () => void;
  onLook: () => void;
}

const MODES: { id: DayMode; label: string; icon: typeof Sun; tint: string }[] =
  [
    { id: "day", label: "Sunrise", icon: Sun, tint: "#8fc4ee" },
    { id: "afternoon", label: "Golden", icon: Sunset, tint: "#e9b071" },
    { id: "night", label: "Night", icon: Moon, tint: "#9fb4e8" },
  ];

function Slider({
  icon: Icon,
  label,
  value,
  min,
  max,
  step,
  suffix,
  onChange,
}: {
  icon: typeof Sun;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  suffix?: string;
  onChange: (v: number) => void;
}) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <label className="block select-none">
      <span className="flex items-center justify-between gap-2 text-[9px] uppercase tracking-[0.16em] text-[#e8dcc6]/70">
        <span className="flex min-w-0 items-center gap-1.5">
          <Icon
            size={11}
            strokeWidth={1.8}
            className="shrink-0 text-[#d8bd93]"
          />
          <span className="truncate">{label}</span>
        </span>
        <span className="shrink-0 font-medium tabular-nums text-[#f3e9d8]">
          {value.toFixed(step < 0.1 ? 2 : step < 1 ? 1 : 0)}
          {suffix ?? ""}
        </span>
      </span>
      <input
        type="range"
        className="lux-range mt-1.5 w-full"
        style={{ ["--pct" as string]: `${pct}%` }}
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        onChange={(e) => onChange(parseFloat(e.target.value))}
      />
    </label>
  );
}

export default function SceneDock({
  state,
  locked,
  coarse,
  onMode,
  onAdjust,
  onFeel,
  onQuality,
  onRain,
  onSnow,
  onRealism,
  onReset,
  onSnapshot,
  onLook,
  rays,
  onRays,
  readStats,
}: Props) {
  const [expanded, setExpanded] = useState(true);
  const [diagnostics, setDiagnostics] = useState(false);
  const [stats, setStats] = useState<ReturnType<Props["readStats"]>>();
  const read = useRef(readStats);
  read.current = readStats;
  useEffect(() => {
    if (!expanded || !diagnostics) return;
    setStats(read.current());
    const id = setInterval(() => setStats(read.current()), 1000);
    return () => clearInterval(id);
  }, [expanded, diagnostics]);
  const { mode, adjust, feel, highQuality, rain, snow, realism } = state;
  return (
    <aside
      aria-label="Scene controls"
      className="pointer-events-auto absolute right-3 top-[76px] z-30 w-[168px] overflow-hidden rounded-2xl border border-[#d8bd93]/25 bg-[#14110e]/72 shadow-[0_18px_50px_rgba(0,0,0,0.45)] backdrop-blur-xl md:right-6 md:top-24 md:w-[248px]"
    >
      <button
        onClick={() => setExpanded(!expanded)}
        aria-expanded={expanded}
        className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-[10px] uppercase tracking-[.14em]"
      >
        <SlidersHorizontal size={14} />
        Scene controls
        <ChevronDown size={14} className={`transition-transform ${expanded ? "rotate-180" : ""}`} />
      </button>

      {expanded && (
        <div className="dock-scroll max-h-[calc(100dvh-286px)] space-y-3 overflow-y-auto px-3 pb-4 pt-3 md:max-h-[calc(100dvh-210px)]">
          {!coarse && (
            <button
              onClick={onLook}
              className={`w-full rounded-lg border px-2 py-2 text-[9px] font-semibold uppercase tracking-[0.14em] transition ${
                locked
                  ? "border-[#8fbf7a]/40 bg-[#8fbf7a]/12 text-[#bfe0ac]"
                  : "border-[#d8bd93]/40 bg-[#d8bd93]/12 text-[#f0e2c6] hover:bg-[#d8bd93]/22"
              }`}
            >
              {locked
                ? "Mouse look on · Esc to free"
                : "Click to look · WASD · Q/E"}
            </button>
          )}

          <div>
            <span className="mb-1.5 block text-[9px] uppercase tracking-[0.16em] text-[#e8dcc6]/70">
              Time of day
            </span>
            <div className="grid grid-cols-3 gap-1">
              {MODES.map((m) => {
                const Icon = m.icon;
                const on = mode === m.id;
                return (
                  <button
                    key={m.id}
                    onClick={() => onMode(m.id)}
                    aria-pressed={on}
                    title={`${m.label} lighting`}
                    className={`flex flex-col items-center gap-1 rounded-lg border px-1 py-2 transition ${
                      on
                        ? "border-transparent bg-[#e5d1ae] text-[#1c1611]"
                        : "border-white/12 bg-white/4 text-[#eadfcc]/75 hover:bg-white/10"
                    }`}
                    style={
                      on
                        ? undefined
                        : { boxShadow: `inset 0 -2px 0 ${m.tint}55` }
                    }
                  >
                    <Icon size={14} strokeWidth={1.9} />
                    <span className="text-[8px] font-semibold uppercase tracking-[0.08em]">
                      {m.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="h-px bg-white/10" />

          <div className="grid grid-cols-2 gap-1.5">
            <button
              onClick={() => onRain(!rain)}
              aria-pressed={rain}
              className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-[9px] font-semibold uppercase tracking-[0.12em] transition ${rain ? "border-[#8fbfdd]/55 bg-[#8fbfdd]/20 text-[#cfebff]" : "border-white/12 bg-white/4 text-[#e8dcc6]/75 hover:bg-white/10"}`}
            >
              <CloudRain size={14} /> Rain {rain ? "on" : "off"}
            </button>
            <button
              onClick={() => onSnow(!snow)}
              aria-pressed={snow}
              className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-[9px] font-semibold uppercase tracking-[0.12em] transition ${snow ? "border-[#cfe8ff]/60 bg-white/18 text-white" : "border-white/12 bg-white/4 text-[#e8dcc6]/75 hover:bg-white/10"}`}
            >
              <Snowflake size={14} /> Snow {snow ? "on" : "off"}
            </button>
            <button
              onClick={() => onRealism(!realism)}
              aria-pressed={realism}
              title="Toggle house-wide planar mirrors, flow water, GPU particles, contact AO, edge wear, splatting & subsurface scattering"
              className={`col-span-2 flex items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-[9px] font-semibold uppercase tracking-[0.12em] transition ${realism ? "border-[#e9c78f]/55 bg-[#e9c78f]/18 text-[#f8e4c0]" : "border-white/12 bg-white/4 text-[#e8dcc6]/70 hover:bg-white/10"}`}
            >
              <Aperture size={14} /> Realism FX {realism ? "on" : "off"}
            </button>
          </div>

          <div className="h-px bg-white/10" />

          <Slider
            icon={Sun}
            label="Sun / moon"
            value={adjust.sun}
            min={0}
            max={2}
            step={0.05}
            onChange={(v) => onAdjust({ sun: v })}
          />
          <Slider
            icon={Lightbulb}
            label="Lamps"
            value={adjust.lamps}
            min={0}
            max={2}
            step={0.05}
            onChange={(v) => onAdjust({ lamps: v })}
          />
          <Slider
            icon={Aperture}
            label="Exposure"
            value={adjust.exposure}
            min={0.6}
            max={1.6}
            step={0.02}
            onChange={(v) => onAdjust({ exposure: v })}
          />
          <Slider
            icon={CloudFog}
            label="Haze"
            value={adjust.haze}
            min={0.2}
            max={2.2}
            step={0.05}
            onChange={(v) => onAdjust({ haze: v })}
          />

          <div className="h-px bg-white/10" />

          <Slider
            icon={Eye}
            label="Field of view"
            value={feel.fov}
            min={55}
            max={90}
            step={1}
            suffix="°"
            onChange={(v) => onFeel({ fov: v })}
          />
          <Slider
            icon={Gauge}
            label="Walk speed"
            value={feel.speed}
            min={2}
            max={8}
            step={0.1}
            onChange={(v) => onFeel({ speed: v })}
          />
          <Slider
            icon={Footprints}
            label="Look speed"
            value={feel.look}
            min={0.4}
            max={2.2}
            step={0.05}
            onChange={(v) => onFeel({ look: v })}
          />

          <div className="grid grid-cols-2 gap-1.5">
            <button
              onClick={() => onFeel({ bob: !feel.bob })}
              aria-pressed={feel.bob}
              className={`rounded-lg border px-2 py-2 text-[8.5px] font-semibold uppercase tracking-[0.1em] transition ${
                feel.bob
                  ? "border-[#d8bd93]/45 bg-[#d8bd93]/16 text-[#f2e5c9]"
                  : "border-white/12 bg-white/4 text-[#e8dcc6]/60 hover:bg-white/10"
              }`}
            >
              Head bob {feel.bob ? "on" : "off"}
            </button>
            <button
              onClick={() => onQuality(!highQuality)}
              aria-pressed={highQuality}
              className={`rounded-lg border px-2 py-2 text-[8.5px] font-semibold uppercase tracking-[0.1em] transition ${
                highQuality
                  ? "border-[#d8bd93]/45 bg-[#d8bd93]/16 text-[#f2e5c9]"
                  : "border-white/12 bg-white/4 text-[#e8dcc6]/60 hover:bg-white/10"
              }`}
            >
              {highQuality ? "High fidelity" : "Adaptive quality"}
            </button>
          </div>

          <button
            aria-pressed={rays}
            onClick={() => onRays(!rays)}
            className="w-full rounded-lg border border-white/20 py-2 text-[10px]"
          >
            Ray-traced lighting {rays ? "on" : "off"}
          </button>
          <details
            onToggle={(e) => setDiagnostics(e.currentTarget.open)}
            className="border-t border-white/15 pt-2 text-[10px] text-[#e6eada]"
          >
            <summary className="cursor-pointer">Render diagnostics</summary>
            {stats && (
              <dl className="mt-2 grid grid-cols-2 gap-y-1 font-mono">
                <dt>Renderer</dt>
                <dd>{stats.software ? "Software" : "WebGL GPU"}</dd>
                <dt>Draw calls</dt>
                <dd>{stats.calls}</dd>
                <dt>Triangles</dt>
                <dd>{stats.triangles.toLocaleString()}</dd>
                <dt>Hidden bounds</dt>
                <dd>{stats.hidden}</dd>
                <dt>Light cache</dt>
                <dd>
                  {!rays ? "Off" : stats.rayCacheReady ? "Baked" : "Preparing"}
                </dd>
                <dt>Static view</dt>
                <dd>{stats.cachedView ? "Cached" : "Live"}</dd>
              </dl>
            )}
            {stats?.software && (
              <p className="mt-2 leading-relaxed opacity-75">
                Software graphics detected. Browser graphics acceleration is
                recommended for walking.
              </p>
            )}
          </details>
          <div className="grid grid-cols-2 gap-1.5 pt-0.5">
            <button
              onClick={onReset}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-white/12 bg-white/4 px-2 py-2 text-[8.5px] font-semibold uppercase tracking-[0.1em] text-[#e8dcc6]/80 transition hover:bg-white/10"
            >
              <RotateCcw size={11} strokeWidth={2} /> Reset
            </button>
            <button
              onClick={onSnapshot}
              className="flex items-center justify-center gap-1.5 rounded-lg bg-[#e5d1ae] px-2 py-2 text-[8.5px] font-semibold uppercase tracking-[0.1em] text-[#1c1611] transition hover:bg-[#f2e2c4]"
            >
              <Camera size={11} strokeWidth={2} /> Photo
            </button>
          </div>
        </div>
      )}
    </aside>
  );
}
