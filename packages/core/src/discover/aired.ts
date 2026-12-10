import { anilistRequest, type RequestOptions } from '../anilist/client.ts';
import { displayTitle } from '../episodes.ts';
import { anilistImage, fetchAiredPage } from './api.ts';
import { CURRENT_LIST_QUERY } from './queries.ts';
import {
  newAiredEpisodes,
  NOTIFIED_KEEP_DAYS,
  NOTIFY_MAX_AGE_DAYS,
  updateNotified,
  type AiredNotification,
  type NotifiedEntry,
} from './schedule.ts';
import type { AiringItem, ExternalLink } from './types.ts';

/*
 * "Qué episodios son nuevos" (spec §1 B y fase 8). Lo usan los avisos de la extensión y la
 * campanita "Novedades" de la app con el mismo criterio:
 *   - solo la lista "Viendo" (CURRENT), refrescada cada 6 h (`fetchCurrentMediaIds`);
 *   - UNA consulta por chequeo (`checkAiredEpisodes` → `fetchAiredPage`), por la cola de AniList;
 *   - sin repetir (ids avisados de los últimos 30 días), nunca de más de 3 días y con tope
 *     anti-ráfaga (`newAiredEpisodes`);
 *   - textos listos para mostrar (`describeAiredNotification`).
 * El estado (`AiredCheckState`) lo guarda cada app donde quiera; `parseAiredState` lo valida.
 */

const DAY_MS = 86_400_000;

/** Cada cuánto se chequea (la alarma de la extensión). */
export const AIRING_CHECK_MINUTES = 30;
/** Cada cuánto se vuelve a leer la lista "Viendo". */
export const CURRENT_REFRESH_MS = 6 * 60 * 60 * 1000;
/** Tope de ids avisados guardados (30 días de avisos sobran). */
const MAX_NOTIFIED = 2000;

// ---------------------------------------------------------------- lista "Viendo"

interface RawCurrentEntry {
  mediaId?: unknown;
  media?: { status?: unknown; endDate?: { year?: unknown; month?: unknown; day?: unknown } | null } | null;
}

/**
 * Los animes de "Viendo" que pueden tener episodios nuevos, sin repetir. Se descartan los
 * cancelados y los terminados hace más de `recentDays` días (un final recién emitido sí
 * cuenta). Si no se sabe cuándo terminó, se incluye.
 */
export function currentMediaIds(entries: readonly unknown[], now: number, recentDays: number = NOTIFY_MAX_AGE_DAYS): number[] {
  const ids = new Set<number>();
  for (const raw of entries) {
    const e = raw as RawCurrentEntry | null;
    if (!e || typeof e.mediaId !== 'number' || !Number.isInteger(e.mediaId) || e.mediaId <= 0) continue;
    const status = e.media?.status;
    if (status === 'CANCELLED') continue;
    if (status === 'FINISHED') {
      const end = e.media?.endDate;
      if (end && typeof end.year === 'number' && typeof end.month === 'number' && typeof end.day === 'number') {
        // Fecha de Japón sin hora: un día de margen.
        const endAt = Date.UTC(end.year, end.month - 1, end.day) + DAY_MS;
        if (endAt < now - recentDays * DAY_MS) continue;
      }
    }
    ids.add(e.mediaId);
  }
  return [...ids];
}

/** Lee la lista "Viendo" (una consulta liviana) y devuelve `currentMediaIds`. */
export async function fetchCurrentMediaIds(
  userId: number,
  token: string,
  opts: RequestOptions & { now?: number } = {},
): Promise<number[]> {
  const { now = Date.now(), ...request } = opts;
  const data = await anilistRequest<{ MediaListCollection: { lists: ({ entries: unknown[] | null } | null)[] | null } | null }>(
    CURRENT_LIST_QUERY,
    { userId },
    token,
    request,
  );
  const entries = (data.MediaListCollection?.lists ?? []).flatMap((l) => l?.entries ?? []);
  return currentMediaIds(entries, now);
}

// ---------------------------------------------------------------- ventana del chequeo

