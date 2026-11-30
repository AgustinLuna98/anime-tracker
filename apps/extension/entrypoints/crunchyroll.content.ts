import { readCrunchyrollPage as readFallback } from '../lib/dom.ts';
import type { BackgroundMessage, TrackResult } from '../lib/messages.ts';
import { installKeyGuard } from '../lib/overlay-guard.ts';
import { watchPlayback } from '../lib/playback.ts';

const WATCH_RE = /\/watch\/([A-Z0-9]+)/i;

export default defineContentScript({
  matches: ['https://www.crunchyroll.com/*'],
  allFrames: false,
  // Al empezar a cargar, para que el freno de teclas del aviso quede antes que el reproductor.
  runAt: 'document_start',
  main() {
    installKeyGuard();
    watchPlayback({
      currentKey: () => WATCH_RE.exec(location.pathname)?.[1] ?? null,
      onWatched: (episodeId) => {
        const message: BackgroundMessage = {
          type: 'episode-watched',
          payload: { source: 'crunchyroll', episodeId, fallback: readFallback() },
        };
        return browser.runtime.sendMessage(message) as Promise<TrackResult>;
      },
    });
  },
});
