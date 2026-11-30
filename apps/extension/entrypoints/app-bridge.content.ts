import { APP_MATCHES } from '../lib/config.ts';
import type { BackgroundMessage } from '../lib/messages.ts';

/*
 * Corre dentro de tu app. Hace dos cosas:
 *  1. Le pasa a la extensión tu sesión de AniList (la que guarda la app).
 *  2. Le hace de puente a la pantalla Importar para leer el historial de Crunchyroll.
 */

const TOKEN_KEY = 'anime-tracker.token';
const FROM_APP = 'anime-tracker-app';
const FROM_EXT = 'anime-tracker-ext';

function syncToken() {
  try {
    const stored = JSON.parse(localStorage.getItem(TOKEN_KEY) ?? 'null') as { token: string; expiresAt: number } | null;
    if (!stored?.token || stored.expiresAt <= Date.now()) return;
    const message: BackgroundMessage = { type: 'set-token', token: stored.token, expiresAt: stored.expiresAt };
    void browser.runtime.sendMessage(message).catch(() => undefined);
  } catch {
    /* sin almacenamiento */
  }
}

export default defineContentScript({
  matches: APP_MATCHES,
  main() {
    const post = (data: Record<string, unknown>) =>
      window.postMessage({ source: FROM_EXT, ...data }, window.location.origin);
    const version = browser.runtime.getManifest().version;

    syncToken();
    window.addEventListener('focus', syncToken);
    post({ type: 'hello', version });

    window.addEventListener('message', async (event) => {
      if (event.source !== window || event.data?.source !== FROM_APP) return;
      const { type, requestId } = event.data as { type: string; requestId?: string };
      if (type === 'ping') {
        syncToken();
        post({ type: 'hello', version });
      } else if (type === 'crunchyroll-history') {
        const message: BackgroundMessage = { type: 'crunchyroll-history' };
        try {
          const result = (await browser.runtime.sendMessage(message)) as Record<string, unknown>;
          post({ type: 'crunchyroll-history-result', requestId, ...result });
        } catch (err) {
          post({ type: 'crunchyroll-history-result', requestId, ok: false, error: (err as Error).message });
        }
      }
    });
  },
});
