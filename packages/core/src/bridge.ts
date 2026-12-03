import type { CrDubResult, DubRequestItem } from './recommend/dub.ts';
import type { WatchGroup } from './watch.ts';

/*
 * Contrato entre la app web y la extensión (revisión M2): un solo lugar para los
 * mensajes que viajan por window.postMessage y para la sesión que la app deja
 * en el almacenamiento de la pestaña. Lo usan apps/web y apps/extension.
 */

/*
 * Protocolo y versiones (segunda revisión, A2/A3):
 * - Descubrimiento: la app manda { source: BRIDGE_FROM_APP, type: 'ping' } y la extensión
 *   contesta { source: BRIDGE_FROM_EXT, type: 'hello', version, protocol }. La extensión
 *   0.4.0 (ZIP anterior) contesta sin `protocol`: así se la reconoce.
 * - Todo lo operativo (sesión, historial, doblaje) viaja con los sources "/2". El puente
 *   anterior solo escucha 'anime-tracker-app', así que ignora estos mensajes aunque esté
 *   instalado junto al nuevo.
 */
export const BRIDGE_PROTOCOL = 2;
/** Solo para el descubrimiento (`ping` → `hello`), compatible con el ZIP anterior. */
export const BRIDGE_FROM_APP = 'anime-tracker-app';
export const BRIDGE_FROM_EXT = 'anime-tracker-ext';
/** Mensajes operativos del protocolo 2. */
export const BRIDGE_FROM_APP_V2 = 'anime-tracker-app/2';
export const BRIDGE_FROM_EXT_V2 = 'anime-tracker-ext/2';

/** El saludo es de una extensión que habla el protocolo actual (si no, es el ZIP anterior). */
export function isCurrentExtensionHello(data: unknown): data is { source: typeof BRIDGE_FROM_EXT; type: 'hello'; version: string; protocol: number } {
  if (!data || typeof data !== 'object') return false;
  const d = data as Record<string, unknown>;
  return d.source === BRIDGE_FROM_EXT && d.type === 'hello' && typeof d.version === 'string' && d.protocol === BRIDGE_PROTOCOL;
}

/** sessionStorage: { token, expiresAt, sessionId } de esta pestaña. */
export const APP_TOKEN_KEY = 'anime-tracker.token';
/** localStorage: id opaco de la sesión activa (sin credenciales). Si falta, no hay sesión. */
export const APP_SESSION_ID_KEY = 'anime-tracker.session-id';
/**
 * localStorage: sesión { token, expiresAt, sessionId } con "Recordarme en este dispositivo".
 * Clave nueva a propósito: la extensión 0.4.0 solo conoce la anterior y no la vincula.
 */
export const APP_REMEMBERED_SESSION_KEY = 'anime-tracker.session.v2';

/** Límites de lo que se acepta desde la página. */
export const BRIDGE_LIMITS = Object.freeze({
  maxTokenChars: 4096,
  /** AniList emite tokens de hasta un año. */
  maxSessionMs: 366 * 24 * 60 * 60 * 1000,
  maxDubItems: 60,
  maxTitles: 5,
  maxTitleChars: 300,
  maxUrlChars: 500,
  maxHistoryPage: 1000,
  maxRequestIdChars: 64,
});

const SESSION_ID_RE = /^[A-Za-z0-9_-]{8,128}$/;

export interface AppStoredSession {
  token: string;
  /** Vencimiento (ms desde época). */
  expiresAt: number;
  sessionId: string;
}

export const isSessionId = (v: unknown): v is string => typeof v === 'string' && SESSION_ID_RE.test(v);

/**
 * Valida la sesión guardada por la app (revisión M1): token de texto acotado,
 * vencimiento finito, futuro y de a lo sumo un año, y un id de sesión válido.
 * Devuelve null si algo no cierra (y entonces hay que tratarla como inexistente).
 */
export function parseAppSession(raw: unknown, now: number = Date.now()): AppStoredSession | null {
  let value = raw;
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!value || typeof value !== 'object') return null;
  const { token, expiresAt, sessionId } = value as Record<string, unknown>;
  if (typeof token !== 'string' || token.length === 0 || token.length > BRIDGE_LIMITS.maxTokenChars) return null;
  if (/\s/.test(token)) return null;
  if (typeof expiresAt !== 'number' || !Number.isFinite(expiresAt)) return null;
  if (expiresAt <= now || expiresAt > now + BRIDGE_LIMITS.maxSessionMs) return null;
  if (!isSessionId(sessionId)) return null;
  return { token, expiresAt, sessionId };
}

// ---------------------------------------------------------------- app → extensión

export type AppToExtension =
  | { source: typeof BRIDGE_FROM_APP | typeof BRIDGE_FROM_APP_V2; type: 'ping' }
  | { source: typeof BRIDGE_FROM_APP_V2; type: 'session-linked'; sessionId: string }
  | { source: typeof BRIDGE_FROM_APP_V2; type: 'session-logout'; sessionId: string | null }
  | { source: typeof BRIDGE_FROM_APP_V2; type: 'crunchyroll-history'; requestId: string; startPage: number }
  | { source: typeof BRIDGE_FROM_APP_V2; type: 'dub-info'; requestId: string; items: DubRequestItem[]; allowOpenTab: boolean };

