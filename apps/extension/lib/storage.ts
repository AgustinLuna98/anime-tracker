import { parseAiredState, type AiredCheckState, type EpisodeHint } from '@anime-tracker/core';
import type { TrackEvent } from './messages.ts';

/*
 * Revisión M1: la credencial de AniList vive en `storage.session`, que el navegador
 * reserva a contextos de confianza (proceso de fondo y popup; los content scripts
 * no la ven) y se borra al cerrar el navegador. Se valida al leerla y se elimina
 * si venció.
 * Revisión M3: todo lo privado (eventos, pendientes, asociaciones y episodios
 * procesados) se guarda por cuenta de AniList (`u<viewerId>:...`).
 * Revisión M11: las escrituras se hacen en orden, una por clave, para que dos
 * episodios a la vez no se pisen.
 */

export interface StoredAuth {
  token: string;
  expiresAt: number;
  viewer: { id: number; name: string; avatar: string | null };
  /** La sesión de la app de la que salió este token (para cerrar y bloquear la correcta). */
  sessionId: string | null;
}

export interface Mapping {
  mediaId: number;
  title: string;
  episodes: number | null;
  siteUrl: string | null;
  cover: string | null;
  /** Solo en "no es anime": lo dijiste vos (si no, es que no lo encontramos y se puede elegir a mano). */
  dismissed?: boolean;
  /** La elegiste vos: manda sobre las pistas de Crunchyroll. */
  manual?: boolean;
  /** La serie coincide pero la temporada es una suposición: solo se marca con evidencia. */
  tentative?: boolean;
  /** Solo en "no encontrado" de Crunchyroll: versión de la búsqueda que lo decidió. */
  checked?: number;
}

/** Una serie que no encontramos en AniList y todavía podés elegir a mano. */
export interface Unmatched {
  key: string;
  source: 'crunchyroll' | 'netflix';
  show: string;
  season: number | null;
  /** El último episodio que viste mientras tanto (para marcarlo al elegir). */
  maxEpisode: number | null;
  /** Los episodios que quedan registrados al elegir (fuente:id). */
  doneKeys: string[];
  at: number;
}

/**
 * Un episodio que no se pudo registrar porque AniList no respondió (429, red...):
 * se guarda lo ya leído de Crunchyroll/Netflix para reintentar sin volver a pedirlo.
 */
export interface PendingRetry {
  r: {
    doneKey: string;
    mappingKey: string;
    show: string;
    season: number | null;
    episode: number | null;
    hint: EpisodeHint | null;
  };
  source: 'crunchyroll' | 'netflix';
  /** Reintentos que ya fallaron. */
  attempts: number;
  /** No antes de este momento (ms). */
  nextAt: number;
  at: number;
}

const MAX_SESSION_MS = 366 * 24 * 60 * 60 * 1000;

// ---------------------------------------------------------------- candados

const locks = new Map<string, Promise<unknown>>();

/** Corre `fn` después de lo que ya esté corriendo con la misma clave (en este proceso). */
export function withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = locks.get(key) ?? Promise.resolve();
  const run = prev.then(fn, fn);
  const tail = run.catch(() => undefined);
  locks.set(key, tail);
  void tail.then(() => {
    if (locks.get(key) === tail) locks.delete(key);
  });
  return run;
}

// ---------------------------------------------------------------- sesión de AniList

function validAuth(raw: unknown, now = Date.now()): StoredAuth | null {
  if (!raw || typeof raw !== 'object') return null;
  const a = raw as Partial<StoredAuth>;
  if (typeof a.token !== 'string' || a.token.length === 0 || a.token.length > 4096) return null;
  if (typeof a.expiresAt !== 'number' || !Number.isFinite(a.expiresAt)) return null;
  if (a.expiresAt <= now || a.expiresAt > now + MAX_SESSION_MS) return null;
  const v = a.viewer;
  if (!v || !Number.isInteger(v.id) || v.id <= 0 || typeof v.name !== 'string') return null;
  return {
    token: a.token,
    expiresAt: a.expiresAt,
    viewer: { id: v.id, name: v.name, avatar: typeof v.avatar === 'string' ? v.avatar : null },
    sessionId: typeof a.sessionId === 'string' ? a.sessionId : null,
  };
}