export interface AiredWindow {
  /** Desde (ms, excluido). */
  since: number;
  /** Hasta (ms, incluido). */
  now: number;
}

/**
 * Qué rango consultar: desde el último chequeo, pero nunca más atrás que `maxAgeDays`.
 * Sin chequeo previo, los últimos `maxAgeDays` días (la extensión arranca en "ahora" para
 * no avisar lo viejo; la campanita puede mostrarlos). null = no hay nada que consultar.
 */
export function airedCheckWindow(
  lastCheckedAt: number | null | undefined,
  now: number,
  maxAgeDays: number = NOTIFY_MAX_AGE_DAYS,
): AiredWindow | null {
  const oldest = now - maxAgeDays * DAY_MS;
  const since = typeof lastCheckedAt === 'number' && Number.isFinite(lastCheckedAt) ? Math.max(lastCheckedAt, oldest) : oldest;
  return since < now ? { since, now } : null;
}

/**
 * Hasta dónde quedó revisado. Si la consulta vino cortada (más de una página), sigue desde
 * el último episodio leído (un segundo antes, por si había otros a la misma hora; los
 * repetidos se descartan por id), así nada se pierde y sigue siendo una consulta por chequeo.
 */
export function airedCheckedUntil(window: AiredWindow, items: readonly AiringItem[], truncated: boolean): number {
  if (!truncated || items.length === 0) return window.now;
  const last = Math.max(...items.map((i) => i.airingAt));
  const until = (last - 1) * 1000;
  return until > window.since && until < window.now ? until : window.now;
}

// ---------------------------------------------------------------- estado y chequeo

export interface AiredCheckState {
  /** Último instante revisado (ms) o null si nunca se chequeó. */
  lastCheckedAt: number | null;
  /** `airingSchedule.id` ya avisados (últimos 30 días). */
  notified: NotifiedEntry[];
}

/** El estado guardado, validado (lo que no tiene la forma esperada se descarta). */
export function parseAiredState(raw: unknown): AiredCheckState {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const last = o.lastCheckedAt;
  const notified = Array.isArray(o.notified)
    ? o.notified
        .filter(
          (e): e is NotifiedEntry =>
            !!e &&
            typeof e === 'object' &&
            Number.isInteger((e as NotifiedEntry).id) &&
            typeof (e as NotifiedEntry).at === 'number' &&
            Number.isFinite((e as NotifiedEntry).at),
        )
        .map((e) => ({ id: e.id, at: e.at }))
        .slice(-MAX_NOTIFIED)
    : [];
  return { lastCheckedAt: typeof last === 'number' && Number.isFinite(last) ? last : null, notified };
}

export interface AiredCheckResult {
  /** Qué mostrar (null = nada nuevo). */
  notification: AiredNotification | null;
  /** Estado a guardar para el próximo chequeo. */
  state: AiredCheckState;
  /** Si se consultó AniList. */
  queried: boolean;
}

/**
 * Un chequeo completo: como mucho UNA consulta (por la cola de AniList), filtra lo ya
 * avisado y lo de más de `maxAgeDays` días, aplica el tope anti-ráfaga y devuelve el estado
 * nuevo. Si la consulta falla, lanza el error y el estado anterior sigue valiendo.
 */
export async function checkAiredEpisodes(
  mediaIds: readonly number[],
  state: AiredCheckState,
  token: string | null | undefined,
  opts: RequestOptions & { now?: number; maxAgeDays?: number; burstLimit?: number; keepDays?: number } = {},
): Promise<AiredCheckResult> {
  const { now = Date.now(), maxAgeDays, burstLimit, keepDays = NOTIFIED_KEEP_DAYS, ...request } = opts;
  const window = airedCheckWindow(state.lastCheckedAt, now, maxAgeDays);
  if (!window || mediaIds.length === 0) {
    return { notification: null, state: { lastCheckedAt: now, notified: updateNotified(state.notified, [], now, keepDays) }, queried: false };
  }
  const { items, truncated } = await fetchAiredPage([...mediaIds], window.since, window.now, token, request);
  const result = newAiredEpisodes(items, { now, notified: state.notified.map((e) => e.id), maxAgeDays, burstLimit });
  return {
    notification: result.notification,
    state: {
      lastCheckedAt: airedCheckedUntil(window, items, truncated),
      notified: updateNotified(state.notified, result.markNotified, now, keepDays).slice(-MAX_NOTIFIED),
    },
    queried: true,
  };
}

