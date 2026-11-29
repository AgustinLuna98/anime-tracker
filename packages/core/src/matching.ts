import type { Media } from './anilist/types.ts';

export function normalizeTitle(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function bigrams(value: string): Map<string, number> {
  const s = value.replace(/ /g, '');
  const map = new Map<string, number>();
  for (let i = 0; i < s.length - 1; i++) {
    const g = s.slice(i, i + 2);
    map.set(g, (map.get(g) ?? 0) + 1);
  }
  return map;
}

/** Coeficiente de Dice sobre bigramas: 1 = iguales, 0 = nada en común. */
export function similarity(a: string, b: string): number {
  const na = normalizeTitle(a);
  const nb = normalizeTitle(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  const ga = bigrams(na);
  const gb = bigrams(nb);
  let total = 0;
  for (const n of ga.values()) total += n;
  for (const n of gb.values()) total += n;
  if (total === 0) return 0;
  let overlap = 0;
  for (const [g, n] of ga) overlap += Math.min(n, gb.get(g) ?? 0);
  return (2 * overlap) / total;
}

export function mediaTitles(media: Pick<Media, 'title' | 'synonyms'>): string[] {
  const { romaji, english, native, userPreferred } = media.title;
  return [romaji, english, native, userPreferred, ...(media.synonyms ?? [])].filter(
    (t): t is string => !!t,
  );
}

export function titleScore(query: string, media: Pick<Media, 'title' | 'synonyms'>): number {
  return Math.max(0, ...mediaTitles(media).map((t) => similarity(query, t)));
}

const SERIES_FORMATS = new Set(['TV', 'TV_SHORT', 'ONA']);

export interface ScoredMedia {
  media: Media;
  score: number;
}

/**
 * Elige el mejor resultado de búsqueda para un título de Netflix. El puntaje
 * es la similitud del título, con un pequeño ajuste por formato (serie vs película)
 * y por el orden que devolvió AniList.
 */
export function rankCandidates(query: string, candidates: Media[], isMovie: boolean): ScoredMedia[] {
  return candidates
    .map((media, index) => {
      let score = titleScore(query, media);
      const format = media.format ?? '';
      if (isMovie) score += format === 'MOVIE' ? 0.05 : -0.05;
      else if (SERIES_FORMATS.has(format)) score += 0.05;
      else score -= 0.1;
      score -= index * 0.01;
      return { media, score: Math.max(0, Math.min(1, score)) };
    })
    .sort((a, b) => b.score - a.score);
}

/** Umbral a partir del cual preseleccionamos la coincidencia en la revisión. */
export const AUTO_SELECT_SCORE = 0.6;
/** Por debajo de esto descartamos el resultado (probablemente no es anime). */
export const MIN_MATCH_SCORE = 0.35;
