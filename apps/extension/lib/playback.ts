import { WATCHED_THRESHOLD } from './config.ts';
import type { AnimeChoice, BackgroundMessage, SearchResult, TrackResult } from './messages.ts';
import { showToast, showUnmatchedToast } from './toast.ts';

/** El video principal de la página (el más grande). */
export function mainVideo(): HTMLVideoElement | null {
  let best: HTMLVideoElement | null = null;
  let bestArea = 0;
  for (const v of document.querySelectorAll('video')) {
    const r = v.getBoundingClientRect();
    const area = r.width * r.height;
    if (area > bestArea) {
      best = v;
      bestArea = area;
    }
  }
  return best;
}

/**
 * Revisa cada 2 segundos el video de la página. Cuando pasa el umbral, llama a
 * `onWatched` una sola vez por episodio (identificado por `currentKey`).
 */
export function watchPlayback(opts: {
  currentKey: () => string | null;
  onWatched: (key: string) => Promise<TrackResult | null>;
}): void {
  const fired = new Set<string>();
  setInterval(async () => {
    const key = opts.currentKey();
    if (!key || fired.has(key)) return;
    const video = mainVideo();
    if (!video || !Number.isFinite(video.duration) || video.duration < 60) return;
    if (video.currentTime / video.duration < WATCHED_THRESHOLD) return;
    fired.add(key);
    try {
      const result = await opts.onWatched(key);
      if (result?.unmatched) showUnmatched(result.message, result.unmatched);
      else if (result && !result.silent && result.message) showToast(result.message, result.ok ? 'ok' : 'warn');
    } catch (err) {
      showToast(`No se pudo registrar: ${(err as Error).message}`, 'warn');
    }
  }, 2000);
}

const send = <T>(message: BackgroundMessage) => browser.runtime.sendMessage(message) as Promise<T>;

function showUnmatched(text: string, { key, show }: { key: string; show: string }): void {
  showUnmatchedToast(text, show, {
    search: (query) => send<SearchResult>({ type: 'search-anime', query }),
    pick: (media: AnimeChoice) => send<TrackResult>({ type: 'pick-anime', key, media }),
    dismiss: () => send<void>({ type: 'dismiss-unmatched', key }),
  });
}
