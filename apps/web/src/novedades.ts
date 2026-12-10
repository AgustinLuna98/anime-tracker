import {
  AIRING_CHECK_MINUTES,
  CURRENT_REFRESH_MS,
  NOTIFY_MAX_AGE_DAYS,
  airedCheckWindow,
  anilistImage,
  checkAiredEpisodes,
  currentMediaIds,
  describeAiredEpisode,
  describeAiredNotification,
  fetchCurrentMediaIds,
  newAiredEpisodes,
  parseAiredState,
  safeCrunchyrollUrl,
  updateNotified,
  weekRange,
  type AiredCheckState,
  type AiredNotification,
  type AiringItem,
  type MediaListEntry,
  type RequestOptions,
} from '@anime-tracker/core';
import type { QueryClient } from '@tanstack/react-query';
import { CALENDAR_TZ, readSeasonCache, type CalendarWeekResult } from './calendar.ts';

export const NOVEDADES_STORAGE_PREFIX = 'anime-tracker.novedades.v1.';
export const NOVEDADES_CHECK_INTERVAL_MS = AIRING_CHECK_MINUTES * 60 * 1000;
const DAY_MS = 86_400_000;
const EPISODE_RETENTION_DAYS = NOTIFY_MAX_AGE_DAYS;
const SEQUEL_RETENTION_DAYS = 30;
const MAX_NOVEDADES_STORED = 40;
const MAX_SUMMARY_LENGTH = 200;

export type NovedadKind = 'episodio' | 'secuela';

interface NovedadBase {
  /** Identificador único estable (ej. `ep:12345` o `secuela:98765`). */
  id: string;
  kind: NovedadKind;
  /** Momento del aviso en ms (se ordena de más reciente a más antiguo). */
  createdAt: number;
  /** Ficha a abrir (`#/anime/{animeId}`). */
  animeId: number;
  title: string;
  subtitle: string;
  /** Portada validada (solo AniList HTTPS) o null. */
  cover: string | null;
  unread: boolean;
}

export interface NovedadEpisodio extends NovedadBase {
  kind: 'episodio';
  scheduleId: number;
  episode: number;
  crunchyrollUrl: string | null;
}

/**
 * Tipo `secuela` preparado para la fase 11 (spec 2026-12-09 §1.4: radar de secuelas).
 * Va mezclado con los episodios en la bandeja, ordenado por `createdAt`.
 */
export interface NovedadSecuela extends NovedadBase {
  kind: 'secuela';
  dateLabel: string | null;
  relationLabel?: string;
  /** Partes del titular para mostrar el título del anime en cursiva (`Anunciaron *X*`). */
  titleBefore?: string;
  titleEm?: string;
  titleAfter?: string;
}

export type NovedadItem = NovedadEpisodio | NovedadSecuela;

export interface NovedadesBurstSummary {
  title: string;
  message: string;
  createdAt: number;
}

export interface NovedadesState {
  version: 1;
  /** Estado compartido con el core (`lastCheckedAt` y `notified` de los últimos 30 días). */
  aired: AiredCheckState;
  /** Última vez que corrió el chequeo completo en la web (ms), para no consultar en cada render. */
  lastRunAt: number | null;
  /** Lista `CURRENT` cacheada por 6 h si `['watching', userId]` no estaba en memoria. */
  currentIds: number[];
  currentIdsAt: number | null;
  /** Novedades recientes (episodios y futuras secuelas), ordenadas por `createdAt` desc. */
  items: NovedadItem[];
  /** Resumen anti-ráfaga opcional del último lote (>3 episodios juntos). */
  burstSummary: NovedadesBurstSummary | null;
}

function storageKey(userId: number): string {
  return `${NOVEDADES_STORAGE_PREFIX}${userId}`;
}

