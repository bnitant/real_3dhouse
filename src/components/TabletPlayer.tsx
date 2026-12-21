import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { ChevronLeft, ChevronRight, ExternalLink, Music, Repeat, Repeat1, Shuffle, X } from "lucide-react";
import { SONGS } from "../data/songs";
import { ListeningQueue } from "../data/listeningQueue";
import { youtubeApi, type VideoPlayer } from "../data/youtube";

interface Props {
  open: boolean;
  index: number;
  onIndex: (i: number) => void;
  onOpen: () => void;
  onClose: () => void;
  onStop: () => void;
  background: RefObject<HTMLDivElement | null>;
}

export default function TabletPlayer({ open, index, onIndex, onOpen, onClose, onStop, background }: Props) {
  const song = SONGS[index];
  const [queue] = useState(() => new ListeningQueue(SONGS.length, index));
  const [shuffle, setShuffle] = useState(queue.shuffled);
  const [repeat, setRepeat] = useState<"all" | "one">("all");
  const [message, setMessage] = useState("");
  const [retry, setRetry] = useState(0);
  const [failed, setFailed] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const player = useRef<VideoPlayer | null>(null);
  const frame = useRef<HTMLIFrameElement | null>(null);
  const repeatMode = useRef(repeat);
  const ended = useRef(false);
  const nativeOnly = useRef(false);

  const urlFor = (i: number) => {
    const url = new URL(`https://www.youtube-nocookie.com/embed/${SONGS[i].id}`);
    url.search = new URLSearchParams({ autoplay: "1", playsinline: "1", enablejsapi: "1", rel: "0", origin: window.location.origin }).toString();
    return url.href;
  };

  const loadSong = useCallback((i: number) => {
    setFailed(false);
    setMessage("");
    onIndex(i);
    if (player.current) player.current.loadVideoById(SONGS[i].id);
    else if (nativeOnly.current && frame.current) frame.current.src = urlFor(i);
    ended.current = false;
  }, [onIndex]);

  // Visibility is deliberately not a dependency: closing the shell cannot replace the iframe.
  useEffect(() => {
    if (!host.current) return;
    let alive = true;
    let instance: VideoPlayer | undefined;
    let buffering: number | undefined;
    const initial = queue.current;
    nativeOnly.current = false;
    const el = document.createElement("iframe");
    el.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
    el.allowFullscreen = true;
    el.referrerPolicy = "strict-origin-when-cross-origin";
    el.title = "YouTube music player";
    el.src = urlFor(initial);
    host.current.replaceChildren(el);
    frame.current = el;
    const unavailable = (text: string) => {
      if (!alive) return;
      setFailed(true);
      setMessage(text);
    };
    const timeout = window.setTimeout(() => unavailable("YouTube hasn't connected. Retry or open this song on YouTube."), 22000);
    youtubeApi().then((api) => {
      if (!alive) return;
      instance = new api.Player(el, { events: {
        onReady: ({ target }) => {
          if (!alive) return;
          window.clearTimeout(timeout);
          player.current = target;
          if (queue.current !== initial) target.loadVideoById(SONGS[queue.current].id);
          setFailed(false);
          setMessage("");
        },
        onStateChange: ({ data }) => {
          if (!alive) return;
          window.clearTimeout(buffering);
          if (data === 3) buffering = window.setTimeout(() => {
            if (alive) setMessage("YouTube is buffering. You can wait, or choose the next song.");
          }, 8500);
          if (data === 1) { ended.current = false; setFailed(false); setMessage(""); }
          if (data === 0 && player.current && !ended.current) {
            ended.current = true;
            const next = repeatMode.current === "one" ? queue.current : queue.step(1);
            onIndex(next);
            player.current?.loadVideoById(SONGS[next].id);
          }
        },
        onAutoplayBlocked: () => { if (alive) setMessage("Press Play in the video to start listening."); },
        onError: ({ data }) => {
          window.clearTimeout(timeout);
          unavailable(data === 101 || data === 150 ? "This video's owner doesn't allow embedded playback. Choose another song or open it on YouTube." : "YouTube couldn't play this song here. Try another song or open it on YouTube.");
        },
      } });
    }).catch(() => {
      if (!alive) return;
      nativeOnly.current = true;
      if (initial !== queue.current) el.src = urlFor(queue.current);
      window.clearTimeout(timeout);
      unavailable("Playlist controls couldn't connect to YouTube. Retry or use the video controls.");
    });
    return () => {
      alive = false;
      window.clearTimeout(timeout);
      window.clearTimeout(buffering);
      instance?.destroy();
      el.remove();
      player.current = null;
      frame.current = null;
    };
  }, [queue, onIndex, retry]);

  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const bg = background.current;
    if (bg) bg.inert = true;
    closeButton.current?.focus({ preventScroll: true });
    const keyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        onClose();
      } else if (e.key === "Tab") {
        const items = [...(panel.current?.querySelectorAll<HTMLElement>("button, a[href], iframe") ?? [])].filter((el) => el.offsetParent !== null);
        const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === items[0]) { e.preventDefault(); last?.focus(); }
        if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); items[0]?.focus(); }
      }
    };
    window.addEventListener("keydown", keyDown, true);
    return () => {
      window.removeEventListener("keydown", keyDown, true);
      if (bg) bg.inert = false;
      if (prev?.isConnected && prev.offsetParent !== null) prev.focus({ preventScroll: true });
      else bg?.querySelector("canvas")?.focus({ preventScroll: true });
    };
  }, [open, onClose, background]);

  useEffect(() => {
    if (open) panel.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest" });
  }, [index, open]);

  return (
    <div className={`listening-layer ${open ? "tablet-open" : "tablet-docked"}`} role={open ? "dialog" : "region"} aria-modal={open || undefined} aria-label="Listening tablet">
      <div className="listening-shell" ref={panel}>
        <span className="tablet-lens expanded-only" aria-hidden="true" />
        <div className="tablet-layout">
          <div className="min-w-0 flex-1">
            <div className="tablet-video" ref={host} />
            <div className="expanded-only mt-3 flex items-center justify-between gap-2 px-1">
              <div className="min-w-0" aria-live="polite">
                <div className="truncate text-[15px] font-semibold text-[#f5ecdc]">{song.title}</div>
                <div className="truncate text-[11px] uppercase tracking-[0.16em] text-[#d8bd93]/75">{song.artist}</div>
              </div>
              <div className="flex shrink-0 gap-1.5">
                <button className="tablet-round" aria-label="Previous song" onClick={() => loadSong(queue.step(-1))}><ChevronLeft size={18} /></button>
                <button className="tablet-round" aria-label="Next song" onClick={() => loadSong(queue.step(1))}><ChevronRight size={18} /></button>
              </div>
            </div>
            <div className="expanded-only tablet-options">
              <button aria-label={`Repeat ${repeat === "all" ? "all songs" : "one song"}`} title="Switch between repeating the playlist and one song" onClick={() => {
                repeatMode.current = repeat === "all" ? "one" : "all";
                setRepeat(repeatMode.current);
              }}>{repeat === "all" ? <Repeat size={15} /> : <Repeat1 size={15} />} {repeat === "all" ? "Loop all" : "Loop one"}</button>
              <button aria-pressed={shuffle} aria-label="Shuffle playlist" onClick={() => setShuffle(queue.toggleShuffle())}><Shuffle size={14} /> {shuffle ? "Shuffle on" : "Shuffle"}</button>
              <button aria-label="Stop music and dismiss player" onClick={onStop}>Stop music</button>
              <a href={`https://youtu.be/${song.id}`} target="_blank" rel="noopener noreferrer">YouTube <ExternalLink size={12} /></a>
            </div>
            {message && <p className="expanded-only mt-2 px-1 text-xs leading-relaxed text-[#e4d8c8]" role="status">{message} {failed && <button className="underline" onClick={() => { setMessage(""); setFailed(false); setRetry((n) => n + 1); }}>Retry</button>}</p>}
          </div>

          <div className="expanded-only tablet-playlist">
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="flex items-center gap-2 text-[10px] uppercase tracking-[0.24em] text-[#d8bd93]"><Music size={13} /> Playlist &middot; {SONGS.length}</span>
              <button ref={closeButton} onClick={onClose} className="tablet-close" aria-label="Close tablet" title="Close tablet, keep listening (Esc)"><X size={16} /></button>
            </div>
            <ol className="dock-scroll tablet-tracks" aria-label="Songs">
              {SONGS.map((s, i) => <li key={s.id}>
                <button onClick={() => loadSong(queue.select(i))} aria-current={i === index ? "true" : undefined}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors ${i === index ? "bg-[#e5d1ae] text-[#1c1611]" : "text-[#f1e7d8]/85 hover:bg-white/10"}`}>
                  <span className="w-5 shrink-0 text-right text-[10px] tabular-nums opacity-70">{i + 1}</span>
                  <span className="min-w-0"><span className="block truncate text-[12px] font-medium">{s.title}</span><span className="block truncate text-[10px] opacity-70">{s.artist}</span></span>
                </button>
              </li>)}
            </ol>
          </div>
        </div>
        {!open && <div className="now-playing-pill">
          <button className="song-pill" onClick={onOpen} aria-label={`Reopen tablet: ${song.title}`}><Music size={13} /><span className="truncate">{song.title}</span></button>
        </div>}
      </div>
    </div>
  );
}