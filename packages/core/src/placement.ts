import type { Media, StreamingEpisode } from './anilist/types.ts';
import { parseEpisodeNumber } from './episodes.ts';
import { mediaTitles, normalizeTitle, similarity } from './matching.ts';

/*
 * Crunchyroll y AniList no cortan las temporadas igual: Crunchyroll puede poner
 * la "parte 2" como Season 1 ep 13, o reiniciar en 1 lo que AniList tiene como
 * otro anime. Para saber en qué entrada de AniList cae un episodio usamos:
 *  1. el nombre del capítulo, comparado con los streamingEpisodes de AniList
 *     (vienen de Crunchyroll en inglés: "Episode 5 - Nombre");
 *  2. si no aparece, el número: si pasa el total de la temporada, sigue en la secuela.
 */

const CHAIN_FORMATS = new Set(['TV', 'TV_SHORT', 'ONA']);
/** Cuántas temporadas para adelante y para atrás miramos como mucho. */
const MAX_HOPS = 3;
const EPISODE_PREFIX = /^\s*(?:episode|episodio|ep\.?|e)\s*\d+(?:\.\d+)?\s*(?:[-–—:.|]\s*)?/i;

export interface EpisodeHint {
  /** Nombre del capítulo, en inglés si se puede ("To You, 2,000 Years in the Future"). */
  title: string | null;
  /** Número dentro de la temporada de Crunchyroll, contando desde 1. */
  number: number | null;
  /**
   * El número tal como lo muestra Crunchyroll, si sigue la numeración de la
   * temporada anterior (la Season 2 arranca en el 13). Null si arranca en 1.
   */
  absolute?: number | null;
  /** Nombre de la temporada en Crunchyroll ("Entertainment District Arc"). */
  seasonTitle: string | null;
}

export interface Placement {
  media: Media;
  episode: number;
  /** title: por el nombre del capítulo; number: por el número, en la misma temporada; overflow: el número pasó a la secuela. */
  via: 'title' | 'number' | 'overflow';
}

/** El nombre del capítulo sin "Episode 5 - " adelante, normalizado. */
export function episodeName(title: string | null | undefined): string {
  if (!title) return '';
  return normalizeTitle(title.replace(EPISODE_PREFIX, ''));
}

/**
 * Número de cada streamingEpisode dentro de su entrada de AniList. A veces la
 * temporada 2 viene como "Episode 13, 14..." así que restamos desde el primero.
 */
function numbered(episodes: StreamingEpisode[]): { ep: StreamingEpisode; n: number }[] {
  const parsed = episodes.map((ep, index) => ({ ep, index, num: parseEpisodeNumber(ep.title) }));
  const nums = parsed.map((p) => p.num).filter((n): n is number => n !== null);
  if (nums.length === parsed.length && nums.length > 0) {
    const offset = Math.max(0, Math.floor(Math.min(...nums)) - 1);
    return parsed.map((p) => ({ ep: p.ep, n: (p.num as number) - offset }));
  }
  return parsed.map((p) => ({ ep: p.ep, n: p.index + 1 }));
}

/** El número del capítulo con ese nombre dentro de la entrada, o null si no está. */
export function findEpisodeByTitle(media: Pick<Media, 'streamingEpisodes'>, title: string | null | undefined): number | null {
  const wanted = episodeName(title);
  if (wanted.length < 3 || !media.streamingEpisodes?.length) return null;
  let best: { n: number; score: number } | null = null;
  for (const { ep, n } of numbered(media.streamingEpisodes)) {
    const name = episodeName(ep.title);
    if (!name) continue;
    const score = name === wanted ? 1 : similarity(name, wanted);
    if (!best || score > best.score) best = { n, score };
  }
  // Nombres cortos ("Fire") tienen que ser iguales; los largos aguantan una coma o un apóstrofo distinto.
  const needed = wanted.length < 12 ? 1 : 0.9;
  return best && best.score >= needed && Number.isInteger(best.n) && best.n >= 1 ? best.n : null;
}

function neighbor(media: Media, relation: 'SEQUEL' | 'PREQUEL'): number | null {
  const edge = media.relations?.edges.find(
    (e) => e.relationType === relation && e.node.type === 'ANIME' && CHAIN_FORMATS.has(e.node.format ?? ''),
  );
  return edge?.node.id ?? null;
}

/** Qué tan bien el nombre de la temporada de Crunchyroll describe esta entrada. */
function seasonScore(media: Media, seasonTitle: string): number {
  return Math.max(0, ...mediaTitles(media).map((t) => similarity(seasonTitle, t)));
}

/**
 * Ubica el episodio en la entrada correcta de AniList, partiendo de la que
 * tenemos asociada a esa temporada de Crunchyroll.
 */
export async function placeEpisode(
  anchor: Media,
  hint: EpisodeHint,
  fetchById: (id: number) => Promise<Media>,
): Promise<Placement | null> {
  const seen: Media[] = [anchor];

  // 1. Por nombre: la asociada, después sus secuelas y precuelas, de la más cercana a la más lejana.
  if (episodeName(hint.title)) {
    const atAnchor = findEpisodeByTitle(anchor, hint.title);
    if (atAnchor !== null) return { media: anchor, episode: atAnchor, via: 'title' };
    let forward: Media | null = anchor;
    let backward: Media | null = anchor;
    for (let hop = 0; hop < MAX_HOPS && (forward || backward); hop++) {
      for (const dir of ['SEQUEL', 'PREQUEL'] as const) {
        const from: Media | null = dir === 'SEQUEL' ? forward : backward;
        const id: number | null = from ? neighbor(from, dir) : null;
        const next: Media | null = id !== null && !seen.some((m) => m.id === id) ? await fetchById(id) : null;
        if (dir === 'SEQUEL') forward = next;
        else backward = next;
        if (!next) continue;
        seen.push(next);
        const n = findEpisodeByTitle(next, hint.title);
        if (n !== null) return { media: next, episode: n, via: 'title' };
      }
    }
  }

  if (hint.number === null || hint.number < 1) return null;

  // 2. Por número. Si ya miramos las temporadas vecinas, el nombre de la temporada ayuda a elegir de cuál partir.
  let base = anchor;
  const seasonTitle = hint.seasonTitle?.trim();
  if (seasonTitle && seen.length > 1) {
    const scored = seen.map((m) => ({ m, s: seasonScore(m, seasonTitle) })).sort((a, b) => b.s - a.s);
    const [first, second] = scored;
    if (first && first.s >= 0.75 && first.s - (second?.s ?? 0) >= 0.05) base = first.m;
  }

  // Si partimos de la primera temporada de AniList, la numeración corrida de Crunchyroll
  // (13, 14...) cuenta desde ahí. Si no, contamos desde el comienzo de la temporada de Crunchyroll.
  const fromStart = base.id === anchor.id && neighbor(base, 'PREQUEL') === null && hint.absolute != null;
  let media = base;
  let episode = fromStart ? (hint.absolute as number) : hint.number;
  let moved = false;
  for (let hop = 0; hop < MAX_HOPS && media.episodes !== null && episode > media.episodes; hop++) {
    const id = neighbor(media, 'SEQUEL');
    if (id === null) break;
    const next = seen.find((m) => m.id === id) ?? (await fetchById(id));
    episode -= media.episodes;
    media = next;
    moved = true;
  }
  return { media, episode, via: moved ? 'overflow' : 'number' };
}
