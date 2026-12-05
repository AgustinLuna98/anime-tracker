import { TMDB_IMAGE_BASE, TmdbError, tmdbRequest } from './client.ts';

/*
 * Consultas a TMDB (§4.2 y §4.3): búsqueda de series y películas, y proveedores por
 * región (datos de JustWatch). Todo se normaliza y valida acá: la app no usa la
 * respuesta cruda.
 */

export type TmdbMediaType = 'tv' | 'movie';

export interface TmdbCandidate {
  mediaType: TmdbMediaType;
  id: number;
  name: string;
  originalName: string;
  originalLanguage: string | null;
  genreIds: number[];
  /** Año del primer episodio o del estreno. */
  year: number | null;
  posterUrl: string | null;
}

export interface TmdbProvider {
  id: number;
  name: string;
  logoUrl: string | null;
  priority: number;
}

/** Proveedores de una región: `link` es la página de TMDB con los proveedores. */
export interface TmdbRegionProviders {
  link: string | null;
  flatrate: TmdbProvider[];
  free: TmdbProvider[];
  ads: TmdbProvider[];
  rent: TmdbProvider[];
  buy: TmdbProvider[];
}

interface RawResult {
  id?: unknown;
  name?: unknown;
  title?: unknown;
  original_name?: unknown;
  original_title?: unknown;
  original_language?: unknown;
  genre_ids?: unknown;
  first_air_date?: unknown;
  release_date?: unknown;
  poster_path?: unknown;
}

const IMAGE_PATH = /^\/[A-Za-z0-9_-]{1,100}\.(?:jpg|jpeg|png|svg|webp)$/;
const TMDB_IMAGE_PATHNAME = /^\/t\/p\/(?:w92|w185|w342)\/[A-Za-z0-9_-]{1,100}\.(?:jpg|jpeg|png|svg|webp)$/;

/** URL de imagen de TMDB solo si el path tiene la forma esperada. */
export function tmdbImageUrl(path: unknown, size: 'w92' | 'w185' | 'w342'): string | null {
  return typeof path === 'string' && IMAGE_PATH.test(path) ? `${TMDB_IMAGE_BASE}${size}${path}` : null;
}

/** Valida una URL completa de imagen de TMDB (`https://image.tmdb.org/t/p/<size>/<archivo>`), sin traversal ni query. */
export function isValidTmdbImageUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string' || raw.length > 300 || /[\s\\]/.test(raw)) return false;
  // Rechaza segmentos relativos antes de que new URL() los colapse.
  if (raw.includes('..') || /%2e/i.test(raw)) return false;
  try {
    const url = new URL(raw);
    return (
      url.protocol === 'https:' &&
      url.hostname === 'image.tmdb.org' &&
      !url.port &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      TMDB_IMAGE_PATHNAME.test(url.pathname)
    );
  } catch {
    return false;
  }
}

const str = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, 300) : '');

function yearOf(date: unknown): number | null {
  const m = typeof date === 'string' ? /^(\d{4})-\d{2}-\d{2}$/.exec(date) : null;
  return m ? Number(m[1]) : null;
}

function toCandidate(raw: RawResult, mediaType: TmdbMediaType): TmdbCandidate | null {
  if (typeof raw?.id !== 'number' || !Number.isInteger(raw.id) || raw.id <= 0) return null;
  const name = str(mediaType === 'tv' ? raw.name : raw.title);
  const originalName = str(mediaType === 'tv' ? raw.original_name : raw.original_title);
  if (!name && !originalName) return null;
  return {
    mediaType,
    id: raw.id,
    name: name || originalName,
    originalName: originalName || name,
    originalLanguage: typeof raw.original_language === 'string' ? raw.original_language : null,
    genreIds: Array.isArray(raw.genre_ids) ? raw.genre_ids.filter((g): g is number => Number.isInteger(g)) : [],
    year: yearOf(mediaType === 'tv' ? raw.first_air_date : raw.release_date),
    posterUrl: tmdbImageUrl(raw.poster_path, 'w185'),
  };
}