export function emptyNovedadesState(): NovedadesState {
  return {
    version: 1,
    aired: { lastCheckedAt: null, notified: [] },
    lastRunAt: null,
    currentIds: [],
    currentIdsAt: null,
    items: [],
    burstSummary: null,
  };
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function isPositiveInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isSafeInteger(v) && v > 0;
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function isNonNegativeInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
}

function parseNovedadItem(raw: unknown): NovedadItem | null {
  if (!isPlainObject(raw)) return null;
  const kind = raw.kind;
  if (kind !== 'episodio' && kind !== 'secuela') return null;
  if (typeof raw.id !== 'string' || raw.id.length === 0 || raw.id.length > 100) return null;
  if (!isFiniteNumber(raw.createdAt) || !isPositiveInt(raw.animeId)) return null;
  if (typeof raw.title !== 'string' || typeof raw.subtitle !== 'string') return null;
  if (typeof raw.unread !== 'boolean') return null;

  const base: NovedadBase = {
    id: raw.id,
    kind,
    createdAt: raw.createdAt,
    animeId: raw.animeId,
    title: raw.title.slice(0, MAX_SUMMARY_LENGTH),
    subtitle: raw.subtitle.slice(0, MAX_SUMMARY_LENGTH),
    cover: anilistImage(raw.cover),
    unread: raw.unread,
  };

  if (kind === 'episodio') {
    if (!isPositiveInt(raw.scheduleId) || !isNonNegativeInt(raw.episode)) return null;
    return {
      ...base,
      kind: 'episodio',
      scheduleId: raw.scheduleId,
      episode: raw.episode,
      crunchyrollUrl: safeCrunchyrollUrl(raw.crunchyrollUrl),
    };
  }

  const dateLabel = raw.dateLabel === null || raw.dateLabel === undefined
    ? null
    : typeof raw.dateLabel === 'string'
      ? raw.dateLabel.slice(0, 60)
      : null;
  const relationLabel = typeof raw.relationLabel === 'string' ? raw.relationLabel.slice(0, 40) : undefined;
  const titleBefore = typeof raw.titleBefore === 'string' ? raw.titleBefore.slice(0, 60) : undefined;
  const titleEm = typeof raw.titleEm === 'string' ? raw.titleEm.slice(0, MAX_SUMMARY_LENGTH) : undefined;
  const titleAfter = typeof raw.titleAfter === 'string' ? raw.titleAfter.slice(0, 60) : undefined;
  return {
    ...base,
    kind: 'secuela',
    dateLabel,
    ...(relationLabel ? { relationLabel } : {}),
    ...(titleEm ? { titleBefore: titleBefore ?? '', titleEm, titleAfter: titleAfter ?? '' } : {}),
  };
}

function parseBurstSummary(raw: unknown): NovedadesBurstSummary | null {
  if (!isPlainObject(raw)) return null;
  if (typeof raw.title !== 'string' || typeof raw.message !== 'string' || !isFiniteNumber(raw.createdAt)) return null;
  return {
    title: raw.title.slice(0, MAX_SUMMARY_LENGTH),
    message: raw.message.slice(0, MAX_SUMMARY_LENGTH),
    createdAt: raw.createdAt,
  };
}

export function parseNovedadesState(raw: unknown, now = Date.now()): NovedadesState {
  if (!isPlainObject(raw)) return emptyNovedadesState();
  const aired = parseAiredState(raw.aired);
  const lastRunAt = isFiniteNumber(raw.lastRunAt) ? raw.lastRunAt : null;
  const currentIds = Array.isArray(raw.currentIds)
    ? [...new Set(raw.currentIds.filter(isPositiveInt))]
    : [];
  const currentIdsAt = isFiniteNumber(raw.currentIdsAt) ? raw.currentIdsAt : null;
  const rawItems = Array.isArray(raw.items) ? raw.items : [];
  const items = pruneAndSortNovedades(
    rawItems.map(parseNovedadItem).filter((i): i is NovedadItem => i !== null),
    now,
  );
  const summary = parseBurstSummary(raw.burstSummary);
  const burstSummary = summary && now - summary.createdAt <= EPISODE_RETENTION_DAYS * DAY_MS ? summary : null;

  return {
    version: 1,
    aired,
    lastRunAt,
    currentIds,
    currentIdsAt,
    items,
    burstSummary,
  };
}