/** La sesión vigente, o null. Si la guardada venció o es inválida, la borra. */
export async function getAuth(): Promise<StoredAuth | null> {
  const { auth } = (await browser.storage.session.get('auth')) as { auth?: unknown };
  if (auth === undefined) return null;
  const valid = validAuth(auth);
  if (!valid) await browser.storage.session.remove('auth');
  return valid;
}

/** Links de "Ver en Crunchyroll" de los avisos visibles (storage.session). Ver airing-notify.ts. */
export const AIRING_LINKS_KEY = 'airingLinks';

/** Al cerrar sesión no quedan links de avisos de la cuenta anterior. */
export async function clearAiringLinks(): Promise<void> {
  await browser.storage.session.remove(AIRING_LINKS_KEY);
}

export async function setAuth(auth: StoredAuth | undefined): Promise<void> {
  if (!auth) {
    await browser.storage.session.remove('auth');
    return;
  }
  if (!validAuth(auth)) throw new Error('Sesión de AniList inválida.');
  await browser.storage.session.set({ auth });
}

/**
 * Desconexión voluntaria desde el popup: ese id de sesión de la app no vuelve a
 * conectar la extensión. Solo una sesión nueva (iniciar sesión otra vez) la reconecta.
 * Se guarda en `local` para que dure aunque se cierre el navegador.
 */
export async function getBlockedSessions(): Promise<string[]> {
  const data = (await browser.storage.local.get(['blockedSessions', 'blockedSession'])) as {
    blockedSessions?: unknown;
    blockedSession?: unknown;
  };
  const list = Array.isArray(data.blockedSessions) ? data.blockedSessions.filter((s): s is string => typeof s === 'string') : [];
  // Formato de la segunda ronda (un solo id).
  if (typeof data.blockedSession === 'string' && !list.includes(data.blockedSession)) list.push(data.blockedSession);
  return list;
}

export async function isSessionBlocked(sessionId: string): Promise<boolean> {
  return (await getBlockedSessions()).includes(sessionId);
}

/**
 * Tercera revisión A3: "Desconectar" bloquea la sesión guardada y TODAS las que se
 * estaban vinculando. Un ingreso nuevo y autorizado (otro id) levanta los bloqueos.
 */
export async function blockSessions(sessionIds: (string | null | undefined)[]): Promise<void> {
  const ids = sessionIds.filter((s): s is string => typeof s === 'string' && s.length > 0);
  if (ids.length === 0) return;
  const next = [...new Set([...(await getBlockedSessions()), ...ids])].slice(-20);
  await browser.storage.local.set({ blockedSessions: next });
  await browser.storage.local.remove('blockedSession');
}

export async function clearBlockedSessions(): Promise<void> {
  await browser.storage.local.remove(['blockedSessions', 'blockedSession']);
}

/*
 * Quinta ronda A3: identificadores (sin credenciales) de una vinculación en curso o
 * fallida, incluida la sesión anterior que se suspendió (cambio A→B). Se conservan
 * mientras la transición admita un reintento, para que "Desconectar" los bloquee a
 * todos aunque ya no haya credencial guardada. Viven en `storage.session`.
 */
export async function getTransition(): Promise<string[]> {
  const { transition } = (await browser.storage.session.get('transition')) as { transition?: unknown };
  return Array.isArray(transition) ? transition.filter((s): s is string => typeof s === 'string') : [];
}

/**
 * Agrega ids a la transición. `verifying` es la sesión que se está verificando (o cuya
 * verificación falló): es la única que hace que el popup muestre "Verificando"; los
 * demás ids solo se conservan para que "Desconectar" los bloquee.
 */
