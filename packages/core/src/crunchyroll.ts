import { parseEpisodeNumber } from './episodes.ts';
import { normalizeTitle } from './matching.ts';
import type { WatchGroup } from './watch.ts';

/*
 * Crunchyroll no tiene API pública. La web usa una API interna cuyo formato
 * cambió con los años, así que aceptamos las dos formas conocidas:
 *  - v2 (www.crunchyroll.com/content/v2/...): { data: [{ panel: { episode_metadata: {...} } }] }
 *  - v1 (beta-api.crunchyroll.com/content/v1/...): { items: [{ panel: { series_title, ... } }] }
 */

interface CrEpisodeFields {
  series_id?: string | null;
  series_title?: string | null;
  season_id?: string | null;
  season_title?: string | null;
  season_number?: number | null;
  episode?: string | null;
  episode_number?: number | null;
  sequence_number?: number | null;
  duration_ms?: number | null;
}

export interface CrPanel extends CrEpisodeFields {
  id?: string;
  type?: string;
  title?: string | null;
  episode_metadata?: CrEpisodeFields | null;
  movie_metadata?: { movie_listing_title?: string | null; duration_ms?: number | null } | null;
}

export interface CrunchyrollHistoryItem {
  id?: string;
  panel?: CrPanel | null;
  fully_watched?: boolean | null;
  playhead?: number | null;
  date_played?: string | null;
}

export interface CrunchyrollEpisodeInfo {
  episodeId: string | null;
  kind: 'episode' | 'movie';
  seriesId: string | null;
  seriesTitle: string;
  seasonId: string | null;
  seasonNumber: number | null;
  seasonTitle: string | null;
  episodeNumber: number | null;
  episodeTitle: string | null;
  durationMs: number | null;
}

/** Saca los datos útiles de un "panel" de Crunchyroll (episodio o película). */
export function crunchyrollEpisodeInfo(panel: CrPanel | null | undefined): CrunchyrollEpisodeInfo | null {
  if (!panel) return null;
  if (panel.type === 'movie' || panel.movie_metadata) {
    const title = panel.movie_metadata?.movie_listing_title || panel.title;
    if (!title) return null;
    return {
      episodeId: panel.id ?? null,
      kind: 'movie',
      seriesId: null,
      seriesTitle: title,
      seasonId: null,
      seasonNumber: null,
      seasonTitle: null,
      episodeNumber: 1,
      episodeTitle: panel.title ?? null,
      durationMs: panel.movie_metadata?.duration_ms ?? null,
    };
  }
  const meta: CrEpisodeFields = panel.episode_metadata ?? panel;
  const seriesTitle = meta.series_title?.trim();
  if (!seriesTitle) return null;
  let episodeNumber = typeof meta.episode_number === 'number' ? meta.episode_number : null;
  if (episodeNumber === null && meta.episode && /^\d+(\.\d+)?$/.test(meta.episode.trim())) {
    episodeNumber = Number(meta.episode);
  }
  if (episodeNumber === null) episodeNumber = parseEpisodeNumber(panel.title);
  return {
    episodeId: panel.id ?? null,
    kind: 'episode',
    seriesId: meta.series_id ?? null,
    seriesTitle,
    seasonId: meta.season_id ?? null,
    seasonNumber: typeof meta.season_number === 'number' && meta.season_number > 0 ? meta.season_number : null,
    seasonTitle: meta.season_title ?? null,
    episodeNumber,
    episodeTitle: panel.title ?? null,
    durationMs: meta.duration_ms ?? null,
  };
}

/**
 * El número del primer episodio de una temporada (la lista de
 * /content/v2/cms/seasons/ID/episodes). Algunas temporadas siguen la numeración
 * de la anterior (13, 14...): con esto sabemos que el 13 es el primero.
 */
export function crunchyrollSeasonStart(body: unknown): number | null {
  const items = extractHistoryItems(body) as CrPanel[];
  const nums = items
    .map((item) => crunchyrollEpisodeInfo(item)?.episodeNumber ?? null)
    .filter((n): n is number => n !== null && Number.isInteger(n) && n >= 0);
  return nums.length ? Math.min(...nums) : null;
}

