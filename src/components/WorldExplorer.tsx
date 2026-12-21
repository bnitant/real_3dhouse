import { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUpRight,
  ArrowRight,
  AudioLines,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Compass,
  Expand,
  Footprints,
  Keyboard,
  Layers3,
  Minimize,
  Moon,
  Mountain,
  Play,
  SlidersHorizontal,
  Sun,
  Sunset,
  VolumeX,
  Waves,
  X,
} from "lucide-react";
import type { DayMode } from "../tour/world";
import type { Ambience } from "../tour/audio";
import "./explorer.css";

export type Destination = "arrival" | "waterfall" | "skylounge" | "beach" | "telescope";
export type WalkSettings = {
  quality: "adaptive" | "high";
  rays: boolean;
  mode: DayMode;
  muted: boolean;
};
export const destinations = [
  {
    id: "arrival",
    image: "residence",
    title: "The Courtyard",
    second: "House.",
    name: "The residence",
    category: "Architecture",
    text: "An open house, a forested ridgeline, and the sound of falling water. A world to explore at your own pace.",
    mode: "afternoon",
  },
  {
    id: "waterfall",
    image: "falls",
    title: "Alpine",
    second: "Falls.",
    name: "Alpine waterfall",
    category: "Landscape",
    text: "Follow the stream into a living mountain forest, where silver water falls from the high granite ledges.",
    mode: "day",
  },
  {
    id: "skylounge",
    image: "lounge",
    title: "The Terrace",
    second: "Lounge.",
    name: "Terrace lounge",
    category: "Outdoor living",
    text: "Take a seat above the courtyard. Settle into the evening with warm light, an open sky, and your own soundtrack.",
    mode: "afternoon",
  },
  {
    id: "beach",
    image: "beach",
    title: "Crystal",
    second: "Beach.",
    name: "Crystal beach",
    category: "Sand & surf",
    text: "A mountain-side bay with rolling ocean swells, granite cliffs and grainy sand. Wade out, keep swimming over the coral reef, and at night every stroke sets the surf glowing bioluminescent blue.",
    mode: "day",
  },
  {
    id: "telescope",
    image: "observatory",
    title: "The Night",
    second: "Observatory.",
    name: "Night observatory",
    category: "Astronomy",
    text: "Watch a silent orbital pass, then step up to the telescope for a closer look at the space station and the night sky.",
    mode: "night",
  },
] as const;

export function DikuSymbol() {
  return (
    <svg
      width="36"
      height="38"
      viewBox="0 0 36 38"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M18 2 33 10.6v16.8L18 36 3 27.4V10.6L18 2Z"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <path
        d="m3.5 11 14.5 8.3L32.5 11M18 19.3v16M8.8 24V14.2l9.2-5.4 9.2 5.4V24L18 29.4 8.8 24Z"
        stroke="currentColor"
        strokeWidth="1.4"
      />
      <path d="m9.1 14.5 9 5.1 9-5.1" stroke="currentColor" />
    </svg>
  );
}

function readPreference(key: string, fallback: string) {
  try {
    return localStorage.getItem("diku." + key) || fallback;
  } catch {
    return fallback;
  }
}

