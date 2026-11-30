import { readNetflixTitle as readTitle, type NetflixInfo } from '../lib/dom.ts';
import type { BackgroundMessage, TrackResult } from '../lib/messages.ts';
import { installKeyGuard } from '../lib/overlay-guard.ts';
import { mainVideo, watchPlayback } from '../lib/playback.ts';

const WATCH_RE = /\/watch\/(\d+)/;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export default defineContentScript({
  matches: ['https://www.netflix.com/*'],
  // Al empezar a cargar, para que el freno de teclas del aviso quede antes que el reproductor.
  runAt: 'document_start',
  main() {
    installKeyGuard();
    const cache = new Map<string, NetflixInfo>();
    const currentId = () => WATCH_RE.exec(location.pathname)?.[1] ?? null;

    setInterval(() => {
      const id = currentId();
      const info = id ? readTitle() : null;
      if (id && info) cache.set(id, info);
    }, 1500);

    watchPlayback({
      currentKey: currentId,
      onWatched: async (videoId) => {
        let info = cache.get(videoId) ?? null;
        if (!info) {
          // Movemos el mouse sobre el video para que aparezcan los controles y el título.
          const video = mainVideo();
          const rect = video?.getBoundingClientRect();
          video?.dispatchEvent(
            new MouseEvent('mousemove', { bubbles: true, clientX: (rect?.left ?? 0) + 50, clientY: (rect?.top ?? 0) + 50 }),
          );
          await sleep(1000);
          info = readTitle();
        }
        if (!info) return { ok: false, message: 'No pude leer qué episodio estás viendo en Netflix.' };
        const message: BackgroundMessage = { type: 'episode-watched', payload: { source: 'netflix', videoId, ...info } };
        return browser.runtime.sendMessage(message) as Promise<TrackResult>;
      },
    });
  },
});
