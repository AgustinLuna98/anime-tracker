import type { MediaListStatus, MediaTitle, NextAiringEpisode, StreamingEpisode } from '../anilist/types.ts';

/*
 * Tipos de la Etapa 3 (spec 2026-12-03-mejoras-design, §2, §3 y §7): búsqueda,
 * Descubrir, ficha y calendario. Todo llega de AniList por la cola de core.
 */

export type MediaSeason = 'WINTER' | 'SPRING' | 'SUMMER' | 'FALL';

/** Tu entrada en la lista para ese anime (solo si consultás con token). */
export interface ListEntryState {
  status: MediaListStatus;
  progress: number;
}

/** Lo que hace falta para una tarjeta de búsqueda o de Descubrir. */
export interface MediaCard {
  id: number;
  title: MediaTitle;
  format: string | null;
  status: string | null;
  episodes: number | null;
  season: MediaSeason | null;
  seasonYear: number | null;
  coverImage: { extraLarge: string | null; large: string | null; color: string | null };
  averageScore: number | null;
  genres: string[];
  isAdult: boolean;
  siteUrl: string | null;
  nextAiringEpisode: NextAiringEpisode | null;
  /** null si no está en tu lista o si se consultó sin sesión. */
  mediaListEntry: ListEntryState | null;
}

/** Un nodo de relación (temporada, película, manga…). */
export interface RelationNode {
  id: number;
  type: string | null;
  format: string | null;
  title: MediaTitle;
  season: MediaSeason | null;
  seasonYear: number | null;
  status: string | null;
  episodes: number | null;
  coverImage: { large: string | null } | null;
  siteUrl: string | null;
  mediaListEntry: ListEntryState | null;
}

export interface RelationEdgeFull {
  relationType: string;
  node: RelationNode;
}

/** Un nodo con sus propias relaciones (para seguir la cadena de temporadas). */
export interface ChainMedia extends RelationNode {
  relations?: { edges: RelationEdgeFull[] } | null;
}

export type ExternalLinkType = 'STREAMING' | 'INFO' | 'SOCIAL';

export interface ExternalLink {
  site: string;
  url: string;
  type: ExternalLinkType | null;
  language: string | null;
  notes: string | null;
  isDisabled: boolean;
  color: string | null;
  icon: string | null;
}

/** La ficha completa de un anime. */
export interface MediaDetail extends MediaCard {
  type: string | null;
  bannerImage: string | null;
  /** Sinopsis ya saneada: solo <br>, <i> y <b>, sin atributos (ver sanitizeSynopsis). */
  synopsis: string;
  studios: string[];
  /** Solo YouTube, como link (sin incrustar). */
  trailerUrl: string | null;
  externalLinks: ExternalLink[];
  relations: RelationEdgeFull[];
  recommendations: MediaCard[];
}

/** Un episodio en la grilla de emisión de AniList (hora de Japón, en segundos). */
export interface AiringItem {
  id: number;
  episode: number;
  airingAt: number;
  media: {
    id: number;
    title: MediaTitle;
    format: string | null;
    episodes?: number | null;
    isAdult: boolean;
    coverImage: { large: string | null; color: string | null } | null;
    bannerImage?: string | null;
    /** Sinopsis saneada (ver sanitizeSynopsis). */
    synopsis?: string;
    genres?: string[];
    averageScore?: number | null;
    studios?: string[];
    streamingEpisodes?: StreamingEpisode[];
    siteUrl: string | null;
    mediaListEntry: ListEntryState | null;
    externalLinks: ExternalLink[];
  };
}
