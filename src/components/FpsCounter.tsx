import { useEffect, useState, useRef } from "react";

export default function FpsCounter({ read }: { read: () => number }) {
  const [fps, setFps] = useState(0);
  const source = useRef(read);
  source.current = read;
  useEffect(() => {
    const id = window.setInterval(() => setFps(source.current()), 1000);
    return () => window.clearInterval(id);
  }, []);
  return (
    <div
      aria-label="Rendered frames per second"
      className="pointer-events-none absolute top-3 left-3 z-40 rounded border border-white/20 bg-[#172219]/80 px-2 py-1 font-mono text-[10px] text-[#d5e5ca]"
    >
      {fps || "..."} FPS
    </div>
  );
}