// ---------------------------------------------------------------- textos

/** Un link https de Crunchyroll (o un subdominio), sin puerto ni credenciales; si no, null. */
export function safeCrunchyrollUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  try {
    const url = new URL(raw);
    const host = url.hostname.toLowerCase();
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
    if (host !== 'crunchyroll.com' && !host.endsWith('.crunchyroll.com')) return null;
    return url.href;
  } catch {
    return null;
  }
}

/** El link de Crunchyroll del anime (https, dominio de Crunchyroll, activo), o null. */
export function crunchyrollLink(links: readonly ExternalLink[] | null | undefined): string | null {
  for (const link of links ?? []) {
    if (link.site !== 'Crunchyroll' || link.isDisabled) continue;
    const url = safeCrunchyrollUrl(link.url);
    if (url) return url;
  }
  return null;
}

export interface AiredMessage {
  /** "Salió el ep 7 de Dandadan" o "Salieron 8 episodios de 5 animes". */
  title: string;
  /** "Salió en Japón." (o los animes del resumen). */
  message: string;
  /** Ficha a abrir (`#/anime/{id}`); null en un resumen de varios animes. */
  animeId: number | null;
  /** Portada (solo AniList, https) o null. */
  cover: string | null;
  /** "Ver en Crunchyroll", si hay link. */
  crunchyrollUrl: string | null;
  /** Ids de `airingSchedule` incluidos. */
  scheduleIds: number[];
}

const MAX_TITLE = 60;
const short = (s: string) => (s.length > MAX_TITLE ? `${s.slice(0, MAX_TITLE - 1).trimEnd()}…` : s);
const nameOf = (item: AiringItem) => short(displayTitle(item.media));

/** El aviso de un episodio. */
export function describeAiredEpisode(item: AiringItem): AiredMessage {
  return {
    title: `Salió el ep ${item.episode} de ${nameOf(item)}`,
    message: 'Salió en Japón.',
    animeId: item.media.id,
    cover: anilistImage(item.media.coverImage?.large),
    crunchyrollUrl: crunchyrollLink(item.media.externalLinks),
    scheduleIds: [item.id],
  };
}

/** "Dandadan, Frieren y 3 más". */
function listNames(items: readonly AiringItem[], max = 2): string {
  const names = [...new Set(items.map(nameOf))];
  if (names.length <= max + 1) return names.length > 1 ? `${names.slice(0, -1).join(', ')} y ${names.at(-1)}` : (names[0] ?? '');
  return `${names.slice(0, max).join(', ')} y ${names.length - max} más`;
}

/**
 * Los avisos a mostrar: uno por episodio, o uno solo si hubo ráfaga ("Salieron 8 episodios
 * de 5 animes"). Si el resumen es de un solo anime, abre su ficha.
 */
export function describeAiredNotification(notification: AiredNotification | null): AiredMessage[] {
  if (!notification) return [];
  if (notification.kind === 'episodes') return notification.items.map(describeAiredEpisode);
  const { episodes, animes, items } = notification;
  const single = animes === 1 ? items[0] : undefined;
  return [
    {
      title: `Salieron ${episodes} episodios de ${animes} ${animes === 1 ? 'anime' : 'animes'}`,
      message: `${listNames(items)}. Salieron en Japón.`,
      animeId: single ? single.media.id : null,
      cover: anilistImage(single?.media.coverImage?.large),
      crunchyrollUrl: single ? crunchyrollLink(single.media.externalLinks) : null,
      scheduleIds: items.map((i) => i.id),
    },
  ];
}