export async function addTransition(ids: (string | null | undefined)[], verifying: string | null = null): Promise<void> {
  const add = ids.filter((s): s is string => typeof s === 'string' && s.length > 0);
  if (add.length > 0) {
    await browser.storage.session.set({ transition: [...new Set([...(await getTransition()), ...add])].slice(-20) });
  }
  if (verifying) await browser.storage.session.set({ transitionVerifying: verifying });
}

/** La sesión que se está verificando (o falló), o null. */
export async function getVerifyingSession(): Promise<string | null> {
  const { transitionVerifying } = (await browser.storage.session.get('transitionVerifying')) as { transitionVerifying?: unknown };
  return typeof transitionVerifying === 'string' ? transitionVerifying : null;
}

/** Quita esa sesión de la transición (null = toda). Si era la que se verificaba, deja de mostrarse "Verificando". */
export async function removeFromTransition(sessionId: string | null): Promise<void> {
  if (sessionId === null) return clearTransition();
  if ((await getVerifyingSession()) === sessionId) await browser.storage.session.remove('transitionVerifying');
  const next = (await getTransition()).filter((s) => s !== sessionId);
  if (next.length) await browser.storage.session.set({ transition: next });
  else await clearTransition();
}

export async function clearTransition(): Promise<void> {
  await browser.storage.session.remove(['transition', 'transitionVerifying']);
}

/**
 * Datos de versiones anteriores, sin dueño comprobable (y el token viejo en `local`):
 * se borran en vez de asignarlos a la próxima cuenta.
 */
export async function dropLegacyData(): Promise<void> {
  await browser.storage.local.remove(['auth', 'mappings', 'events', 'unmatched', 'done']);
}

// ---------------------------------------------------------------- datos por cuenta

interface ViewerShape {
  mappings: Record<string, Mapping>;
  events: TrackEvent[];
  unmatched: Record<string, Unmatched>;
  /** Episodios ya registrados (fuente:id), para no guardar dos veces. */
  done: string[];
  /** Episodios para reintentar cuando AniList vuelva, por doneKey. */
  retries: Record<string, PendingRetry>;
  /** Avisos de episodios nuevos: lista "Viendo" y qué ya se avisó (fase 7). */
  airing: StoredAiring;
  /** Apagaste los avisos (sin esto, están prendidos). */
  airingOff: boolean;
}

const keyOf = (viewerId: number, field: keyof ViewerShape) => `u${viewerId}:${field}`;

async function read<K extends keyof ViewerShape>(viewerId: number, field: K): Promise<ViewerShape[K] | undefined> {
  const key = keyOf(viewerId, field);
  const data = (await browser.storage.local.get(key)) as Record<string, ViewerShape[K] | undefined>;
  return data[key];
}

function update<K extends keyof ViewerShape>(
  viewerId: number,
  field: K,
  fn: (current: ViewerShape[K] | undefined) => ViewerShape[K],
): Promise<void> {
  const key = keyOf(viewerId, field);
  return withLock(`storage:${key}`, async () => {
    const data = (await browser.storage.local.get(key)) as Record<string, ViewerShape[K] | undefined>;
    await browser.storage.local.set({ [key]: fn(data[key]) });
  });
}

export async function getMapping(viewerId: number, key: string): Promise<Mapping | null> {
  return (await read(viewerId, 'mappings'))?.[key] ?? null;
}

export function setMapping(viewerId: number, key: string, mapping: Mapping): Promise<void> {
  return update(viewerId, 'mappings', (all) => ({ ...(all ?? {}), [key]: mapping }));
}

export async function getEvents(viewerId: number): Promise<TrackEvent[]> {
  return (await read(viewerId, 'events')) ?? [];
}

export function addEvent(viewerId: number, event: TrackEvent): Promise<void> {
  return update(viewerId, 'events', (events) => [event, ...(events ?? [])].slice(0, 30));
}

export async function isDone(viewerId: number, id: string): Promise<boolean> {
  return ((await read(viewerId, 'done')) ?? []).includes(id);
}

