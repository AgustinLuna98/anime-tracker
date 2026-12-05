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
  /** Fecha de emisión original (ISO), p. ej. "2026-10-03T15:00:00Z". */
  episode_air_date?: string | null;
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
  /** Fecha de emisión en segundos, si Crunchyroll la manda. */
  airDate?: number | null;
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
    airDate: parseAirDate(meta.episode_air_date),
  };
}

/** Una fecha ISO de Crunchyroll en segundos; null si falta o no es válida. */
function parseAirDate(value: string | null | undefined): number | null {
  if (typeof value !== 'string' || value.length > 40) return null;
  const ms = Date.parse(value);
  // Crunchyroll usa fechas de relleno muy lejanas (9998) para lo que no tiene fecha.
  return Number.isFinite(ms) && ms > Date.UTC(1990, 0) && ms < Date.UTC(2100, 0) ? Math.floor(ms / 1000) : null;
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
  }

  const result: WatchGroup[] = [];
  for (const [key, acc] of groups) {
    if (acc.episodes.size === 0) continue;
    const episodeKeys = [...acc.episodes];
    result.push({
      key,
      show: acc.show,
      season: acc.season,
      episodeTitles: [...acc.titles],
      watched: watchedFromKeys(acc.season, episodeKeys),
      lastWatched: acc.lastWatched,
      episodeKeys,
    });
  }
  return sortByLastWatched(result);
}

const sortByLastWatched = (groups: WatchGroup[]) =>
  groups.sort((a, b) => (b.lastWatched?.getTime() ?? 0) - (a.lastWatched?.getTime() ?? 0));

/**
 * Episodios vistos a partir de sus claves ("n12" = episodio 12, "id…" = sin número).
 * Si viste desde el 1, el número más alto es tu progreso (aunque falte alguno en el
 * historial). Si la numeración arranca en otro lado (p. ej. 13 en la temporada 2),
 * contamos episodios.
 */
export function watchedFromKeys(season: number | null, episodeKeys: string[]): number {
  if (season === null) return 1;
  const nums = episodeKeys.filter((k) => k.startsWith('n')).map((k) => Number(k.slice(1))).filter(Number.isFinite);
  const count = new Set(episodeKeys).size;
  if (nums.length === 0) return count;
  return Math.min(...nums) <= 1 ? Math.max(count, Math.floor(Math.max(...nums))) : count;
}

/**
 * Une grupos de Crunchyroll leídos en partes (p. ej. "Continuar importación" desde
 * `nextPage`) sin contar dos veces un episodio ni perder los que no tienen número.
 */
export function mergeCrunchyrollGroups(...parts: WatchGroup[][]): WatchGroup[] {
  const byKey = new Map<string, WatchGroup>();
  for (const group of parts.flat()) {
    const prev = byKey.get(group.key);
    if (!prev) {
      byKey.set(group.key, { ...group, episodeTitles: [...group.episodeTitles], episodeKeys: [...(group.episodeKeys ?? [])] });
      continue;
    }
    const keys = [...new Set([...(prev.episodeKeys ?? []), ...(group.episodeKeys ?? [])])];
    const lastWatched =
      prev.lastWatched && group.lastWatched
        ? (prev.lastWatched > group.lastWatched ? prev.lastWatched : group.lastWatched)
        : (prev.lastWatched ?? group.lastWatched);
    byKey.set(group.key, {
      ...prev,
      episodeTitles: [...new Set([...prev.episodeTitles, ...group.episodeTitles])],
      episodeKeys: keys,
      // Sin claves (datos de otra versión) no se puede deduplicar: el mayor de los dos.
      watched: keys.length ? watchedFromKeys(prev.season, keys) : Math.max(prev.watched, group.watched),
      lastWatched,
    });
  }
  return sortByLastWatched([...byKey.values()]);
}
