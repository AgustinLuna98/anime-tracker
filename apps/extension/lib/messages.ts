import type { CrunchyrollHistoryResult, DubRequestItem } from '@anime-tracker/core';
import type { Unmatched } from './storage.ts';

export type WatchedPayload =
  | {
      source: 'crunchyroll';
      episodeId: string;
      /** Lo que se pudo leer de la página, por si la API de Crunchyroll falla. */
      fallback: { seriesTitle: string; episodeNumber: number | null; episodeTitle?: string | null } | null;
    }
  | {
      source: 'netflix';
      videoId: string;
      show: string;
      season: number | null;
      episode: number | null;
    };

/**
 * Mensajes al proceso de fondo. Cada uno solo se acepta desde ciertos contextos
 * (ver `ALLOWED_BY_SENDER` en background-handler.ts, revisión M2).
 */
export type BackgroundMessage =
  | { type: 'app-session'; token: string; expiresAt: number; sessionId: string }
  | { type: 'app-logout'; sessionId: string | null }
  | { type: 'get-status' }
  | { type: 'disconnect' }
  | { type: 'reset-mappings' }
  | { type: 'set-airing'; enabled: boolean }
  | { type: 'crunchyroll-history'; startPage: number }
  | { type: 'dub-info'; items: DubRequestItem[]; allowOpenTab: boolean }
  | { type: 'episode-watched'; payload: WatchedPayload }
  | { type: 'search-anime'; query: string }
  | { type: 'pick-anime'; key: string; media: AnimeChoice }
  | { type: 'dismiss-unmatched'; key: string };

/** Un resultado de búsqueda para elegir a mano. */
export interface AnimeChoice {
  id: number;
  title: string;
  /** Otro nombre, si es distinto (inglés o romaji). */
  subtitle: string | null;
  format: string | null;
  year: number | null;
  episodes: number | null;
  cover: string | null;
  siteUrl: string | null;
}

export type SearchResult = { ok: true; results: AnimeChoice[] } | { ok: false; error: string };

export interface TrackEvent {
  at: number;
  source: 'crunchyroll' | 'netflix';
  show: string;
  episode: number | null;
  result: 'saved' | 'already' | 'needs-review' | 'error';
  message: string;
  mediaTitle?: string;
  mediaUrl?: string | null;
  cover?: string | null;
}

export interface TrackResult {
  ok: boolean;
  message: string;
  /** No mostrar nada (p. ej. una serie que ya sabemos que no es anime). */
  silent?: boolean;
  /** No la encontramos: el aviso ofrece buscarla a mano. */
  unmatched?: { key: string; show: string };
}

export interface Status {
  viewer: { id: number; name: string; avatar: string | null } | null;
  /** Desconectaste la extensión: la sesión actual de la app no la vuelve a conectar. */
  blocked: boolean;
  /** Se está verificando (o falló verificar) una sesión nueva: no se marca, pero se puede desconectar. */
  pending: boolean;
  events: TrackEvent[];
  unmatched: Unmatched[];
  /** Avisos de episodios nuevos de la cuenta conectada (null sin sesión: no se avisa). */
  airing: { enabled: boolean } | null;
}

export type HistoryResult = CrunchyrollHistoryResult;