/** Busca series (`tv`) o películas (`movie`), en castellano de Argentina, sin contenido adulto. */
export async function searchTmdb(
  mediaType: TmdbMediaType,
  query: string,
  year: number | null,
  token: string,
  opts: { signal?: AbortSignal } = {},
): Promise<TmdbCandidate[]> {
  const q = query.trim().slice(0, 200);
  if (q.length < 2) return [];
  const data = await tmdbRequest<{ results?: unknown }>(
    `/search/${mediaType}`,
    {
      query: q,
      language: 'es-AR',
      include_adult: false,
      page: 1,
      ...(year ? (mediaType === 'tv' ? { first_air_date_year: year } : { primary_release_year: year }) : {}),
    },
    token,
    opts,
  );
  if (!Array.isArray(data?.results)) throw new TmdbError('TMDB devolvió una búsqueda que no se entiende.', 'bad-response');
  return data.results
    .slice(0, 20)
    .map((r) => toCandidate(r as RawResult, mediaType))
    .filter((c): c is TmdbCandidate => c !== null);
}

/** "Probar" en Ajustes: true si TMDB acepta el token, false si responde 401. */
export async function testTmdbToken(token: string, opts: { signal?: AbortSignal } = {}): Promise<boolean> {
  try {
    await tmdbRequest('/authentication', {}, token, opts);
    return true;
  } catch (err) {
    if (err instanceof TmdbError && (err.code === 'auth' || err.code === 'no-token')) return false;
    throw err;
  }
}

function toProviders(raw: unknown): TmdbProvider[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<number>();
  const out: TmdbProvider[] = [];
  for (const p of raw as { provider_id?: unknown; provider_name?: unknown; logo_path?: unknown; display_priority?: unknown }[]) {
    if (typeof p?.provider_id !== 'number' || !Number.isInteger(p.provider_id) || seen.has(p.provider_id)) continue;
    const name = str(p.provider_name);
    if (!name) continue;
    seen.add(p.provider_id);
    out.push({
      id: p.provider_id,
      name,
      logoUrl: tmdbImageUrl(p.logo_path, 'w92'),
      priority: typeof p.display_priority === 'number' ? p.display_priority : 999,
    });
  }
  return out.sort((a, b) => a.priority - b.priority);
}

export function tmdbLink(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length > 500 || /[\s\\]/.test(raw)) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.port || url.username || url.password) return null;
    const host = url.hostname.toLowerCase();
    return host === 'www.themoviedb.org' || host === 'themoviedb.org' ? url.toString() : null;
  } catch {
    return null;
  }
}

/**
 * Dónde se puede ver en una región (por defecto Argentina), según JustWatch. Devuelve
 * null si TMDB no tiene datos para esa región. Proveedores de la serie entera, no por
 * temporada (§4.2.6).
 */
export async function fetchTmdbProviders(
  mediaType: TmdbMediaType,
  id: number,
  token: string,
  region = 'AR',
  opts: { signal?: AbortSignal } = {},
): Promise<TmdbRegionProviders | null> {
  if (!Number.isInteger(id) || id <= 0 || !/^[A-Z]{2}$/.test(region)) throw new TmdbError('Consulta de proveedores inválida.', 'bad-response');
  const data = await tmdbRequest<{ results?: unknown }>(`/${mediaType}/${id}/watch/providers`, {}, token, opts);
  const results = data?.results;
  if (!results || typeof results !== 'object') throw new TmdbError('TMDB devolvió proveedores que no se entienden.', 'bad-response');
  // Map: la respuesta es externa; una región como "__proto__" no encuentra nada heredado.
  const byRegion = new Map(Object.entries(results as Record<string, unknown>));
  const r = byRegion.get(region) as Record<string, unknown> | undefined;
  if (!r || typeof r !== 'object') return null;
  const out: TmdbRegionProviders = {
    link: tmdbLink(r.link),
    flatrate: toProviders(r.flatrate),
    free: toProviders(r.free),
    ads: toProviders(r.ads),
    rent: toProviders(r.rent),
    buy: toProviders(r.buy),
  };
  const empty = !out.flatrate.length && !out.free.length && !out.ads.length && !out.rent.length && !out.buy.length;
  return empty ? null : out;
}
