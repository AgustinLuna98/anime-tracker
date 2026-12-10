import {
  addToPlanning,
  anilistImage,
  applyRadarScan,
  describeRadarNotice,
  emptyRadarCache,
  hideRadarItem,
  isRadarScanDue,
  parseRadarCache,
  radarCacheKey,
  radarColor,
  removeRadarItem,
  saveRadarPartial,
  scanRadar,
  unhideRadarItem,
  type RadarCache,
  type RadarItem,
  type RadarNotice,
  type RadarRelation,
  type RequestOptions,
} from '@anime-tracker/core';
import type { QueryClient } from '@tanstack/react-query';
import { appendNovedades, type NovedadSecuela } from './novedades.ts';
import { markPlannedInRecs } from './recsSync.ts';

export const RADAR_STORAGE_PREFIX = 'anime-tracker.radar.v1.';
export const RADAR_OWNED_PREFIX = 'anime-tracker.radar-owned.v1.';
/** Vigencia de los IDs de la lista completa reusados desde `fetchProfile` (spec §1.2: 12 h). */
export const RADAR_OWNED_TTL_MS = 12 * 60 * 60 * 1000;

export const radarQueryKey = (userId: number) => ['radar', userId] as const;
const ownedQueryKey = (userId: number) => ['radar-owned', userId] as const;

interface OwnedIdsSnapshot {
  ids: number[];
  at: number;
}

function isPositiveInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isSafeInteger(v) && v > 0;
}

/**
 * Validación defensiva de un ítem del radar (cubre portada con allowlist AniList HTTPS,
 * IDs enteros positivos y color seguro, tanto al leer caché como al recibir datos de red).
 */
export function sanitizeRadarItem(item: RadarItem): RadarItem | null {
  if (!isPositiveInt(item.id) || !isPositiveInt(item.source?.id)) return null;
  if (typeof item.title !== 'string' || typeof item.source.title !== 'string') return null;
  const nextEp =
    item.nextAiringEpisode &&
    isPositiveInt(item.nextAiringEpisode.episode) &&
    typeof item.nextAiringEpisode.airingAt === 'number' &&
    Number.isFinite(item.nextAiringEpisode.airingAt)
      ? { episode: item.nextAiringEpisode.episode, airingAt: item.nextAiringEpisode.airingAt }
      : null;

  return {
    ...item,
    cover: anilistImage(item.cover),
    color: radarColor(item.color),
    nextAiringEpisode: item.status === 'en-emision' ? nextEp : null,
  };
}

function sanitizeRadarCache(cache: RadarCache): RadarCache {
  const items = cache.items.map(sanitizeRadarItem).filter((i): i is RadarItem => i !== null);
  const ocultos = [...new Set(cache.ocultos.filter(isPositiveInt))];
  const vistos: RadarCache['vistos'] = {};
  for (const [k, seen] of Object.entries(cache.vistos)) {
    const id = Number(k);
    if (isPositiveInt(id)) vistos[id] = seen;
  }
  const pendiente = cache.pendiente
    ? {
        ...cache.pendiente,
        items: cache.pendiente.items.map(sanitizeRadarItem).filter((i): i is RadarItem => i !== null),
      }
    : null;
  return { escaneadoEn: cache.escaneadoEn, items, vistos, ocultos, pendiente };
}

export function readRadarCache(userId: number): RadarCache {
  try {
    const raw = localStorage.getItem(radarCacheKey(userId));
    if (!raw) return emptyRadarCache();
    const parsed = parseRadarCache(JSON.parse(raw));
    return parsed ? sanitizeRadarCache(parsed) : emptyRadarCache();
  } catch {
    return emptyRadarCache();
  }
}

export function writeRadarCache(userId: number, cache: RadarCache): void {
  const key = radarCacheKey(userId);
  const clean = sanitizeRadarCache(cache);
  try {
    localStorage.setItem(key, JSON.stringify(clean));
  } catch {
    // Ante QuotaExceededError, reintenta sin el escaneo parcial pendiente.
    try {
      const compact: RadarCache = { ...clean, pendiente: null };
      localStorage.setItem(key, JSON.stringify(compact));
    } catch {
      /* sin lugar en localStorage: seguimos en memoria */
    }
  }
}

export function clearRadarCache(): void {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && (k.startsWith(RADAR_STORAGE_PREFIX) || k.startsWith(RADAR_OWNED_PREFIX))) keys.push(k);
    }
    for (const k of keys) localStorage.removeItem(k);
  } catch {
    /* sin almacenamiento disponible */
  }
}

// ---------------------------------------------------------------- compartición de IDs con fetchProfile

function ownedStorageKey(userId: number): string {
  return `${RADAR_OWNED_PREFIX}${userId}`;
}

