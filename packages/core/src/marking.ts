import type { Media, MediaListStatus } from './anilist/types.ts';
import { releasedEpisodes } from './episodes.ts';

/** Lo que se manda a AniList al marcar lo visto. */
export interface ProgressUpdate {
  status: MediaListStatus;
  progress: number;
}

type EpisodeInfo = Pick<Media, 'episodes' | 'nextAiringEpisode'>;

/** Hasta qué capítulo se puede marcar: lo emitido si está en emisión, si no el total; null = sin tope. */
export function maxProgress(media: EpisodeInfo): number | null {
  return releasedEpisodes(media);
}

/** "Vi hasta el ep N": null si N no es un entero; si no, ajustado al rango y completo si llega al total. */
export function progressUpdate(media: EpisodeInfo, value: number): ProgressUpdate | null {
  if (!Number.isInteger(value)) return null;
  const max = maxProgress(media);
  const progress = Math.max(0, max === null ? value : Math.min(value, max));
  const finished = media.episodes !== null && progress >= media.episodes;
  return { status: finished ? 'COMPLETED' : 'CURRENT', progress };
}

/** "Ya lo vi" / "Ya la terminé": completo, o al día si todavía está en emisión. */
export function watchedUpdate(media: EpisodeInfo): ProgressUpdate {
  if (media.nextAiringEpisode) return { status: 'CURRENT', progress: maxProgress(media) ?? 0 };
  return { status: 'COMPLETED', progress: media.episodes ?? 0 };
}

/** "Ya la terminé" solo tiene sentido si se sabe el total y ya terminó de salir. */
export function canFinish(media: EpisodeInfo): boolean {
  return media.episodes !== null && !media.nextAiringEpisode;
}
