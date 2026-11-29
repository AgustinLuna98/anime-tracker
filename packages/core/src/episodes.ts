import type { Media, StreamingEpisode } from './anilist/types.ts';

const EPISODE_RE = /(?:episode|episodio|ep\.?|cap[ií]tulo|cap\.)\s*#?\s*(\d+(?:\.\d+)?)/i;

/** Saca el número de episodio de un título como "Episode 5 - Nombre" o "Capítulo 5". */
export function parseEpisodeNumber(title: string | null | undefined): number | null {
  if (!title) return null;
  const match = EPISODE_RE.exec(title);
  return match?.[1] ? Number(match[1]) : null;
}

/**
 * Busca el episodio `n` (empezando en 1) dentro de los streamingEpisodes de AniList.
 * Crunchyroll a veces numera la temporada 2 como 13, 14, ... así que si la lista
 * no empieza en 1 usamos la posición en vez del número.
 */
export function findStreamingEpisode(
  episodes: StreamingEpisode[] | null | undefined,
  n: number,
): StreamingEpisode | null {
  if (!episodes?.length || n < 1) return null;
  const numbered = episodes.map((ep, index) => ({ ep, index, num: parseEpisodeNumber(ep.title) }));
  const sorted = [...numbered].sort((a, b) => {
    if (a.num === null || b.num === null) return a.index - b.index;
    return a.num - b.num || a.index - b.index;
  });
  const first = sorted.find((e) => e.num !== null)?.num ?? 1;
  const offset = Math.max(0, Math.floor(first) - 1);
  const exact = sorted.find((e) => e.num === n + offset);
  return exact?.ep ?? sorted[n - 1]?.ep ?? null;
}

/** Cantidad de episodios que ya salieron (para series en emisión) o el total. */
export function releasedEpisodes(media: Pick<Media, 'episodes' | 'nextAiringEpisode'>): number | null {
  if (media.nextAiringEpisode) return Math.max(0, media.nextAiringEpisode.episode - 1);
  return media.episodes;
}

export function displayTitle(media: Pick<Media, 'title'>): string {
  const t = media.title;
  return t.userPreferred || t.english || t.romaji || t.native || 'Sin título';
}
