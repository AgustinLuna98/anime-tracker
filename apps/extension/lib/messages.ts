import type { DubRequestItem, WatchGroup } from '@anime-tracker/core';

export type WatchedPayload =
  | {
      source: 'crunchyroll';
      episodeId: string;
      /** Lo que se pudo leer de la página, por si la API de Crunchyroll falla. */
      fallback: { seriesTitle: string; episodeNumber: number | null } | null;
    }
  | {
      source: 'netflix';
      videoId: string;
      show: string;
      season: number | null;
      episode: number | null;
    };

export type BackgroundMessage =
  | { type: 'set-token'; token: string; expiresAt: number }
  | { type: 'get-status' }
  | { type: 'disconnect' }
  | { type: 'reset-mappings' }
  | { type: 'crunchyroll-history' }
  | { type: 'dub-info'; items: DubRequestItem[]; allowOpenTab: boolean }
  | { type: 'episode-watched'; payload: WatchedPayload };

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
}

export interface Status {
  viewer: { id: number; name: string; avatar: string | null } | null;
  events: TrackEvent[];
}

export type HistoryResult = { ok: true; groups: WatchGroup[]; total: number } | { ok: false; error: string };
