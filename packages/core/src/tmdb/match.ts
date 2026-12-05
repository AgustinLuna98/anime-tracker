import type { MediaTitle } from '../anilist/types.ts';
import type { SeasonChain } from '../discover/media.ts';
import type { RelationNode } from '../discover/types.ts';
import { normalizeTitle, similarity } from '../matching.ts';
import { searchTmdb, type TmdbCandidate, type TmdbMediaType } from './api.ts';

/*
 * Emparejar AniList con TMDB (§4.2). TMDB junta todas las temporadas en una serie y
 * AniList las separa, así que se empareja la primera temporada de la cadena. Un
 * candidato solo vale si es japonés, de Animación, del mismo año (±1) y con el título
 * parecido (≥ 0,85) o igual al nativo. Si hay dudas no se elige solo.
 */

export const TMDB_ANIMATION_GENRE = 16;
export const TMDB_TITLE_MIN = 0.85;
/** Ventaja que el mejor candidato le tiene que sacar al segundo para elegirlo solo. */
export const TMDB_CLEAR_MARGIN = 0.1;

/** Lo que se necesita del anime de AniList para buscarlo. */
export interface TmdbAnimeQuery {
  /** Id de AniList (de la primera temporada). */
  id: number;
  title: MediaTitle;
  format: string | null;
  /** Año de inicio. */
  year: number | null;
}

export interface TmdbMatchScore {
  /** Pasa todas las reglas. */
  ok: boolean;
  score: number;
  /** Mejor similitud de título. */
  title: number;
  nativeExact: boolean;
  yearDiff: number | null;
  /** Por qué no pasa: idioma, genero, titulo, año. */
  failed: ('idioma' | 'genero' | 'titulo' | 'año')[];
}

export type TmdbPick =
  | { kind: 'match'; candidate: TmdbCandidate; score: number }
  /** Hasta 3 candidatos para que elija el usuario ("¿Es alguno de estos?"). */
  | { kind: 'ambiguous'; candidates: TmdbCandidate[] }
  | { kind: 'none' }
  /** OVA, especiales, música: no se buscan en TMDB. */
  | { kind: 'unsupported' };

/** `tv` para TV/TV_SHORT/ONA, `movie` para películas, null para lo demás. */
export function tmdbMediaType(format: string | null | undefined): TmdbMediaType | null {
  if (format === 'MOVIE') return 'movie';
  if (format === 'TV' || format === 'TV_SHORT' || format === 'ONA') return 'tv';
  return null;
}

export function scoreTmdbMatch(anime: TmdbAnimeQuery, candidate: TmdbCandidate): TmdbMatchScore {
  const failed: TmdbMatchScore['failed'] = [];
  if (candidate.originalLanguage !== 'ja') failed.push('idioma');
  if (!candidate.genreIds.includes(TMDB_ANIMATION_GENRE)) failed.push('genero');

  const ours = [anime.title.romaji, anime.title.english, anime.title.native, anime.title.userPreferred].filter(
    (t): t is string => !!t && normalizeTitle(t).length > 0,
  );
  const theirs = [candidate.name, candidate.originalName].filter((t) => normalizeTitle(t).length > 0);
  let title = 0;
  for (const a of ours) for (const b of theirs) title = Math.max(title, similarity(a, b));
  const native = anime.title.native ? normalizeTitle(anime.title.native) : '';
  const nativeExact = native.length > 0 && native === normalizeTitle(candidate.originalName);
  if (title < TMDB_TITLE_MIN && !nativeExact) failed.push('titulo');

  let yearDiff: number | null = null;
  if (anime.year !== null) {
    if (candidate.year === null) failed.push('año');
    else {
      yearDiff = Math.abs(candidate.year - anime.year);
      if (yearDiff > 1) failed.push('año');
    }
  }
  const score = Math.max(title, nativeExact ? 1 : 0) + (yearDiff === 0 ? 0.05 : 0);
  return { ok: failed.length === 0, score, title, nativeExact, yearDiff, failed };
}

/**
 * Elige solo si es seguro: un único candidato que pasa todo, o el mejor con ventaja
 * clara. `certain: false` (la primera temporada no es segura) nunca elige solo.
 */
export function pickTmdbMatch(anime: TmdbAnimeQuery, candidates: TmdbCandidate[], opts: { certain?: boolean } = {}): TmdbPick {
  const seen = new Set<string>();
  const passing = candidates
    .filter((c) => {
      const key = `${c.mediaType}:${c.id}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((c) => ({ c, s: scoreTmdbMatch(anime, c) }))
    .filter((x) => x.s.ok)
    .sort((a, b) => b.s.score - a.s.score);
  if (passing.length === 0) return { kind: 'none' };
  const [best, second] = passing;
  const clear = !second || best!.s.score - second.s.score >= TMDB_CLEAR_MARGIN;
  if (clear && opts.certain !== false) return { kind: 'match', candidate: best!.c, score: best!.s.score };
  return { kind: 'ambiguous', candidates: passing.slice(0, 3).map((x) => x.c) };
}

/**
 * La primera temporada de la cadena, para buscarla en TMDB. Si la cadena no llega al
 * principio (o no hay cadena y el anime tiene precuela), no es segura.
 */
export function tmdbRoot(
  chain: Pick<SeasonChain, 'items' | 'pendingIds'> | null,
  fallback: RelationNode & { hasPrequel?: boolean },
): { anime: TmdbAnimeQuery; certain: boolean } {
  const toQuery = (n: RelationNode): TmdbAnimeQuery => ({ id: n.id, title: n.title, format: n.format, year: n.seasonYear });
  const first = chain?.items[0];
  if (first) return { anime: toQuery(first), certain: !chain.pendingIds.includes(first.id) };
  return { anime: toQuery(fallback), certain: !fallback.hasPrequel };
}

/**
 * Busca el anime en TMDB con 2 consultas como mucho: primero el título en inglés (con
 * el año) y, si no hay uno seguro, el romaji sin año.
 */
export async function findTmdbMatch(
  anime: TmdbAnimeQuery,
  token: string,
  opts: { certain?: boolean; signal?: AbortSignal; onSearch?: () => void } = {},
): Promise<TmdbPick> {
  const mediaType = tmdbMediaType(anime.format);
  if (!mediaType) return { kind: 'unsupported' };
  const english = anime.title.english?.trim() || null;
  const romaji = anime.title.romaji?.trim() || null;
  const first = english ?? romaji;
  if (!first) return { kind: 'none' };

  opts.onSearch?.();
  const found = await searchTmdb(mediaType, first, anime.year, token, { signal: opts.signal });
  let pick = pickTmdbMatch(anime, found, opts);
  if (pick.kind === 'match') return pick;

  const second = romaji ?? first;
  opts.onSearch?.();
  const more = await searchTmdb(mediaType, second, null, token, { signal: opts.signal });
  pick = pickTmdbMatch(anime, [...found, ...more], opts);
  return pick;
}