/** Guarda los IDs de la lista completa obtenidos por `fetchProfile` para ahorrar la consulta A. */
export function saveOwnedIdsForRadar(
  queryClient: QueryClient,
  userId: number,
  ids: Iterable<number>,
  now = Date.now(),
): void {
  const unique = [...new Set([...ids].filter(isPositiveInt))];
  const snapshot: OwnedIdsSnapshot = { ids: unique, at: now };
  queryClient.setQueryData(ownedQueryKey(userId), snapshot);
  try {
    localStorage.setItem(ownedStorageKey(userId), JSON.stringify(snapshot));
  } catch {
    /* sin lugar: igual queda en React Query */
  }
}

/** Devuelve los IDs de la lista completa si tienen menos de 12 h, o null si hay que consultar A. */
export function readOwnedIdsForRadar(
  queryClient: QueryClient,
  userId: number,
  now = Date.now(),
): number[] | null {
  const inMemory = queryClient.getQueryData<OwnedIdsSnapshot>(ownedQueryKey(userId));
  if (inMemory && now - inMemory.at < RADAR_OWNED_TTL_MS) return inMemory.ids;
  try {
    const raw = localStorage.getItem(ownedStorageKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OwnedIdsSnapshot> | null;
    if (!parsed || typeof parsed.at !== 'number' || !Number.isFinite(parsed.at) || !Array.isArray(parsed.ids)) {
      return null;
    }
    if (now - parsed.at >= RADAR_OWNED_TTL_MS) return null;
    const ids = [...new Set(parsed.ids.filter(isPositiveInt))];
    queryClient.setQueryData(ownedQueryKey(userId), { ids, at: parsed.at });
    return ids;
  } catch {
    return null;
  }
}

export function addOwnedIdForRadar(
  queryClient: QueryClient,
  userId: number,
  mediaId: number,
  now = Date.now(),
): void {
  if (!isPositiveInt(mediaId)) return;
  const current = readOwnedIdsForRadar(queryClient, userId, now);
  if (!current || current.includes(mediaId)) return;
  saveOwnedIdsForRadar(queryClient, userId, [...current, mediaId], now);
}

// ---------------------------------------------------------------- mutaciones locales de caché

export function hideInRadar(queryClient: QueryClient, userId: number, mediaId: number): RadarCache {
  const prev = queryClient.getQueryData<RadarCache>(radarQueryKey(userId)) ?? readRadarCache(userId);
  const next = hideRadarItem(prev, mediaId);
  writeRadarCache(userId, next);
  queryClient.setQueryData(radarQueryKey(userId), next);
  return next;
}

export function unhideInRadar(queryClient: QueryClient, userId: number, mediaId: number): RadarCache {
  const prev = queryClient.getQueryData<RadarCache>(radarQueryKey(userId)) ?? readRadarCache(userId);
  const next = unhideRadarItem(prev, mediaId);
  writeRadarCache(userId, next);
  queryClient.setQueryData(radarQueryKey(userId), next);
  return next;
}

/** Saca un anime del radar y lo registra como ya presente en la lista (al agregar a Pendientes o guardar). */
export function removeFromRadarAndMarkOwned(
  queryClient: QueryClient,
  userId: number,
  mediaId: number,
  now = Date.now(),
): RadarCache {
  addOwnedIdForRadar(queryClient, userId, mediaId, now);
  const prev = queryClient.getQueryData<RadarCache>(radarQueryKey(userId)) ?? readRadarCache(userId);
  if (!prev.items.some((i) => i.id === mediaId) && !prev.pendiente?.items.some((i) => i.id === mediaId)) {
    return prev;
  }
  const next = removeRadarItem(prev, mediaId);
  writeRadarCache(userId, next);
  queryClient.setQueryData(radarQueryKey(userId), next);
  return next;
}

/** Agrega la secuela a Pendientes (PLANNING) en AniList y la saca del radar en el momento. */
export async function planFromRadar(
  token: string,
  userId: number,
  mediaId: number,
  queryClient: QueryClient,
  now = Date.now(),
): Promise<RadarCache> {
  if (!isPositiveInt(mediaId)) throw new Error('Anime inválido.');
  await addToPlanning(token, mediaId);
  const next = removeFromRadarAndMarkOwned(queryClient, userId, mediaId, now);
  markPlannedInRecs(userId, mediaId);
  void queryClient.invalidateQueries({ queryKey: ['watching'] });
  void queryClient.invalidateQueries({ queryKey: ['completed'] });
  void queryClient.invalidateQueries({ queryKey: ['discover-home'] });
  void queryClient.invalidateQueries({ queryKey: ['discover-search'] });
  void queryClient.invalidateQueries({ queryKey: ['media-detail', userId, mediaId] });
  return next;
}

// ---------------------------------------------------------------- avisos para la campanita

function relationBadgeLabel(relation: RadarRelation): string {
  if (relation === 'SIDE_STORY') return 'Historia paralela';
  if (relation === 'SPIN_OFF') return 'Spin-off';
  return 'Secuela';
}

/** Convierte un `RadarNotice` del core en un ítem `secuela` listo para la campanita de Novedades. */
export function radarNoticeToNovedad(notice: RadarNotice, now = notice.at): NovedadSecuela | null {
  if (!isPositiveInt(notice.item.id)) return null;
  const desc = describeRadarNotice(notice, now);
  if (!desc) return null;
  return {
    id: `secuela:${desc.animeId}:${desc.etapa}`,
    kind: 'secuela',
    createdAt: desc.at,
    animeId: desc.animeId,
    title: `${desc.before}${desc.title}${desc.after}`,
    titleBefore: desc.before,
    titleEm: desc.title,
    titleAfter: desc.after,
    subtitle: desc.subtitle,
    cover: anilistImage(desc.cover),
    dateLabel: desc.date,
    relationLabel: relationBadgeLabel(notice.item.relation),
    unread: true,
  };
}

// ---------------------------------------------------------------- escaneo 24 h / manual

export interface RunRadarScanResult {
  cache: RadarCache;
  notices: RadarNotice[];
  done: boolean;
  scanned: boolean;
  requests: number;
}

const inflightScans = new Map<number, Promise<RunRadarScanResult>>();

/**
 * Ejecuta el escaneo del radar (respeta intervalo de 24 h salvo `force: true`):
 * - Reusa los IDs de `fetchProfile` si tienen < 12 h para ahorrar la consulta A.
 * - Si no entra en el presupuesto de pedidos, guarda el parcial y sigue en la próxima apertura.
 * - Al terminar, aplica `applyRadarScan` y suma los avisos nuevos a la campanita `Novedades`.
 */
export function runRadarScan(
  userId: number,
  token: string,
  queryClient: QueryClient,
  opts: RequestOptions & { force?: boolean; now?: number } = {},
): Promise<RunRadarScanResult> {
  const existing = inflightScans.get(userId);
  if (existing) return existing;

  const task = executeRadarScan(userId, token, queryClient, opts).finally(() => {
    if (inflightScans.get(userId) === task) inflightScans.delete(userId);
  });
  inflightScans.set(userId, task);
  return task;
}

async function executeRadarScan(
  userId: number,
  token: string,
  queryClient: QueryClient,
  opts: RequestOptions & { force?: boolean; now?: number },
): Promise<RunRadarScanResult> {
  const { force = false, now = Date.now(), signal } = opts;
  const prev = queryClient.getQueryData<RadarCache>(radarQueryKey(userId)) ?? readRadarCache(userId);

  if (!force && !isRadarScanDue(prev, now)) {
    return { cache: prev, notices: [], done: true, scanned: false, requests: 0 };
  }

  const owned = readOwnedIdsForRadar(queryClient, userId, now);
  const res = await scanRadar(token, userId, {
    owned,
    partial: prev.pendiente ?? null,
    now,
    signal,
  });

  if (signal?.aborted) {
    return { cache: prev, notices: [], done: false, scanned: false, requests: res.requests };
  }

  // Releer el estado más reciente por si el usuario ocultó o agregó algo mientras escaneaba.
  const latest = queryClient.getQueryData<RadarCache>(radarQueryKey(userId)) ?? readRadarCache(userId);

  if (!res.done) {
    const cleanPartial = {
      ...res.partial,
      items: res.partial.items.map(sanitizeRadarItem).filter((i): i is RadarItem => i !== null),
    };
    const next = saveRadarPartial(latest, cleanPartial);
    writeRadarCache(userId, next);
    queryClient.setQueryData(radarQueryKey(userId), next);
    return { cache: next, notices: [], done: false, scanned: true, requests: res.requests };
  }

  const cleanItems = res.items.map(sanitizeRadarItem).filter((i): i is RadarItem => i !== null);
  const applied = applyRadarScan(latest, cleanItems, now);
  writeRadarCache(userId, applied.cache);
  queryClient.setQueryData(radarQueryKey(userId), applied.cache);

  if (applied.notices.length > 0) {
    const novedades = applied.notices
      .map((n) => radarNoticeToNovedad(n, now))
      .filter((n): n is NovedadSecuela => n !== null);
    if (novedades.length > 0) {
      appendNovedades(userId, queryClient, novedades, now);
    }
  }

  return {
    cache: applied.cache,
    notices: applied.notices,
    done: true,
    scanned: true,
    requests: res.requests,
  };
}
