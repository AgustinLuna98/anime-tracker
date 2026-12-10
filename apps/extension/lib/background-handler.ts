import {
  abortAniListRequests,
  BRIDGE_LIMITS,
  fetchViewer,
  groupCrunchyrollHistory,
  isAniListAbort,
  isSessionId,
  parseAppSession,
  type CrunchyrollHistoryResult,
  type DubInfoResponse,
  type DubRequestItem,
} from '@anime-tracker/core';
import { isAppUrl } from './config.ts';
import { CrunchyrollError, fetchCrunchyrollHistory } from './crunchyroll-api.ts';
import { resolveDubInfo } from './crunchyroll-catalog.ts';
import type { AnimeChoice, BackgroundMessage, SearchResult, Status, WatchedPayload } from './messages.ts';
import { endSession, finishLink, isCurrentLink, onAniListError, registerLink, SESSION_LOCK, startVerify } from './session.ts';
import {
  clearMappings,
  getAuth,
  addTransition,
  clearBlockedSessions,
  clearTransition,
  getVerifyingSession,
  getBlockedSessions,
  isSessionBlocked,
  getEvents,
  getUnmatched,
  getUnmatchedByKey,
  isAiringOn,
  setAiringOn,
  setAuth,
  withLock,
} from './storage.ts';
import { dismissUnmatched, handleWatched, pickAnime, retryPendingEpisodes, searchChoices } from './tracker.ts';

/*
 * Revisión M2: el proceso de fondo identifica a cada remitente con lo que informa
 * el navegador (id de la extensión, pestaña, marco y URL) y solo acepta de cada uno
 * las operaciones que le corresponden. Además valida la estructura y los tamaños
 * de cada mensaje antes de tocar datos.
 */

export type SenderKind = 'popup' | 'app' | 'crunchyroll' | 'netflix';

export const ALLOWED_BY_SENDER: Record<SenderKind, readonly BackgroundMessage['type'][]> = {
  popup: ['get-status', 'disconnect', 'reset-mappings', 'set-airing', 'search-anime', 'pick-anime', 'dismiss-unmatched'],
  app: ['app-session', 'app-logout', 'crunchyroll-history', 'dub-info'],
  crunchyroll: ['episode-watched', 'search-anime', 'pick-anime', 'dismiss-unmatched'],
  netflix: ['episode-watched', 'search-anime', 'pick-anime', 'dismiss-unmatched'],
};

export interface SenderInfo {
  id?: string;
  url?: string;
  frameId?: number;
  tab?: { id?: number } | undefined;
}

