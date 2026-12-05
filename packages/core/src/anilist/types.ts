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
  /** Emisiones con su número (solo en fetchMediaWithEpisodes): ubican un episodio por la fecha. */
  airingSchedule?: { nodes: { episode: number; airingAt: number }[] } | null;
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

/** Un anime con lo que hace falta para recomendar. */
export interface RecMedia extends Media {
  genres: string[];
  averageScore: number | null;
  isAdult: boolean;
  externalLinks: { site: string; url: string }[] | null;
  /** AniList tiene actores de voz en español (se completa con fetchSpanishVoices). */
  hasSpanishVoices: boolean;
}

/** Una entrada de la lista completa, para armar el perfil de gustos. */
export interface ProfileEntry {
  mediaId: number;
  status: MediaListStatus;
  progress: number;
  /** Puntaje propio sobre 100; 0 = sin puntaje. */
  score: number;
  updatedAt: number;
  media: RecMedia;
}
