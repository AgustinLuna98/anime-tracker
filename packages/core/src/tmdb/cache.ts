import type { TmdbCandidate, TmdbMediaType, TmdbProvider, TmdbRegionProviders } from './api.ts';
import { TMDB_IMAGE_BASE } from './client.ts';

/*
 * Caché de TMDB (§4.4), pensado para localStorage (`anime-tracker.tmdb.v1`), por anime
 * de AniList (el de la primera temporada). Lógica pura: la app lee y escribe el texto.
 * El token no se guarda acá; cambiarlo o quitarlo no borra emparejamientos.
 */

export const TMDB_CACHE_KEY = 'anime-tracker.tmdb.v1';
export const TMDB_TOKEN_STORAGE_KEY = 'anime-tracker.tmdb-token';
export const TMDB_CACHE_LIMIT = 500;

const DAY = 86_400_000;
export const TMDB_TTL = {
  auto: 90 * DAY,
  none: 14 * DAY,
  ambiguous: 14 * DAY,
  providers: DAY,
} as const;

export type TmdbMatchRecord =
  | { kind: 'manual' | 'auto'; mediaType: TmdbMediaType; tmdbId: number; name: string; year: number | null }
  | { kind: 'none' }
  | { kind: 'ambiguous'; candidates: TmdbCandidate[] };

export interface TmdbCacheEntry {
  match: TmdbMatchRecord;
  matchedAt: number;
  providers?: { data: TmdbRegionProviders | null; fetchedAt: number };
  /** Para borrar los menos usados al pasar el tope. */
  usedAt: number;
}

/** En memoria es un Map: las claves vienen del almacenamiento y no pueden pisar nada heredado. */
export type TmdbCache = Map<number, TmdbCacheEntry>;

// ---------------------------------------------------------------- validación al leer

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isId = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v > 0;
const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const isType = (v: unknown): v is TmdbMediaType => v === 'tv' || v === 'movie';
const text = (v: unknown, max = 300) => (typeof v === 'string' ? v.slice(0, max) : null);
const tmdbImage = (v: unknown) => (typeof v === 'string' && v.startsWith(TMDB_IMAGE_BASE) && v.length < 300 ? v : null);

function readCandidate(v: unknown): TmdbCandidate | null {
  if (!isObj(v) || !isType(v.mediaType) || !isId(v.id)) return null;
  const name = text(v.name);
  if (!name) return null;
  return {
    mediaType: v.mediaType,
    id: v.id,
    name,
    originalName: text(v.originalName) ?? name,
    originalLanguage: text(v.originalLanguage, 10),
    genreIds: Array.isArray(v.genreIds) ? v.genreIds.filter((g): g is number => Number.isInteger(g)).slice(0, 20) : [],
    year: typeof v.year === 'number' && Number.isInteger(v.year) ? v.year : null,
    posterUrl: tmdbImage(v.posterUrl),
  };
}

function readMatch(v: unknown): TmdbMatchRecord | null {
  if (!isObj(v)) return null;
  if (v.kind === 'none') return { kind: 'none' };
  if (v.kind === 'ambiguous') {
    const candidates = Array.isArray(v.candidates) ? v.candidates.map(readCandidate).filter((c): c is TmdbCandidate => !!c).slice(0, 3) : [];
    return candidates.length ? { kind: 'ambiguous', candidates } : null;
  }
  if ((v.kind === 'manual' || v.kind === 'auto') && isType(v.mediaType) && isId(v.tmdbId)) {
    return {
      kind: v.kind,
      mediaType: v.mediaType,
      tmdbId: v.tmdbId,
      name: text(v.name) ?? '',
      year: typeof v.year === 'number' && Number.isInteger(v.year) ? v.year : null,
    };
  }
  return null;
}

function readProviderList(v: unknown): TmdbProvider[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((p): p is Record<string, unknown> => isObj(p) && isId(p.id) && typeof p.name === 'string')
    .slice(0, 50)
    .map((p) => ({ id: p.id as number, name: (p.name as string).slice(0, 100), logoUrl: tmdbImage(p.logoUrl), priority: typeof p.priority === 'number' ? p.priority : 999 }));
}

