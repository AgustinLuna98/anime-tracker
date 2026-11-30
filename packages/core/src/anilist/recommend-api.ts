import { AniListError, anilistRequest } from './client.ts';
import { saveEntry, type ListProgress } from './api.ts';
import { PROFILE_QUERY, RECOMMENDATIONS_QUERY, SPANISH_VOICES_QUERY, genreRowsQuery } from './queries.ts';
import type { MediaListStatus, ProfileEntry, RecMedia } from './types.ts';

type RawRecMedia = Omit<RecMedia, 'genres' | 'hasSpanishVoices' | 'externalLinks' | 'isAdult' | 'averageScore'> & {
  genres?: string[] | null;
  averageScore?: number | null;
  isAdult?: boolean | null;
  externalLinks?: { site: string; url: string }[] | null;
};

export function toRecMedia(raw: RawRecMedia): RecMedia {
  return {
    ...raw,
    genres: raw.genres ?? [],
    averageScore: raw.averageScore ?? null,
    isAdult: raw.isAdult ?? false,
    externalLinks: raw.externalLinks ?? null,
    hasSpanishVoices: false,
  };
}

export function isComplexityError(err: unknown): boolean {
  return err instanceof AniListError && /complexity/i.test(err.message);
}

/**
 * Corre `fn` con todos los ids; si AniList dice que es muy complejo, parte la lista en dos.
 * (La complejidad depende de `perPage`, así que `fn` tiene que pedir `perPage = ids.length`.)
 */
async function splitOnComplexity<T>(ids: number[], fn: (ids: number[]) => Promise<T[]>): Promise<T[]> {
  try {
    return await fn(ids);
  } catch (err) {
    if (!isComplexityError(err) || ids.length < 2) throw err;
    const half = Math.ceil(ids.length / 2);
    return [...(await splitOnComplexity(ids.slice(0, half), fn)), ...(await splitOnComplexity(ids.slice(half), fn))];
  }
}

interface RawProfileEntry {
  mediaId: number;
  status: MediaListStatus;
  progress: number | null;
  score: number | null;
  updatedAt: number;
  media: RawRecMedia;
}

/** Toda la lista del usuario (cualquier estado), con puntaje sobre 100. */
export async function fetchProfile(token: string, userId: number): Promise<ProfileEntry[]> {
  const data = await anilistRequest<{ MediaListCollection: { lists: { entries: RawProfileEntry[] }[] | null } | null }>(
    PROFILE_QUERY,
    { userId },
    token,
  );
  return (data.MediaListCollection?.lists ?? []).flatMap((list) =>
    list.entries.map((e) => ({
      mediaId: e.mediaId,
      status: e.status,
      progress: e.progress ?? 0,
      score: e.score ?? 0,
      updatedAt: e.updatedAt,
      media: toRecMedia(e.media),
    })),
  );
}

export interface SourcedRecommendation {
  sourceId: number;
  rating: number;
  media: RecMedia;
}

const RECS_PER_FAVORITE = 10;

async function requestRecommendations(token: string, ids: number[], recPerPage: number): Promise<SourcedRecommendation[]> {
  const data = await anilistRequest<{
    Page: {
      media: {
        id: number;
        recommendations: { nodes: { rating: number | null; mediaRecommendation: RawRecMedia | null }[] } | null;
      }[];
    };
  }>(RECOMMENDATIONS_QUERY, { ids, perPage: ids.length, recPerPage }, token);
  return data.Page.media.flatMap((m) =>
    (m.recommendations?.nodes ?? []).flatMap((n) =>
      n.mediaRecommendation ? [{ sourceId: m.id, rating: n.rating ?? 0, media: toRecMedia(n.mediaRecommendation) }] : [],
    ),
  );
}

async function recommendationsFor(token: string, ids: number[], recPerPage: number): Promise<SourcedRecommendation[]> {
  try {
    return await requestRecommendations(token, ids, recPerPage);
  } catch (err) {
    if (!isComplexityError(err)) throw err;
    if (ids.length > 1) {
      const half = Math.ceil(ids.length / 2);
      return [
        ...(await recommendationsFor(token, ids.slice(0, half), recPerPage)),
        ...(await recommendationsFor(token, ids.slice(half), recPerPage)),
      ];
    }
    if (recPerPage > 2) return recommendationsFor(token, ids, Math.floor(recPerPage / 2));
    throw err;
  }
}

/** Las recomendaciones "si te gustó X" de AniList para varios animes, en un pedido. */
export async function fetchRecommendationsFor(token: string, ids: number[]): Promise<SourcedRecommendation[]> {
  if (ids.length === 0) return [];
  return recommendationsFor(token, ids, RECS_PER_FAVORITE);
}

/** Los mejor puntuados de cada género, en un pedido con alias (o de a uno si es muy complejo). */
export async function fetchGenreRows(token: string, genres: string[], perGenre = 30): Promise<Record<string, RecMedia[]>> {
  if (genres.length === 0) return {};
  const request = async (chunk: string[]) => {
    const vars = Object.fromEntries(chunk.map((g, i) => [`g${i}`, g]));
    const data = await anilistRequest<Record<string, { media: RawRecMedia[] } | null>>(
      genreRowsQuery(chunk.length, perGenre),
      vars,
      token,
    );
    return chunk.map((g, i) => [g, (data[`g${i}`]?.media ?? []).map(toRecMedia)] as const);
  };
  let pairs: (readonly [string, RecMedia[]])[];
  try {
    pairs = await request(genres);
  } catch (err) {
    if (!isComplexityError(err) || genres.length < 2) throw err;
    pairs = [];
    for (const g of genres) pairs.push(...(await request([g])));
  }
  return Object.fromEntries(pairs);
}

const VOICES_CHUNK = 50;

/** Ids (de los pedidos) que tienen actores de voz en español en AniList. */
export async function fetchSpanishVoices(token: string, ids: number[]): Promise<Set<number>> {
  const found = new Set<number>();
  for (let i = 0; i < ids.length; i += VOICES_CHUNK) {
    const withVoices = await splitOnComplexity(ids.slice(i, i + VOICES_CHUNK), async (chunk) => {
      const data = await anilistRequest<{
        Page: { media: { id: number; characters: { edges: { voiceActors: { id: number }[] | null }[] } | null }[] };
      }>(SPANISH_VOICES_QUERY, { ids: chunk, perPage: chunk.length }, token);
      return data.Page.media
        .filter((m) => (m.characters?.edges ?? []).some((e) => (e.voiceActors ?? []).length > 0))
        .map((m) => m.id);
    });
    for (const id of withVoices) found.add(id);
  }
  return found;
}

/** "Quiero verlo": lo agrega a la lista como pendiente. */
export function addToPlanning(token: string, mediaId: number): Promise<ListProgress> {
  return saveEntry(token, { mediaId, status: 'PLANNING', progress: 0 });
}