export function readNovedadesState(userId: number, now = Date.now()): NovedadesState {
  try {
    const raw = localStorage.getItem(storageKey(userId));
    if (!raw) return emptyNovedadesState();
    return parseNovedadesState(JSON.parse(raw), now);
  } catch {
    return emptyNovedadesState();
  }
}

export function writeNovedadesState(userId: number, state: NovedadesState): void {
  const key = storageKey(userId);
  const copy: NovedadesState = {
    ...state,
    items: state.items.slice(0, MAX_NOVEDADES_STORED),
  };
  try {
    localStorage.setItem(key, JSON.stringify(copy));
  } catch {
    // Ante QuotaExceededError, intenta guardar solo los últimos 10 avisos y el estado mínimo.
    try {
      const compact: NovedadesState = { ...copy, items: copy.items.slice(0, 10), burstSummary: null };
      localStorage.setItem(key, JSON.stringify(compact));
    } catch {
      /* sin espacio en almacenamiento: seguimos sin persistir */
    }
  }
}

export function clearNovedadesCache(): void {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(NOVEDADES_STORAGE_PREFIX)) keys.push(k);
    }
    for (const k of keys) localStorage.removeItem(k);
  } catch {
    /* sin almacenamiento disponible */
  }
}

// ---------------------------------------------------------------- merge, lectura y conversión

export function pruneAndSortNovedades(items: readonly NovedadItem[], now: number): NovedadItem[] {
  const epLimit = now - EPISODE_RETENTION_DAYS * DAY_MS;
  const seqLimit = now - SEQUEL_RETENTION_DAYS * DAY_MS;
  const byId = new Map<string, NovedadItem>();
  for (const item of items) {
    const limit = item.kind === 'episodio' ? epLimit : seqLimit;
    if (item.createdAt < limit) continue;
    const prev = byId.get(item.id);
    if (!prev || item.createdAt > prev.createdAt) byId.set(item.id, item);
  }
  return [...byId.values()]
    .sort((a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id))
    .slice(0, MAX_NOVEDADES_STORED);
}

export function mergeNovedades(
  existing: readonly NovedadItem[],
  incoming: readonly NovedadItem[],
  now: number,
): NovedadItem[] {
  const byId = new Map<string, NovedadItem>();
  for (const item of existing) byId.set(item.id, item);
  for (const item of incoming) {
    if (!byId.has(item.id)) byId.set(item.id, item);
  }
  return pruneAndSortNovedades([...byId.values()], now);
}

export function markAllNovedadesRead(state: NovedadesState): NovedadesState {
  if (!state.items.some((i) => i.unread)) return state;
  return {
    ...state,
    items: state.items.map((i) => (i.unread ? { ...i, unread: false } : i)),
  };
}

export function countUnreadNovedades(items: readonly NovedadItem[]): number {
  let count = 0;
  for (const item of items) if (item.unread) count += 1;
  return count;
}

/** Agrega novedades (por ejemplo, avisos `secuela` del radar) al estado y caché de la campanita. */
export function appendNovedades(
  userId: number,
  queryClient: QueryClient,
  incoming: readonly NovedadItem[],
  now = Date.now(),
): NovedadesState {
  const prev = queryClient.getQueryData<NovedadesState>(['novedades', userId]) ?? readNovedadesState(userId, now);
  if (incoming.length === 0) return prev;
  const next: NovedadesState = {
    ...prev,
    items: mergeNovedades(prev.items, incoming, now),
  };
  writeNovedadesState(userId, next);
  queryClient.setQueryData(['novedades', userId], next);
  return next;
}

