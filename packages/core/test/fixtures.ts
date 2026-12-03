import type { Media, MediaListStatus, ProfileEntry, RecMedia } from '../src/index.ts';

let nextId = 1;
/** Lo que acepta `makeMedia`: campos de Media más atajos para el título. */
export type MediaOverrides = Partial<Media> & { romaji?: string; english?: string };

export function makeMedia(overrides: MediaOverrides = {}): Media {
  const { romaji, english, ...rest } = overrides;
  return {
    id: nextId++,
    title: { romaji: romaji ?? 'Anime', english: english ?? null, native: null, userPreferred: romaji ?? 'Anime' },
    synonyms: [],
    format: 'TV',
    status: 'FINISHED',
    episodes: 12,
    seasonYear: 2020,
    coverImage: { extraLarge: null, large: null, color: null },
    bannerImage: null,
    siteUrl: null,
    nextAiringEpisode: null,
    relations: { edges: [] },
    ...rest,
  };
}

export function makeRecMedia(overrides: Partial<RecMedia> & { romaji?: string } = {}): RecMedia {
  const { romaji, ...rest } = overrides;
  return {
    ...makeMedia({ romaji }),
    genres: [],
    averageScore: 75,
    isAdult: false,
    externalLinks: null,
    hasSpanishVoices: false,
    ...rest,
  };
}

let nextUpdated = 1;
export function makeEntry(
  status: MediaListStatus,
  media: Partial<RecMedia> & { romaji?: string } = {},
  extra: Partial<Omit<ProfileEntry, 'media' | 'status'>> = {},
): ProfileEntry {
  const m = makeRecMedia(media);
  return { mediaId: m.id, status, progress: status === 'COMPLETED' ? (m.episodes ?? 12) : 0, score: 0, updatedAt: nextUpdated++, media: m, ...extra };
}