const isRequestId = (v: unknown): v is string =>
  typeof v === 'string' && v.length > 0 && v.length <= BRIDGE_LIMITS.maxRequestIdChars && /^[\w-]+$/.test(v);
const isPositiveInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v > 0;
const isShortText = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;

function parseDubItem(raw: unknown): DubRequestItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (!isPositiveInt(o.anilistId)) return null;
  if (!Array.isArray(o.titles) || o.titles.length === 0) return null;
  const titles = o.titles.slice(0, BRIDGE_LIMITS.maxTitles);
  if (!titles.every((t) => isShortText(t, BRIDGE_LIMITS.maxTitleChars))) return null;
  let crunchyrollUrl: string | null = null;
  if (o.crunchyrollUrl !== null && o.crunchyrollUrl !== undefined) {
    if (!isShortText(o.crunchyrollUrl, BRIDGE_LIMITS.maxUrlChars)) return null;
    try {
      const u = new URL(o.crunchyrollUrl);
      if (u.protocol !== 'https:' || !/(^|\.)crunchyroll\.com$/.test(u.hostname)) return null;
    } catch {
      return null;
    }
    crunchyrollUrl = o.crunchyrollUrl;
  }
  const seasonIndex = o.seasonIndex === null || o.seasonIndex === undefined ? null : o.seasonIndex;
  const episodes = o.episodes === null || o.episodes === undefined ? null : o.episodes;
  if (seasonIndex !== null && !isPositiveInt(seasonIndex)) return null;
  if (episodes !== null && !isPositiveInt(episodes)) return null;
  return { anilistId: o.anilistId, titles: titles as string[], crunchyrollUrl, seasonIndex, episodes };
}

/** Valida un mensaje que la página dice mandar a la extensión. null = se ignora. */
export function parseAppMessage(data: unknown): AppToExtension | null {
  if (!data || typeof data !== 'object') return null;
  const o = data as Record<string, unknown>;
  // Con el source anterior solo se acepta el descubrimiento; lo operativo exige el protocolo 2.
  if (o.source === BRIDGE_FROM_APP) return o.type === 'ping' ? { source: BRIDGE_FROM_APP, type: 'ping' } : null;
  if (o.source !== BRIDGE_FROM_APP_V2) return null;
  switch (o.type) {
    case 'ping':
      return { source: BRIDGE_FROM_APP_V2, type: 'ping' };
    case 'session-linked':
      return isSessionId(o.sessionId) ? { source: BRIDGE_FROM_APP_V2, type: 'session-linked', sessionId: o.sessionId } : null;
    case 'session-logout':
      return { source: BRIDGE_FROM_APP_V2, type: 'session-logout', sessionId: isSessionId(o.sessionId) ? o.sessionId : null };
    case 'crunchyroll-history': {
      if (!isRequestId(o.requestId)) return null;
      const startPage = o.startPage === undefined ? 1 : o.startPage;
      if (!isPositiveInt(startPage) || startPage > BRIDGE_LIMITS.maxHistoryPage) return null;
      return { source: BRIDGE_FROM_APP_V2, type: 'crunchyroll-history', requestId: o.requestId, startPage };
    }
    case 'dub-info': {
      if (!isRequestId(o.requestId) || !Array.isArray(o.items) || o.items.length > BRIDGE_LIMITS.maxDubItems) return null;
      const items = o.items.map(parseDubItem);
      if (items.some((i) => i === null)) return null;
      return {
        source: BRIDGE_FROM_APP_V2,
        type: 'dub-info',
        requestId: o.requestId,
        items: items as DubRequestItem[],
        allowOpenTab: o.allowOpenTab === true,
      };
    }
    default:
      return null;
  }
}

// ---------------------------------------------------------------- extensión → app

/**
 * Historial de Crunchyroll (revisión M7):
 * - complete: se leyó todo;
 * - partial: se cortó antes (error o tope de páginas). Se puede seguir desde `nextPage`;
 * - empty: Crunchyroll dijo que no hay historial.
 * Errores: denied (la persona no lo permitió), unavailable (sin sesión de Crunchyroll
 * o el navegador no deja leerla), unknown-format (Crunchyroll cambió su respuesta).
 */
export type CrunchyrollHistoryResult =
  | {
      ok: true;
      groups: WatchGroup[];
      /** Registros leídos. */
      total: number;
      status: 'complete' | 'partial' | 'empty';
      pagesRead: number;
      /** Para continuar si quedó parcial. */
      nextPage: number | null;
    }
  | { ok: false; error: string; code: 'denied' | 'unavailable' | 'unknown-format' | 'error' };

export type ExtensionToApp =
  | { source: typeof BRIDGE_FROM_EXT; type: 'hello'; version: string; protocol: typeof BRIDGE_PROTOCOL }
  | ({ source: typeof BRIDGE_FROM_EXT_V2; type: 'crunchyroll-history-result'; requestId: string } & CrunchyrollHistoryResult)
  | ({ source: typeof BRIDGE_FROM_EXT_V2; type: 'dub-info-result'; requestId: string } & (
      | { ok: true; results: Record<number, CrDubResult> }
      | { ok: false; error: string }
    ));