/** Convierte un `AiringItem` recién emitido en una novedad `episodio` usando `describeAiredEpisode`. */
export function airingToNovedad(item: AiringItem): NovedadEpisodio {
  const desc = describeAiredEpisode(item);
  return {
    id: `ep:${item.id}`,
    kind: 'episodio',
    createdAt: item.airingAt * 1000,
    animeId: item.media.id,
    scheduleId: item.id,
    episode: item.episode,
    title: desc.title,
    subtitle: desc.message,
    cover: anilistImage(desc.cover),
    crunchyrollUrl: desc.crunchyrollUrl,
    unread: true,
  };
}

function buildBurstSummary(notification: AiredNotification | null, now: number): NovedadesBurstSummary | null {
  if (!notification || notification.kind !== 'summary') return null;
  const msg = describeAiredNotification(notification)[0];
  if (!msg) return null;
  return { title: msg.title, message: msg.message, createdAt: now };
}

// ---------------------------------------------------------------- compartición con Watching y Calendario

/** Extrae solo los animes en estado CURRENT de la caché de `['watching', userId]`. */
export function currentIdsFromWatchingCache(
  entries: readonly MediaListEntry[] | undefined,
  now: number,
): number[] | null {
  if (!entries) return null;
  const currentOnly = entries.filter((e) => e.status === 'CURRENT');
  return currentMediaIds(currentOnly, now);
}

/**
 * Si el Calendario ya tiene en caché (React Query o `localStorage`) los episodios de la semana
 * que cubre completamente `[window.since, window.now]` para todos los `currentIds`, reutiliza
 * esos ítems y evita una consulta extra a AniList.
 */
export function findCalendarItemsForWindow(
  queryClient: QueryClient,
  userId: number,
  currentIds: readonly number[],
  window: { since: number; now: number },
): AiringItem[] | null {
  if (currentIds.length === 0) return [];
  const currentSet = new Set(currentIds);
  const week = weekRange(new Date(window.now), CALENDAR_TZ, 0);
  const weekStartMs = week.start * 1000;
  const weekEndMs = week.end * 1000;
  // Solo sirve si la ventana completa cae dentro de la semana actual (sin cruzar a la anterior)
  if (window.since < weekStartMs || window.now > weekEndMs) return null;
  const weekKey = week.days[0];
  if (!weekKey) return null;

  // 1. Revisar query activa del Calendario "Lo que sigo" en React Query
  const followingEntries = queryClient.getQueriesData<CalendarWeekResult>({
    queryKey: ['calendar', userId, 'following', weekKey],
  });
  for (const [key, data] of followingEntries) {
    if (!data || data.truncated) continue;
    const idsPart = typeof key[4] === 'string' ? key[4] : '';
    const covered = new Set(idsPart.split(',').map(Number).filter(Boolean));
    const coversAll = currentIds.every((id) => covered.has(id));
    if (coversAll && data.cachedAt >= window.now - NOVEDADES_CHECK_INTERVAL_MS) {
      return data.items.filter(
        (it) => currentSet.has(it.media.id) && it.airingAt * 1000 > window.since && it.airingAt * 1000 <= window.now,
      );
    }
  }

  // 2. Revisar caché local de "Toda la temporada" del Calendario si es fresca (< 30 min)
  const season = readSeasonCache(userId, weekKey, window.now);
  if (season && !season.truncated && window.now - season.cachedAt < NOVEDADES_CHECK_INTERVAL_MS) {
    return season.items.filter(
      (it) => currentSet.has(it.media.id) && it.airingAt * 1000 > window.since && it.airingAt * 1000 <= window.now,
    );
  }

  return null;
}

export interface SyncNovedadesResult {
  state: NovedadesState;
  queried: boolean;
  reusedCalendar: boolean;
}

/**
 * Sincroniza los episodios recién emitidos para la campanita:
 * - Respeta el intervalo mínimo de 30 min (salvo `force: true`).
 * - Reutiliza `['watching', userId]` (solo `CURRENT`) o los IDs cacheados por 6 h antes de consultar `fetchCurrentMediaIds`.
 * - Reutiliza datos del Calendario si cubren la ventana; si no, hace 1 sola consulta vía `checkAiredEpisodes`.
 */
