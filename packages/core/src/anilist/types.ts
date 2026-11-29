export type MediaListStatus =
  | 'CURRENT'
  | 'PLANNING'
  | 'COMPLETED'
  | 'DROPPED'
  | 'PAUSED'
  | 'REPEATING';

export interface MediaTitle {
  romaji: string | null;
  english: string | null;
  native: string | null;
  userPreferred: string | null;
}

export interface StreamingEpisode {
  title: string | null;
  thumbnail: string | null;
  url: string | null;
  site: string | null;
}

export interface RelationEdge {
  relationType: string;
  node: { id: number; format: string | null; type: string | null };
}

export interface NextAiringEpisode {
  episode: number;
  airingAt: number;
  timeUntilAiring: number;
}

export interface Media {
  id: number;
  title: MediaTitle;
  synonyms?: string[] | null;
  format: string | null;
  status: string | null;
  episodes: number | null;
  season?: string | null;
  seasonYear: number | null;
  coverImage: { extraLarge: string | null; large: string | null; color: string | null };
  bannerImage: string | null;
  siteUrl: string | null;
  nextAiringEpisode: NextAiringEpisode | null;
  streamingEpisodes?: StreamingEpisode[] | null;
  relations?: { edges: RelationEdge[] } | null;
}

export interface MediaListEntry {
  id: number;
  mediaId: number;
  status: MediaListStatus;
  progress: number;
  updatedAt: number;
  media: Media;
}

export interface Viewer {
  id: number;
  name: string;
  avatar: { medium: string | null } | null;
}