export default function WorldExplorer({
  onEnter,
  onPlans,
  initialScene = 0,
}: {
  onEnter: (id: Destination, settings: WalkSettings) => void;
  onPlans: () => void;
  initialScene?: number;
}) {
  const [index, setIndex] = useState(initialScene);
  const scene = destinations[index];
  const [panel, setPanel] = useState<"guide" | "settings" | null>(null);
  const [quality, setQuality] = useState<"adaptive" | "high">(() => {
    // Default is High fidelity. A stored value is only ever a choice the
    // user made themselves in this panel — nothing switches it for them.
    return readPreference("quality", "high") === "adaptive"
      ? "adaptive"
      : "high";
  });
  const [rays, setRays] = useState(
    () => readPreference("rays", "on") !== "off",
  );
  const [mode, setMode] = useState<DayMode>(scene.mode);
  const [muted, setMuted] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [notice, setNotice] = useState("");
  const audio = useRef<Ambience | null>(null);
  const alive = useRef(true);
  const dialog = useRef<HTMLDialogElement>(null);
  const guideOpener = useRef<HTMLButtonElement>(null);

  function select(next: number) {
    const i = (next + destinations.length) % destinations.length;
    setIndex(i);
    setMode(destinations[i].mode);
    audio.current?.setMode(destinations[i].mode);
    audio.current?.setWaterfallProximity(i === 1 ? 0.95 : 0.16);
    audio.current?.setBeachProximity(destinations[i].id === "beach" ? 1 : 0);
  }
  useEffect(() => {
    alive.current = true;
    const onFull = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFull);
    return () => {
      alive.current = false;
      audio.current?.dispose();
      document.removeEventListener("fullscreenchange", onFull);
    };
  }, []);
  useEffect(() => {
    if (panel) dialog.current?.showModal();
    else dialog.current?.close();
  }, [panel]);
  useEffect(() => {
    try {
      localStorage.setItem("diku.quality", quality);
      localStorage.setItem("diku.rays", rays ? "on" : "off");
    } catch {
      /* Storage is optional. */
    }
  }, [quality, rays]);
  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(""), 3500);
    return () => clearTimeout(id);
  }, [notice]);
  async function toggleSound() {
    if (!audio.current) {
      const { Ambience: Engine } = await import("../tour/audio");
      if (!alive.current) return;
      audio.current ??= new Engine();
    }
    audio.current.start();
    audio.current.setMode(mode);
    audio.current.setMuted(!muted);
    audio.current.setWaterfallProximity(index === 1 ? 0.95 : 0.16);
    audio.current.setBeachProximity(destinations[index].id === "beach" ? 1 : 0);
    setMuted(!muted);
  }
  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      setNotice("Full-screen view is not available in this browser.");
    }
  }
  function enter() {
    onEnter(scene.id, { mode, quality, muted, rays });
  }

  return (
    <main className="world-explorer">
      <header className="world-header">
        <button
          className="world-brand"
          onClick={() => {
            select(0);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          aria-label="Diku explorer home"
        >
          <DikuSymbol />
          <span className="world-wordmark">Diku</span>
          <span className="brand-divider" />
          <span className="micro brand-label">World explorer</span>
        </button>
        <nav aria-label="Main navigation" className="world-nav">
          <button
            className="current"
            onClick={() =>
              document
                .querySelector("#scene-library")
                ?.scrollIntoView({ behavior: "smooth", block: "nearest" })
            }
          >
            <Compass size={15} />
            Explore
          </button>
          <button onClick={onPlans}>Floor plans</button>
          <button ref={guideOpener} onClick={() => setPanel("guide")}>
            Field guide
          </button>
        </nav>
        <div className="world-utilities">
          <button
            className="sound-control"
            aria-label={
              muted ? "Enable environment audio" : "Mute environment audio"
            }
            aria-pressed={!muted}
            onClick={toggleSound}
          >
            {muted ? <VolumeX size={16} /> : <AudioLines size={16} />}
            <span>Sound {muted ? "off" : "on"}</span>
          </button>
          <span className="utility-divider" />
          <button
            className="icon-control"
            aria-label={fullscreen ? "Exit full screen" : "Enter full screen"}
            onClick={toggleFullscreen}
          >
            {fullscreen ? <Minimize size={18} /> : <Expand size={18} />}
          </button>
        </div>
      </header>

      <section className="world-hero" aria-label="Selected scene preview">
        <img
          key={`image-${scene.image}`}
          className="world-hero-image"
          src={"./images/" + scene.image + ".webp"}
          alt={`${scene.name}, architectural environment study`}
          fetchPriority="high"
        />
        <div className="hero-shading" />
        <div className="hero-copy" key={`copy-${scene.id}`}>
          <div className="scene-eyebrow micro">
            <span className="eyebrow-rule" />
            Interactive 3D environment
          </div>
          <h1>
            {scene.title}
            <br />
            <em>{scene.second}</em>
          </h1>
          <p>{scene.text}</p>
          <div className="hero-actions">
            <button className="primary-walk" onClick={enter}>
              <Play size={15} fill="currentColor" />
              Enter walkthrough
              <ArrowUpRight size={17} />
            </button>
            <button
              className="scene-settings-button"
              onClick={() => setPanel("settings")}
            >
              <SlidersHorizontal size={15} />
              Scene settings
            </button>
          </div>
        </div>
        <div className="hero-pagination">
          <span className="micro">
            <b>0{index + 1}</b>
            <i>/</i>{String(destinations.length).padStart(2, "0")}
          </span>
          <button
            aria-label="Previous scene preview"
            onClick={() => select(index - 1)}
          >
            <ChevronLeft size={18} />
          </button>
          <button
            aria-label="Next scene preview"
            onClick={() => select(index + 1)}
          >
            <ChevronRight size={18} />
          </button>
        </div>
      </section>

      <section
        className="scene-library"
        id="scene-library"
        aria-labelledby="directory-heading"
      >
        <div className="library-heading">
          <div className="library-title">
            <span className="library-icon">
              <Layers3 size={20} strokeWidth={1.5} />
            </span>
            <h2 id="directory-heading">Scene collection</h2>
          </div>
          <span className="library-note micro">
            Select a starting point
            <ArrowDown size={12} />
          </span>
        </div>
        <div className="scene-tiles">
          {destinations.map((d, i) => (
            <button
              key={d.id}
              aria-pressed={index === i}
              aria-label={`Preview ${d.name}`}
              className={"scene-tile " + (index === i ? "selected" : "")}
              onClick={() => select(i)}
            >
              <img src={"./images/" + d.image + "-small.webp"} alt="" />
              <span className="tile-shade" />
              <span className="tile-index micro">0{i + 1}</span>
              {index === i && (
                <span className="tile-check" aria-label="Selected">
                  <Check size={11} strokeWidth={2.5} />
                </span>
              )}
              <span className="tile-text">
                <span className="micro">{d.category}</span>
                <span className="tile-name">{d.name}</span>
              </span>
              <ArrowUpRight className="tile-arrow" size={17} />
            </button>
          ))}
        </div>
      </section>
      <footer className="world-footer">
        <span>
          <span className="online-dot" />
          Explorer ready
        </span>
        <span className="footer-control-hint">
          <Keyboard size={14} />
          Keyboard &amp; mouse<span className="footer-sep">/</span>Touch
          supported
        </span>
        <button onClick={() => setPanel("settings")}>
          <SlidersHorizontal size={12} />
          {quality === "adaptive" ? "Adaptive rendering" : "High fidelity"}
        </button>
      </footer>
      {notice && (
        <div role="status" className="world-notice">
          {notice}
        </div>
      )}

      <dialog
        ref={dialog}
        aria-label={panel === "settings" ? "Scene settings" : "Field guide"}
        className="explorer-dialog"
        onCancel={() => setPanel(null)}
        onClose={() => setPanel(null)}
        onClick={(e) => {
          if (e.target === dialog.current) setPanel(null);
        }}
      >
        <div className="dialog-interior">
          <div className="dialog-top">
            <span className="micro">
              <DikuSymbol />
              Diku / Explorer
            </span>
            <button aria-label="Close panel" onClick={() => setPanel(null)}>
              <X size={19} />
            </button>
          </div>
          {panel === "settings" ? (
            <>
              <div className="dialog-heading">
                <SlidersHorizontal size={22} />
                <h2>Scene settings</h2>
                <p>Set up your next walkthrough.</p>
              </div>
              <div className="setting-row">
                <h3>Render quality</h3>
                <p>High fidelity is the default and stays exactly as set — it never switches on its own. Choose Adaptive only if you prefer the renderer to trade detail for frame time.</p>
                <div className="segmented">
                  {(["adaptive", "high"] as const).map((q) => (
                    <button
                      key={q}
                      aria-pressed={q === quality}
                      onClick={() => setQuality(q)}
                    >
                      {q === "adaptive" ? "Adaptive" : "High fidelity"}
                    </button>
                  ))}
                </div>
              </div>
              <div className="setting-row">
                <div className="switch-row">
                  <h3>Ray-traced lighting</h3>
                  <button
                    className="world-switch"
                    role="switch"
                    aria-label="Ray-traced lighting"
                    aria-checked={rays}
                    onClick={() => setRays(!rays)}
                  >
                    <i />
                  </button>
                </div>
                <p>
                  Cached visibility and bounced light, without tracing every
                  frame.
                </p>
              </div>
              <div className="setting-row">
                <h3>Time of day</h3>
                <div className="segmented time-options">
                  {(
                    [
                      { v: "day", label: "Sunrise", Icon: Sun },
                      { v: "afternoon", label: "Golden hour", Icon: Sunset },
                      { v: "night", label: "Night", Icon: Moon },
                    ] as const
                  ).map(({ v, label, Icon }) => (
                    <button
                      key={v}
                      aria-pressed={mode === v}
                      onClick={() => {
                        setMode(v);
                        audio.current?.setMode(v);
                      }}
                    >
                      <Icon size={14} />
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <button className="dialog-accept" onClick={() => setPanel(null)}>
                Apply settings
                <Check size={16} />
              </button>
            </>
          ) : (
            <>
              <div className="dialog-heading">
                <BookOpen size={24} />
                <h2>Field guide</h2>
                <p>Find your way around the courtyard and beyond.</p>
              </div>
              <div className="guide-row">
                <Footprints />
                <div>
                  <h3>Walk &amp; look</h3>
                  <p>
                    Use WASD or the arrow keys to move. Click the scene to look
                    around, or drag on touch.
                  </p>
                </div>
              </div>
              <div className="guide-row">
                <Mountain />
                <div>
                  <h3>Explore the mountain</h3>
                  <p>
                    Choose Alpine waterfall in the collection or Park waterfall
                    in Places. Follow the stream to the forest.
                  </p>
                </div>
              </div>
              <div className="guide-row">
                <Waves />
                <div>
                  <h3>Build &amp; relax at the beach</h3>
                  <p>
                    Choose Crystal beach. Press C or click dry sand to build a
                    castle. Press F near the woven mat to sit and watch the surf.
                  </p>
                </div>
              </div>
              <div className="guide-row">
                <Moon />
                <div>
                  <h3>Watch an orbital pass</h3>
                  <p>
                    Enter Night observatory. Press G at the telescope and select
                    the ISS to track its simulated pass.
                  </p>
                </div>
              </div>
              <div className="guide-keys">
                <span>
                  <kbd>Shift</kbd> Run
                </span>
                <span>
                  <kbd>F</kbd> Sit
                </span>
                <span>
                  <kbd>Esc</kbd> Menu
                </span>
              </div>
              <p className="guide-preview-note">
                The collection shows architectural studies. Enter a walkthrough
                to explore the live 3D scene.
              </p>
              <button className="dialog-accept" onClick={() => setPanel(null)}>
                Back to explorer
                <ArrowRight size={16} />
              </button>
            </>
          )}
        </div>
      </dialog>
    </main>
  );
}