export function markDone(viewerId: number, id: string): Promise<void> {
  return update(viewerId, 'done', (done) => [id, ...(done ?? []).filter((d) => d !== id)].slice(0, 500));
}

export async function getUnmatched(viewerId: number): Promise<Unmatched[]> {
  return Object.values((await read(viewerId, 'unmatched')) ?? {}).sort((a, b) => b.at - a.at);
}

export async function getUnmatchedByKey(viewerId: number, key: string): Promise<Unmatched | null> {
  return (await read(viewerId, 'unmatched'))?.[key] ?? null;
}

export function putUnmatched(viewerId: number, item: Unmatched): Promise<void> {
  return update(viewerId, 'unmatched', (all) => {
    const next = { ...(all ?? {}), [item.key]: item };
    // Las 20 más recientes alcanzan.
    const kept = Object.values(next).sort((a, b) => b.at - a.at).slice(0, 20);
    return Object.fromEntries(kept.map((u) => [u.key, u]));
  });
}

export function removeUnmatched(viewerId: number, key: string): Promise<void> {
  return update(viewerId, 'unmatched', (all) => {
    const next = { ...(all ?? {}) };
    delete next[key];
    return next;
  });
}

export async function getRetries(viewerId: number): Promise<PendingRetry[]> {
  return Object.values((await read(viewerId, 'retries')) ?? {}).sort((a, b) => a.nextAt - b.nextAt);
}

export function putRetry(viewerId: number, item: PendingRetry): Promise<void> {
  return update(viewerId, 'retries', (all) => {
    const next = { ...(all ?? {}), [item.r.doneKey]: item };
    // Los 50 más recientes alcanzan.
    const kept = Object.values(next).sort((a, b) => b.at - a.at).slice(0, 50);
    return Object.fromEntries(kept.map((x) => [x.r.doneKey, x]));
  });
}

export function removeRetry(viewerId: number, doneKey: string): Promise<void> {
  return update(viewerId, 'retries', (all) => {
    const next = { ...(all ?? {}) };
    delete next[doneKey];
    return next;
  });
}

export const clearMappings = (viewerId: number) =>
  browser.storage.local.remove([keyOf(viewerId, 'mappings'), keyOf(viewerId, 'unmatched'), keyOf(viewerId, 'retries')]);

// ---------------------------------------------------------------- avisos de episodios nuevos

export interface StoredAiring extends AiredCheckState {
  /** Ids de la lista "Viendo" (CURRENT) y cuándo se leyeron (ms; 0 = nunca). */
  currentIds: number[];
  currentAt: number;
}

/** El estado de los avisos de esa cuenta, validado. */
export async function getAiring(viewerId: number): Promise<StoredAiring> {
  const raw = (await read(viewerId, 'airing')) as Partial<StoredAiring> | undefined;
  const ids = Array.isArray(raw?.currentIds) ? raw.currentIds.filter((id) => Number.isInteger(id) && id > 0) : [];
  const currentAt = typeof raw?.currentAt === 'number' && Number.isFinite(raw.currentAt) ? raw.currentAt : 0;
  return { ...parseAiredState(raw), currentIds: ids, currentAt };
}

export function setAiring(viewerId: number, airing: StoredAiring): Promise<void> {
  return update(viewerId, 'airing', () => airing);
}

/** Los avisos están prendidos para esa cuenta (por defecto, sí). */
export async function isAiringOn(viewerId: number): Promise<boolean> {
  return (await read(viewerId, 'airingOff')) !== true;
}

/**
 * Prende o apaga los avisos. Al prenderlos se empieza desde ahora: lo que salió mientras
 * estaban apagados no se avisa de golpe.
 */
export async function setAiringOn(viewerId: number, on: boolean, now = Date.now()): Promise<void> {
  const wasOn = await isAiringOn(viewerId);
  await update(viewerId, 'airingOff', () => !on);
  if (on && !wasOn) {
    const airing = await getAiring(viewerId);
    await setAiring(viewerId, { ...airing, lastCheckedAt: now });
  }
}
