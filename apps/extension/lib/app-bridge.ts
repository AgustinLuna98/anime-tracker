import {
  APP_SESSION_ID_KEY,
  APP_TOKEN_KEY,
  BRIDGE_FROM_EXT,
  BRIDGE_FROM_EXT_V2,
  BRIDGE_PROTOCOL,
  parseAppMessage,
  parseAppSession,
  type AppStoredSession,
  type CrunchyrollHistoryResult,
} from '@anime-tracker/core';
import { isAppUrl } from './config.ts';
import { askConsent } from './consent.ts';
import type { BackgroundMessage } from './messages.ts';

/*
 * Puente entre tu app y la extensión.
 *
 * Revisión A2: solo corre en el marco principal de la app publicada y solo atiende
 * mensajes de esa misma ventana y origen. Leer el historial de Crunchyroll requiere
 * que confirmes en un aviso de la extensión.
 *
 * Revisión A3 (protocolo acordado con la web):
 * - La app guarda en sessionStorage su sesión { token, expiresAt, sessionId } y en
 *   localStorage el id de la sesión activa. El puente solo conecta la extensión si
 *   coinciden (y el token es válido): al cargar, al recibir ping/session-linked y al
 *   volver el foco.
 * - Al cerrar sesión la app avisa `session-logout`; si se cierra en otra pestaña,
 *   desaparece el id activo (evento storage). En los dos casos la extensión borra su
 *   copia y cancela lo pendiente. Sin id activo, al volver el foco, también.
 * - "Desconectar" en el popup bloquea ese id de sesión: sincronizar de nuevo no la
 *   reactiva (lo decide el proceso de fondo); solo un login nuevo.
 */

export interface BridgeDeps {
  send: (message: BackgroundMessage) => Promise<unknown>;
  consent: () => Promise<boolean>;
  version: string;
  win: Window;
}

const HISTORY_CONSENT =
  'Tu app pide leer tu historial de Crunchyroll para importarlo a AniList. ¿Lo permitís? Se lee en este navegador y no se guarda en ningún servidor.';

export function startAppBridge(overrides: Partial<BridgeDeps> = {}): () => void {
  const win = overrides.win ?? window;
  // Nunca en un iframe ni fuera de la app (otro proyecto del mismo dominio).
  if (win.top !== win || !isAppUrl(win.location.href)) return () => undefined;

  const deps: BridgeDeps = {
    send: overrides.send ?? ((message) => browser.runtime.sendMessage(message) as Promise<unknown>),
    consent: overrides.consent ?? (() => askConsent({ text: HISTORY_CONSENT })),
    version: overrides.version ?? browser.runtime.getManifest().version,
    win,
  };
  // Saludo con el source de descubrimiento (la web distingue el ZIP anterior por `protocol`);
  // todas las respuestas operativas van con el source del protocolo 2.
  const hello = () =>
    win.postMessage({ source: BRIDGE_FROM_EXT, type: 'hello', version: deps.version, protocol: BRIDGE_PROTOCOL }, win.location.origin);
  const post = (data: Record<string, unknown>) => win.postMessage({ source: BRIDGE_FROM_EXT_V2, ...data }, win.location.origin);
  /**
   * Segunda revisión A2: cada pedido de historial lleva su propia confirmación. Solo se
   * agrupan pedidos idénticos (misma página inicial) mientras uno está en curso: una
   * confirmación y una sola lectura para todos ellos.
   */
  const historyInFlight = new Map<number, Promise<CrunchyrollHistoryResult>>();
  const readHistory = (startPage: number): Promise<CrunchyrollHistoryResult> => {
    const running = historyInFlight.get(startPage);
    if (running) return running;
    const job = (async (): Promise<CrunchyrollHistoryResult> => {
      if (!(await deps.consent())) {
        return { ok: false, error: 'No se permitió leer el historial de Crunchyroll.', code: 'denied' };
      }
      try {
        return (await deps.send({ type: 'crunchyroll-history', startPage })) as CrunchyrollHistoryResult;
      } catch (err) {
        return { ok: false, error: (err as Error).message, code: 'error' };
      }
    })().finally(() => historyInFlight.delete(startPage));
    historyInFlight.set(startPage, job);
    return job;
  };
  const safeSend = (message: BackgroundMessage) => deps.send(message).catch(() => undefined);

  const activeSessionId = (): string | null => {
    try {
      return win.localStorage.getItem(APP_SESSION_ID_KEY);
    } catch {
      return null;
    }
  };

  /** La sesión de esta pestaña, solo si es la activa y es válida. */
  const readSession = (): AppStoredSession | null => {
    try {
      const active = activeSessionId();
      const session = parseAppSession(win.sessionStorage.getItem(APP_TOKEN_KEY));
      return session && active && session.sessionId === active ? session : null;
    } catch {
      return null;
    }
  };

  const logout = (sessionId: string | null) => safeSend({ type: 'app-logout', sessionId });

  const sync = () => {
    const session = readSession();
    if (session) {
      void safeSend({ type: 'app-session', token: session.token, expiresAt: session.expiresAt, sessionId: session.sessionId });
    } else if (activeSessionId() === null) {
      // No hay sesión activa en la app (se cerró, quizá en una pestaña ya cerrada).
      void logout(null);
    }
  };

  const onFocus = () => sync();
  const onStorage = (e: StorageEvent) => {
    if (e.key === APP_SESSION_ID_KEY && !e.newValue) void logout(e.oldValue);
    if (e.key === null) void logout(null); // localStorage.clear()
  };

  const onMessage = async (event: MessageEvent) => {
    if (event.source !== win || event.origin !== win.location.origin) return;
    const msg = parseAppMessage(event.data);
    if (!msg) return;
    switch (msg.type) {
      case 'ping':
        sync();
        hello();
        return;
      case 'session-linked':
        sync();
        return;
      case 'session-logout':
        await logout(msg.sessionId);
        return;
      case 'crunchyroll-history': {
        const result = await readHistory(msg.startPage);
        post({ type: 'crunchyroll-history-result', requestId: msg.requestId, ...result });
        return;
      }
      case 'dub-info':
        try {
          const result = (await deps.send({ type: 'dub-info', items: msg.items, allowOpenTab: msg.allowOpenTab })) as Record<string, unknown>;
          post({ type: 'dub-info-result', requestId: msg.requestId, ...result });
        } catch (err) {
          post({ type: 'dub-info-result', requestId: msg.requestId, ok: false, error: (err as Error).message });
        }
        return;
    }
  };

  sync();
  win.addEventListener('focus', onFocus);
  win.addEventListener('storage', onStorage);
  win.addEventListener('message', onMessage);
  hello();

  return () => {
    win.removeEventListener('focus', onFocus);
    win.removeEventListener('storage', onStorage);
    win.removeEventListener('message', onMessage);
  };
}
