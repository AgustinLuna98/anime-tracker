import { readCrunchyrollPage as readFallback } from '../lib/dom.ts';
import type { BackgroundMessage, TrackResult } from '../lib/messages.ts';
import { watchPlayback } from '../lib/playback.ts';

const WATCH_RE = /\/watch\/([A-Z0-9]+)/i;

export default defineContentScript({
  matches: ['https://www.crunchyroll.com/*'],
  allFrames: false,
  main() {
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