function readProviders(v: unknown): TmdbCacheEntry['providers'] | undefined {
  if (!isObj(v) || !isTime(v.fetchedAt)) return undefined;
  if (v.data === null) return { data: null, fetchedAt: v.fetchedAt };
  if (!isObj(v.data)) return undefined;
  const d = v.data;
  const link = typeof d.link === 'string' && d.link.startsWith('https://www.themoviedb.org/') && d.link.length < 500 ? d.link : null;
  return {
    fetchedAt: v.fetchedAt,
    data: {
      link,
      flatrate: readProviderList(d.flatrate),
      free: readProviderList(d.free),
      ads: readProviderList(d.ads),
      rent: readProviderList(d.rent),
      buy: readProviderList(d.buy),
    },
  };
}

/** Lee el caché guardado; lo que no tenga la forma esperada se descarta. */
export function parseTmdbCache(raw: string | null | undefined): TmdbCache {
  const cache: TmdbCache = new Map();
  if (!raw || raw.length > 5_000_000) return cache;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return cache;
  }
  if (!isObj(data) || data.v !== 1 || !Array.isArray(data.entries)) return cache;
  for (const item of data.entries.slice(0, TMDB_CACHE_LIMIT * 2)) {
    if (!Array.isArray(item) || !isId(item[0]) || !isObj(item[1])) continue;
    const e = item[1];
    const match = readMatch(e.match);
    if (!match || !isTime(e.matchedAt) || !isTime(e.usedAt)) continue;
    const providers = readProviders(e.providers);
    cache.set(item[0], { match, matchedAt: e.matchedAt, usedAt: e.usedAt, ...(providers ? { providers } : {}) });
  }
  return cache;
}

/** El texto para guardar, con los `TMDB_CACHE_LIMIT` más usados. */
export function serializeTmdbCache(cache: TmdbCache): string {
  const entries = [...cache.entries()].sort((a, b) => b[1].usedAt - a[1].usedAt).slice(0, TMDB_CACHE_LIMIT);
  return JSON.stringify({ v: 1, entries });
}

// ---------------------------------------------------------------- consultas y cambios

/** El emparejamiento guardado si sigue vigente: manual para siempre, automático 90 días, sin coincidencia o ambiguo 14. */
export function getCachedMatch(cache: TmdbCache, anilistId: number, now: number = Date.now()): TmdbMatchRecord | null {
  const e = cache.get(anilistId);
  if (!e) return null;
  const age = now - e.matchedAt;
  const ttl = e.match.kind === 'manual' ? Infinity : TMDB_TTL[e.match.kind];
  return age <= ttl ? e.match : null;
}

/** Proveedores guardados; `stale` si pasaron 24 h (se muestran mientras se renuevan). */
export function getCachedProviders(
  cache: TmdbCache,
  anilistId: number,
  now: number = Date.now(),
): { data: TmdbRegionProviders | null; stale: boolean } | null {
  const p = cache.get(anilistId)?.providers;
  return p ? { data: p.data, stale: now - p.fetchedAt > TMDB_TTL.providers } : null;
}

const copy = (cache: TmdbCache) => new Map(cache);

export function setTmdbMatch(cache: TmdbCache, anilistId: number, match: TmdbMatchRecord, now: number = Date.now()): TmdbCache {
  const next = copy(cache);
  const prev = next.get(anilistId);
  const sameTarget =
    prev && 'tmdbId' in prev.match && 'tmdbId' in match && prev.match.tmdbId === match.tmdbId && prev.match.mediaType === match.mediaType;
  next.set(anilistId, {
    match,
    matchedAt: now,
    usedAt: now,
    // Los proveedores solo sirven si sigue siendo la misma serie de TMDB.
    ...(sameTarget && prev?.providers ? { providers: prev.providers } : {}),
  });
  return next;
}

export function setTmdbProviders(cache: TmdbCache, anilistId: number, data: TmdbRegionProviders | null, now: number = Date.now()): TmdbCache {
  const prev = cache.get(anilistId);
  if (!prev) return cache;
  const next = copy(cache);
  next.set(anilistId, { ...prev, providers: { data, fetchedAt: now }, usedAt: now });
  return next;
}

/** Marca el uso (para el tope de entradas). */
export function touchTmdbEntry(cache: TmdbCache, anilistId: number, now: number = Date.now()): TmdbCache {
  const prev = cache.get(anilistId);
  if (!prev) return cache;
  const next = copy(cache);
  next.set(anilistId, { ...prev, usedAt: now });
  return next;
}

/** "No es este": borra el emparejamiento para elegir de nuevo. */
export function forgetTmdbMatch(cache: TmdbCache, anilistId: number): TmdbCache {
  if (!cache.has(anilistId)) return cache;
  const next = copy(cache);
  next.delete(anilistId);
  return next;
}