/** Qué contexto mandó el mensaje, o null si no se reconoce. */
export function classifySender(sender: SenderInfo, ctx: { runtimeId: string; popupUrl: string }): SenderKind | null {
  if (sender.id !== ctx.runtimeId || !sender.url) return null;
  if (!sender.tab) {
    // Páginas de la propia extensión: solo el popup.
    return sender.url.split(/[?#]/)[0] === ctx.popupUrl ? 'popup' : null;
  }
  if (sender.frameId !== 0) return null; // nunca desde un iframe
  if (isAppUrl(sender.url)) return 'app';
  let origin: string;
  try {
    origin = new URL(sender.url).origin;
  } catch {
    return null;
  }
  if (origin === 'https://www.crunchyroll.com') return 'crunchyroll';
  if (origin === 'https://www.netflix.com') return 'netflix';
  return null;
}

// ---------------------------------------------------------------- validación

const str = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;
const intOrNull = (v: unknown, max = 100_000): v is number | null =>
  v === null || (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max);
const urlOrNull = (v: unknown): v is string | null => {
  if (v === null) return true;
  if (!str(v, 500)) return false;
  try {
    return new URL(v).protocol === 'https:';
  } catch {
    return false;
  }
};

function validPayload(p: unknown, from: SenderKind): p is WatchedPayload {
  if (!p || typeof p !== 'object') return false;
  const o = p as Record<string, unknown>;
  // Cada plataforma solo informa sus propios episodios.
  if (o.source !== from) return false;
  if (o.source === 'crunchyroll') {
    if (!str(o.episodeId, 40) || !/^[A-Z0-9]+$/i.test(o.episodeId)) return false;
    if (o.fallback === null) return true;
    const f = o.fallback as Record<string, unknown> | undefined;
    return (
      !!f &&
      str(f.seriesTitle, 300) &&
      intOrNull(f.episodeNumber ?? null, 5000) &&
      (f.episodeTitle === undefined || f.episodeTitle === null || (typeof f.episodeTitle === 'string' && f.episodeTitle.length <= 300))
    );
  }
  return str(o.videoId, 20) && /^\d+$/.test(o.videoId) && str(o.show, 300) && intOrNull(o.season, 100) && intOrNull(o.episode, 5000);
}

function validChoice(c: unknown): c is AnimeChoice {
  if (!c || typeof c !== 'object') return false;
  const o = c as Record<string, unknown>;
  return (
    typeof o.id === 'number' &&
    Number.isInteger(o.id) &&
    o.id > 0 &&
    str(o.title, 300) &&
    (o.subtitle === null || str(o.subtitle, 300)) &&
    (o.format === null || str(o.format, 40)) &&
    intOrNull(o.year, 3000) &&
    intOrNull(o.episodes, 5000) &&
    urlOrNull(o.cover) &&
    urlOrNull(o.siteUrl)
  );
}

function validDubItems(items: unknown): items is DubRequestItem[] {
  return (
    Array.isArray(items) &&
    items.length <= BRIDGE_LIMITS.maxDubItems &&
    items.every((i) => {
      const o = i as Record<string, unknown>;
      return (
        !!o &&
        typeof o.anilistId === 'number' &&
        Number.isInteger(o.anilistId) &&
        o.anilistId > 0 &&
        Array.isArray(o.titles) &&
        o.titles.length > 0 &&
        o.titles.length <= BRIDGE_LIMITS.maxTitles &&
        o.titles.every((t) => str(t, BRIDGE_LIMITS.maxTitleChars)) &&
        urlOrNull(o.crunchyrollUrl) &&
        intOrNull(o.seasonIndex, 100) &&
        intOrNull(o.episodes, 5000)
      );
    })
  );
}

/** El mensaje, si tiene la forma esperada y el remitente puede mandarlo. Si no, null. */
export function parseBackgroundMessage(raw: unknown, from: SenderKind): BackgroundMessage | null {
  if (!raw || typeof raw !== 'object') return null;
  const m = raw as Record<string, unknown>;
  if (typeof m.type !== 'string' || !(ALLOWED_BY_SENDER[from] as readonly string[]).includes(m.type)) return null;
  switch (m.type) {
    case 'app-session': {
      const session = parseAppSession({ token: m.token, expiresAt: m.expiresAt, sessionId: m.sessionId });
      return session ? { type: 'app-session', ...session } : null;
    }
    case 'app-logout':
      return { type: 'app-logout', sessionId: isSessionId(m.sessionId) ? m.sessionId : null };
    case 'get-status':
    case 'disconnect':
    case 'reset-mappings':
      return { type: m.type };
    case 'set-airing':
      return typeof m.enabled === 'boolean' ? { type: 'set-airing', enabled: m.enabled } : null;
    case 'crunchyroll-history': {
      const startPage = m.startPage ?? 1;
      return typeof startPage === 'number' && Number.isInteger(startPage) && startPage >= 1 && startPage <= BRIDGE_LIMITS.maxHistoryPage
        ? { type: 'crunchyroll-history', startPage }
        : null;
    }
    case 'dub-info':
      return validDubItems(m.items) ? { type: 'dub-info', items: m.items, allowOpenTab: m.allowOpenTab === true } : null;
    case 'episode-watched':
      return validPayload(m.payload, from) ? { type: 'episode-watched', payload: m.payload } : null;
    case 'search-anime':
      return str(m.query, 200) ? { type: 'search-anime', query: m.query } : null;
    case 'pick-anime':
      return str(m.key, 400) && validChoice(m.media) ? { type: 'pick-anime', key: m.key, media: m.media } : null;
    case 'dismiss-unmatched':
      return str(m.key, 400) ? { type: 'dismiss-unmatched', key: m.key } : null;
    default:
      return null;
  }
}

// ---------------------------------------------------------------- operaciones

/** La app abrió o renovó su sesión: se conecta la extensión, salvo una desconexión voluntaria. */
async function linkAppSession(
  m: Extract<BackgroundMessage, { type: 'app-session' }>,
): Promise<{ ok: boolean; blocked?: boolean; stale?: boolean }> {
  // Tercera revisión A3: la intención se registra al recibir el mensaje, antes de cualquier
  // lectura del almacenamiento, para que un cierre en cualquier momento la invalide.
  const mine = registerLink(m.sessionId, m.token);
  try {
    if (await isSessionBlocked(m.sessionId)) return { ok: false, blocked: true };
    if (mine.cancelled) return { ok: false, stale: true };
    const current = await getAuth();
    if (current?.token === m.token && current.sessionId === m.sessionId) return { ok: true };
    if (mine.cancelled) return { ok: false, stale: true };
    startVerify(mine);
    // Revisión final A3: si la app cambió de sesión (otra cuenta, o un token nuevo), antes de
    // consultar AniList se suspende el marcado: se borra la credencial anterior y se cancela
    // todo lo pendiente con ella. Si la verificación tarda o falla, sigue suspendido; nunca
    // se vuelve a la cuenta anterior. Se reanuda solo cuando la nueva queda verificada.
    // Quinta ronda: los ids de la transición (anterior y nueva) quedan registrados, sin
    // credenciales, para que "Desconectar" los bloquee aunque la verificación falle.
    await withLock(SESSION_LOCK, async () => {
      if (mine.cancelled) return;
      const now = await getAuth();
      if (now && (now.token !== m.token || now.sessionId !== m.sessionId)) {
        mine.replaces = now.sessionId;
        await setAuth(undefined);
        abortAniListRequests(now.token);
      }
      await addTransition([mine.replaces, m.sessionId], m.sessionId);
    });
    if (mine.cancelled) return { ok: false, stale: true };
    const viewer = await fetchViewer(m.token);
    // Segunda revisión A3: solo guarda si nadie cerró sesión ni empezó otra vinculación mientras tanto.
    return await withLock(SESSION_LOCK, async () => {
      if (!isCurrentLink(mine)) return { ok: false, stale: true };
      if (await isSessionBlocked(m.sessionId)) return { ok: false, blocked: true };
      const now = await getAuth();
      // Cambio de cuenta o de token: lo pendiente con el anterior se cancela.
      if (now && now.token !== m.token) abortAniListRequests(now.token);
      await setAuth({
        token: m.token,
        expiresAt: m.expiresAt,
        viewer: { id: viewer.id, name: viewer.name, avatar: viewer.avatar?.medium ?? null },
        sessionId: m.sessionId,
      });
      // Iniciaste sesión de nuevo: queda sin efecto la desconexión anterior.
      await clearBlockedSessions();
      await clearTransition();
      return { ok: true };
    });
  } catch (err) {
    if (isAniListAbort(err)) return { ok: false, stale: true };
    throw err;
  } finally {
    finishLink(mine);
  }
}

/**
 * Segunda revisión M2: elegir o descartar una coincidencia exige un pendiente de la
 * cuenta conectada y, desde Crunchyroll o Netflix, de esa misma plataforma.
 */
async function pendingAllowed(key: string, from: SenderKind): Promise<boolean> {
  const auth = await getAuth();
  if (!auth) return false;
  const pending = await getUnmatchedByKey(auth.viewer.id, key);
  if (!pending) return false;
  return from === 'popup' || pending.source === from;
}

const NOT_PENDING = { ok: false, message: 'Esta serie ya no está pendiente.', error: 'Esta serie ya no está pendiente.' } as const;

async function crunchyrollHistory(startPage: number): Promise<CrunchyrollHistoryResult> {
  try {
    const read = await fetchCrunchyrollHistory(startPage);
    return {
      ok: true,
      groups: groupCrunchyrollHistory(read.items),
      total: read.items.length,
      status: read.status,
      pagesRead: read.pagesRead,
      nextPage: read.nextPage,
    };
  } catch (err) {
    if (err instanceof CrunchyrollError) return { ok: false, error: err.message, code: err.code };
    return { ok: false, error: `Falló la lectura del historial: ${(err as Error).message}`, code: 'error' };
  }
}

async function status(): Promise<Status> {
  const auth = await getAuth();
  const blocked = (await getBlockedSessions()).length > 0;
  // Hay una vinculación esperando la verificación o que falló: el marcado está suspendido.
  // Solo si hay una cuenta concreta esperando verificación (no por ids conservados para desconectar).
  const pending = !auth && (await getVerifyingSession()) !== null;
  // Sin cuenta conectada no se muestra la actividad de nadie.
  if (!auth) return { viewer: null, blocked: blocked && !pending, pending, events: [], unmatched: [], airing: null };
  return {
    viewer: auth.viewer,
    blocked,
    pending: false,
    events: await getEvents(auth.viewer.id),
    unmatched: await getUnmatched(auth.viewer.id),
    airing: { enabled: await isAiringOn(auth.viewer.id) },
  };
}

async function handle(message: BackgroundMessage, from: SenderKind): Promise<unknown> {
  switch (message.type) {
    case 'app-session':
      return linkAppSession(message);
    case 'app-logout':
      await endSession('app-logout', { sessionId: message.sessionId });
      return { ok: true };
    case 'get-status':
      // B-SEC-1: abrir el popup reintenta lo que quedó pendiente por AniList (sin esperar).
      void retryPendingEpisodes().catch(() => undefined);
      return status();
    case 'disconnect':
      await endSession('disconnect');
      return { ok: true };
    case 'reset-mappings': {
      const auth = await getAuth();
      if (auth) await clearMappings(auth.viewer.id);
      return { ok: true };
    }
    case 'set-airing': {
      const auth = await getAuth();
      if (!auth) return { ok: false, error: 'Sin sesión de AniList no hay avisos.' };
      await setAiringOn(auth.viewer.id, message.enabled);
      return { ok: true };
    }
    case 'crunchyroll-history':
      return crunchyrollHistory(message.startPage);
    case 'dub-info':
      try {
        const result: DubInfoResponse = { ok: true, results: await resolveDubInfo(message.items, { allowOpenTab: message.allowOpenTab }) };
        return result;
      } catch (err) {
        const result: DubInfoResponse = { ok: false, error: (err as Error).message };
        return result;
      }
    case 'episode-watched': {
      const result = await handleWatched(message.payload);
      // Si este anduvo, AniList volvió: se reintentan los pendientes (sin demorar la respuesta).
      if (result.ok) void retryPendingEpisodes().catch(() => undefined);
      return result;
    }
    case 'search-anime':
      try {
        const result: SearchResult = { ok: true, results: await searchChoices(message.query) };
        return result;
      } catch (err) {
        const auth = await getAuth();
        if (auth) await onAniListError(err, auth);
        const result: SearchResult = { ok: false, error: (err as Error).message };
        return result;
      }
    case 'pick-anime':
      if (!(await pendingAllowed(message.key, from))) return NOT_PENDING;
      return pickAnime(message.key, message.media);
    case 'dismiss-unmatched':
      if (!(await pendingAllowed(message.key, from))) return NOT_PENDING;
      await dismissUnmatched(message.key);
      return { ok: true };
  }
}

export const REJECTED = { ok: false, error: 'Operación no permitida.', message: 'Operación no permitida.' } as const;

/** Punto de entrada de `runtime.onMessage`: autoriza, valida y responde. */
export async function handleMessage(raw: unknown, sender: SenderInfo, ctx: { runtimeId: string; popupUrl: string }): Promise<unknown> {
  const from = classifySender(sender, ctx);
  if (!from) return REJECTED;
  const message = parseBackgroundMessage(raw, from);
  if (!message) return REJECTED;
  return handle(message, from);
}
