import type { Media } from '../src/index.ts';

let nextId = 1;
export function makeMedia(overrides: Partial<Media> & { romaji?: string; english?: string } = {}): Media {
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
