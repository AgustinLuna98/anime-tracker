import { fetchViewer, groupCrunchyrollHistory, type DubInfoResponse } from '@anime-tracker/core';
import { CrunchyrollError, fetchCrunchyrollHistory, startCrunchyrollTokenCapture } from '../lib/crunchyroll-api.ts';
import { resolveDubInfo } from '../lib/crunchyroll-catalog.ts';
import type { BackgroundMessage, HistoryResult, SearchResult, Status } from '../lib/messages.ts';
import { clearMappings, getAuth, getEvents, getUnmatched, setAuth } from '../lib/storage.ts';
import { dismissUnmatched, handleWatched, pickAnime, searchChoices } from '../lib/tracker.ts';

async function handle(message: BackgroundMessage): Promise<unknown> {
  switch (message.type) {
    case 'set-token': {
      const current = await getAuth();
      if (current?.token === message.token) return { ok: true };
      const viewer = await fetchViewer(message.token);
      await setAuth({
        token: message.token,
        expiresAt: message.expiresAt,
        viewer: { id: viewer.id, name: viewer.name, avatar: viewer.avatar?.medium ?? null },
      });
      return { ok: true };
    }
    case 'get-status': {
      const auth = await getAuth();
      const status: Status = { viewer: auth?.viewer ?? null, events: await getEvents(), unmatched: await getUnmatched() };
      return status;
    }
    case 'disconnect':
      await setAuth(undefined);
      return { ok: true };
    case 'reset-mappings':
      await clearMappings();
      return { ok: true };
    case 'crunchyroll-history': {
      try {
        const items = await fetchCrunchyrollHistory();
        const result: HistoryResult = { ok: true, groups: groupCrunchyrollHistory(items), total: items.length };
        return result;
      } catch (err) {
        const error =
          err instanceof CrunchyrollError ? err.message : `Falló la lectura del historial: ${(err as Error).message}`;
        const result: HistoryResult = { ok: false, error };
        return result;
      }
    }
    case 'dub-info': {
      try {
        const result: DubInfoResponse = {
          ok: true,
          results: await resolveDubInfo(message.items, { allowOpenTab: message.allowOpenTab }),
        };
        return result;
      } catch (err) {
        const result: DubInfoResponse = { ok: false, error: (err as Error).message };
        return result;
      }
    }
    case 'episode-watched':
      return handleWatched(message.payload);
    case 'search-anime': {
      try {
        const result: SearchResult = { ok: true, results: await searchChoices(message.query) };
        return result;
      } catch (err) {
        const result: SearchResult = { ok: false, error: (err as Error).message };
        return result;
      }
    }
    case 'pick-anime':
      return pickAnime(message.key, message.media);
    case 'dismiss-unmatched':
      await dismissUnmatched(message.key);
      return { ok: true };
  }
}

export default defineBackground(() => {
  startCrunchyrollTokenCapture();
  browser.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
    handle(message as BackgroundMessage).then(sendResponse, (err: Error) =>
      sendResponse({ ok: false, error: err.message, message: err.message }),
    );
    return true;
  });
});