export async function syncNovedades(
  userId: number,
  token: string,
  queryClient: QueryClient,
  opts: RequestOptions & { force?: boolean; now?: number } = {},
): Promise<SyncNovedadesResult> {
  const { force = false, now = Date.now(), signal } = opts;
  const prev = readNovedadesState(userId, now);

  if (!force && prev.lastRunAt !== null && now - prev.lastRunAt < NOVEDADES_CHECK_INTERVAL_MS) {
    return { state: prev, queried: false, reusedCalendar: false };
  }

  // 1. Obtener lista CURRENT sin duplicar pedidos
  const watchingData = queryClient.getQueryData<MediaListEntry[]>(['watching', userId]);
  let currentIds = currentIdsFromWatchingCache(watchingData, now);
  let currentIdsAt = prev.currentIdsAt;

  if (currentIds !== null) {
    currentIdsAt = now;
  } else if (!force && prev.currentIdsAt !== null && now - prev.currentIdsAt < CURRENT_REFRESH_MS) {
    currentIds = prev.currentIds;
  } else {
    currentIds = await fetchCurrentMediaIds(userId, token, { signal, now });
    currentIdsAt = now;
  }

  if (currentIds.length === 0) {
    const next: NovedadesState = {
      ...prev,
      lastRunAt: now,
      currentIds: [],
      currentIdsAt,
      aired: {
        lastCheckedAt: now,
        notified: updateNotified(prev.aired.notified, [], now),
      },
      items: pruneAndSortNovedades(prev.items, now),
    };
    writeNovedadesState(userId, next);
    return { state: next, queried: false, reusedCalendar: false };
  }

  // 2. Intentar reusar datos frescos del Calendario
  const window = airedCheckWindow(prev.aired.lastCheckedAt, now);
  if (window && !force) {
    const calendarItems = findCalendarItemsForWindow(queryClient, userId, currentIds, window);
    if (calendarItems !== null) {
      const evaluated = newAiredEpisodes(calendarItems, {
        now,
        notified: prev.aired.notified.map((e) => e.id),
      });
      const incoming = (evaluated.notification?.items ?? []).map(airingToNovedad);
      const next: NovedadesState = {
        ...prev,
        lastRunAt: now,
        currentIds,
        currentIdsAt,
        aired: {
          lastCheckedAt: now,
          notified: updateNotified(prev.aired.notified, evaluated.markNotified, now),
        },
        items: mergeNovedades(prev.items, incoming, now),
        burstSummary: buildBurstSummary(evaluated.notification, now) ?? prev.burstSummary,
      };
      writeNovedadesState(userId, next);
      return { state: next, queried: false, reusedCalendar: true };
    }
  }

  // 3. Una sola consulta liviana a AniList a través del core de fase 7
  const checked = await checkAiredEpisodes(currentIds, prev.aired, token, { now, signal });
  const incoming = (checked.notification?.items ?? []).map(airingToNovedad);
  const next: NovedadesState = {
    ...prev,
    lastRunAt: now,
    currentIds,
    currentIdsAt,
    aired: checked.state,
    items: mergeNovedades(prev.items, incoming, now),
    burstSummary: buildBurstSummary(checked.notification, now) ?? prev.burstSummary,
  };
  writeNovedadesState(userId, next);
  return { state: next, queried: checked.queried, reusedCalendar: false };
}

// ---------------------------------------------------------------- formato de fecha relativo

export function formatNovedadTime(createdAt: number, now = Date.now()): string {
  const diffMs = Math.max(0, now - createdAt);
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return 'Recién';
  if (mins < 60) return `Hace ${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `Hace ${hours} h`;
  const days = Math.floor(hours / 24);
  return days === 1 ? 'Hace 1 día' : `Hace ${days} días`;
}
