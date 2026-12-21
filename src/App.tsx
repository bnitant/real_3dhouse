import { lazy, Suspense, useState } from "react";
import WorldExplorer, {
  destinations,
  type Destination,
  type WalkSettings,
} from "./components/WorldExplorer";

const Experience = lazy(() => import("./components/Experience"));
const Plans = lazy(() => import("./components/PlansView"));
const defaultSettings: WalkSettings = {
  // High fidelity by default; quality only ever changes when the user
  // picks it in Scene settings (never automatically mid-walkthrough).
  quality: "high",
  rays: true,
  mode: "afternoon",
  muted: false,
};

export default function App() {
  const [view, setView] = useState<"explore" | "walk" | "plans">(() =>
    ["#sky-lounge", "#waterfall", "#beach"].includes(location.hash) ? "walk" : "explore",
  );
  const [destination, setDestination] = useState<Destination>(() =>
    location.hash === "#sky-lounge"
      ? "skylounge"
      : location.hash === "#waterfall"
        ? "waterfall"
        : location.hash === "#beach"
          ? "beach"
          : "arrival",
  );
  const [settings, setSettings] = useState<WalkSettings>(defaultSettings);
  function enter(id: Destination, options: WalkSettings) {
    setDestination(id);
    setSettings(options);
    setView("walk");
    window.scrollTo(0, 0);
  }
  if (view === "explore")
    return (
      <WorldExplorer
        initialScene={destinations.findIndex((s) => s.id === destination)}
        onEnter={enter}
        onPlans={() => setView("plans")}
      />
    );
  const scene = destinations.find((s) => s.id === destination)!;
  return (
    <Suspense
      fallback={
        <div
          className="scene-opening"
          style={{
            backgroundImage: `linear-gradient(#111b1866,#111b18cc),url(./images/${scene.image}.webp)`,
          }}
        >
          <span className="opening-mark">Diku</span>
          <p>
            Preparing your {view === "walk" ? "walkthrough" : "floor plans"}...
          </p>
        </div>
      }
    >
      {view === "plans" ? (
        <Plans
          onBack={() => setView("explore")}
          onEnter3D={() => enter("arrival", settings)}
        />
      ) : (
        <Experience
          startAt={destination}
          initialSettings={settings}
          onExit={() => setView("explore")}
          onOpenPlans={() => setView("plans")}
        />
      )}
    </Suspense>
  );
}
