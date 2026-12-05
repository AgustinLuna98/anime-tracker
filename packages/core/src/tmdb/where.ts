import type { ExternalLink } from '../discover/types.ts';
import { fetchTmdbProviders, type TmdbCandidate, type TmdbRegionProviders } from './api.ts';
import {
  getCachedMatch,
  getCachedProviders,
  setTmdbMatch,
  setTmdbProviders,
  touchTmdbEntry,
  type TmdbCache,
  type TmdbMatchRecord,
} from './cache.ts';
import { isValidTmdbToken, TmdbError } from './client.ts';
import { findTmdbMatch, type TmdbAnimeQuery } from './match.ts';
import { mergeWatchSources, type TmdbWatchState, type WatchSources } from './sources.ts';

/*
 * "Dónde verlo" de punta a punta para la ficha (§4): caché → emparejamiento (2
 * búsquedas como mucho) → proveedores de AR (1 pedido). Como mucho 3 pedidos por
 * ficha. Cualquier problema con TMDB cae a AniList sin romper la ficha.
 */

export interface WhereToWatchInput {
  /** La primera temporada (ver tmdbRoot) y si es segura. */
  anime: TmdbAnimeQuery;
  certain: boolean;
  /** externalLinks de la ficha (respaldo y links directos). */
  anilistLinks: ExternalLink[];
  /** La extensión confirmó Crunchyroll con tu sesión. */
  crunchyrollConfirmed: boolean;
  /** Temporadas de TV en la cadena de AniList: con más de una se aclara "(la serie)". */
  seasons?: number;
  token: string | null;
  cache: TmdbCache;
  now?: number;
  signal?: AbortSignal;
}

export interface WhereToWatchResult {
  sources: WatchSources;
  /** El caché actualizado: la app lo guarda con serializeTmdbCache. */
  cache: TmdbCache;
  /** El emparejamiento usado (o null si no hay token o el formato no se busca). */
  match: TmdbMatchRecord | null;
  /** Si es ambiguo: los candidatos para "¿Es alguno de estos?". */
  candidates: TmdbCandidate[];
  /** TMDB respondió 401: mostrar "Token de TMDB inválido" en Ajustes. */
  tokenInvalid: boolean;
  /** Pedidos hechos a TMDB (para tests y diagnóstico). */
  requests: number;
}

export async function loadWhereToWatch(input: WhereToWatchInput, deps: { search?: typeof findTmdbMatch; providers?: typeof fetchTmdbProviders } = {}): Promise<WhereToWatchResult> {
  const now = input.now ?? Date.now();
  const find = deps.search ?? findTmdbMatch;
  const getProviders = deps.providers ?? fetchTmdbProviders;
  let cache = input.cache;
  let requests = 0;
  const fallback = (extra: Partial<WhereToWatchResult> = {}): WhereToWatchResult => ({
    sources: mergeWatchSources({ status: 'unavailable' }, input.anilistLinks, input.crunchyrollConfirmed),
    cache,
    match: null,
    candidates: [],
    tokenInvalid: false,
    requests,
    ...extra,
  });

  if (!isValidTmdbToken(input.token)) return fallback();
  const token = input.token;
  const id = input.anime.id;

  // 1. Emparejamiento.
  let match = getCachedMatch(cache, id, now);
  // Si quedó guardado como ambiguo de 1 solo candidato (p. ej. de una consulta sin certeza)
  // y ahora sí tenemos certeza de la raíz, re-evaluamos en vez de bloquear el auto-emparejamiento.
  if (match?.kind === 'ambiguous' && match.candidates.length === 1 && input.certain) {
    match = null;
  }
  try {
    if (!match) {
      const pick = await find(input.anime, token, { certain: input.certain, signal: input.signal, onSearch: () => requests++ });
      if (pick.kind === 'unsupported') return fallback();
      match =
        pick.kind === 'match'
          ? { kind: 'auto', mediaType: pick.candidate.mediaType, tmdbId: pick.candidate.id, name: pick.candidate.name, year: pick.candidate.year }
          : pick.kind === 'ambiguous'
            ? { kind: 'ambiguous', candidates: pick.candidates }
            : { kind: 'none' };
      // Si `certain` es false, un `ambiguous` puede deberse solo a falta de certeza en la cadena:
      // no lo persistimos por 14 días bajo el ID de la precuela para no bloquear cuando se abra la T1 real.
      if (input.certain || match.kind !== 'ambiguous') {
        cache = setTmdbMatch(cache, id, match, now);
      }
    } else {
      cache = touchTmdbEntry(cache, id, now);
    }
  } catch (err) {
    // Sin guardar "sin coincidencia": fue un problema de TMDB, no del anime.
    return fallback({ tokenInvalid: err instanceof TmdbError && err.code === 'auth' });
  }

  if (match.kind === 'none') return fallback({ match });
  if (match.kind === 'ambiguous') return fallback({ match, candidates: match.candidates });

  // 2. Proveedores de Argentina (24 h; mientras se renuevan se usan los anteriores).
  const cached = getCachedProviders(cache, id, now);
  let providers: TmdbRegionProviders | null;
  let tokenInvalid = false;
  if (cached && !cached.stale) providers = cached.data;
  else {
    try {
      requests++;
      providers = await getProviders(match.mediaType, match.tmdbId, token, 'AR', { signal: input.signal });
      cache = setTmdbProviders(cache, id, providers, now);
    } catch (err) {
      tokenInvalid = err instanceof TmdbError && err.code === 'auth';
      if (!cached) return fallback({ match, tokenInvalid });
      providers = cached.data;
    }
  }

  const state: TmdbWatchState = { status: 'matched', mediaType: match.mediaType, providers, seasons: input.seasons ?? null };
  return {
    sources: mergeWatchSources(state, input.anilistLinks, input.crunchyrollConfirmed),
    cache,
    match,
    candidates: [],
    tokenInvalid,
    requests,
  };
}

/** "¿Es alguno de estos?": el elegido se guarda como manual (para siempre, hasta "No es este"). */
export function chooseTmdbCandidate(cache: TmdbCache, anilistId: number, candidate: TmdbCandidate, now: number = Date.now()): TmdbCache {
  return setTmdbMatch(cache, anilistId, { kind: 'manual', mediaType: candidate.mediaType, tmdbId: candidate.id, name: candidate.name, year: candidate.year }, now);
}