/** Lo damos por visto si Crunchyroll lo marca o si llegaste al 85 %. */
export function isCrunchyrollWatched(item: CrunchyrollHistoryItem, info: CrunchyrollEpisodeInfo): boolean {
  if (item.fully_watched) return true;
  if (item.playhead && info.durationMs) return (item.playhead * 1000) / info.durationMs >= 0.85;
  return false;
}

/**
 * Una página del historial, o null si el formato no es ninguno de los conocidos
 * (revisión M7: un cuerpo raro no es lo mismo que un historial vacío).
 */
export function parseHistoryPage(body: unknown): CrunchyrollHistoryItem[] | null {
  if (Array.isArray(body)) return body as CrunchyrollHistoryItem[];
  if (body && typeof body === 'object') {
    const b = body as { data?: unknown; items?: unknown };
    if (Array.isArray(b.data)) return b.data as CrunchyrollHistoryItem[];
    if (Array.isArray(b.items)) return b.items as CrunchyrollHistoryItem[];
  }
  return null;
}

/** Acepta la respuesta entera de la API (v1 o v2) o directamente la lista ([] si no se entiende). */
export function extractHistoryItems(body: unknown): CrunchyrollHistoryItem[] {
  if (Array.isArray(body)) return body as CrunchyrollHistoryItem[];
  if (body && typeof body === 'object') {
    const b = body as { data?: unknown; items?: unknown };
    if (Array.isArray(b.data)) return b.data as CrunchyrollHistoryItem[];
    if (Array.isArray(b.items)) return b.items as CrunchyrollHistoryItem[];
  }
  return [];
}

/**
 * Agrupa el historial por serie y temporada. Los doblajes son "temporadas"
 * aparte en Crunchyroll pero comparten serie y número, así que se juntan.
 */
export function groupCrunchyrollHistory(items: CrunchyrollHistoryItem[]): WatchGroup[] {
  interface Acc {
    show: string;
    season: number | null;
    episodes: Set<string>;
    titles: Set<string>;
    minNumber: number;
    maxNumber: number;
    lastWatched: Date | null;
  }
  const groups = new Map<string, Acc>();

  for (const item of items) {
    const info = crunchyrollEpisodeInfo(item.panel);
    if (!info) continue;
    const season = info.kind === 'movie' ? null : (info.seasonNumber ?? 1);
    const key = `cr:${info.seriesId ?? normalizeTitle(info.seriesTitle)}|${season ?? 'single'}`;
    let acc = groups.get(key);
    if (!acc) {
      acc = {
        show: info.seriesTitle,
        season,
        episodes: new Set(),
        titles: new Set(),
        minNumber: Infinity,
        maxNumber: 0,
        lastWatched: null,
      };
      groups.set(key, acc);
    }
    const played = item.date_played ? new Date(item.date_played) : null;
    if (played && !Number.isNaN(played.getTime()) && (!acc.lastWatched || played > acc.lastWatched)) {
      acc.lastWatched = played;
    }
    if (!isCrunchyrollWatched(item, info)) continue;
    acc.episodes.add(info.episodeNumber !== null ? `n${info.episodeNumber}` : `id${info.episodeId ?? info.episodeTitle}`);
    if (info.episodeTitle) acc.titles.add(info.episodeTitle);
    if (info.episodeNumber !== null) {
      acc.minNumber = Math.min(acc.minNumber, info.episodeNumber);
      acc.maxNumber = Math.max(acc.maxNumber, info.episodeNumber);
    }
  }

  const result: WatchGroup[] = [];
  for (const [key, acc] of groups) {
    const count = acc.episodes.size;
    if (count === 0) continue;
    // Si viste desde el 1, el número más alto es tu progreso (aunque falte alguno
    // en el historial). Si la numeración arranca en otro lado (p. ej. 13 en la
    // temporada 2), contamos episodios.
    const watched = acc.season === null ? 1 : acc.minNumber <= 1 ? Math.max(count, Math.floor(acc.maxNumber)) : count;
    result.push({
      key,
      show: acc.show,
      season: acc.season,
      episodeTitles: [...acc.titles],
      watched,
      lastWatched: acc.lastWatched,
    });
  }
  return result.sort((a, b) => (b.lastWatched?.getTime() ?? 0) - (a.lastWatched?.getTime() ?? 0));
}
