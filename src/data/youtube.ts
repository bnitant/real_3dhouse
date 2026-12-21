export interface VideoPlayer {
  loadVideoById(id: string): void;
  playVideo(): void;
  destroy(): void;
}

interface PlayerEvents {
  onReady(e: { target: VideoPlayer }): void;
  onStateChange(e: { data: number }): void;
  onError(e: { data: number }): void;
  onAutoplayBlocked(): void;
}

interface IframeApi {
  Player: new (element: HTMLIFrameElement, options: { events: PlayerEvents }) => VideoPlayer;
}
type ApiWindow = Window & { YT?: IframeApi; onYouTubeIframeAPIReady?: () => void };
let loading: Promise<IframeApi> | undefined;

export function youtubeApi(): Promise<IframeApi> {
  const w = window as ApiWindow;
  if (w.YT?.Player) return Promise.resolve(w.YT);
  if (loading) return loading;
  loading = new Promise<IframeApi>((resolve, reject) => {
    const previous = w.onYouTubeIframeAPIReady;
    const script = document.createElement("script");
    const cleanup = () => {
      window.clearTimeout(timeout);
      script.onerror = null;
      w.onYouTubeIframeAPIReady = previous;
    };
    const fail = () => {
      cleanup();
      script.remove();
      reject(new Error("YouTube is unavailable."));
    };
    const timeout = window.setTimeout(fail, 20000);
    w.onYouTubeIframeAPIReady = () => {
      cleanup();
      previous?.();
      if (w.YT?.Player) resolve(w.YT);
      else reject(new Error("YouTube did not initialize."));
    };
    script.src = "https://www.youtube.com/iframe_api";
    script.async = true;
    script.onerror = fail;
    document.head.appendChild(script);
  }).catch((error: Error) => { loading = undefined; throw error; });
  return loading;
}