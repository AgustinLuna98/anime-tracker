import type { Media, StreamingEpisode } from './anilist/types.ts';
import { parseEpisodeNumber } from './episodes.ts';
import { mediaTitles, normalizeTitle, similarity } from './matching.ts';

/*
 * Crunchyroll y AniList no cortan las temporadas igual: Crunchyroll puede poner
 * la "parte 2" como Season 1 ep 13, seguir la numeración de la serie (Black Clover
 * Season 2 arranca en el 171) o reiniciar en 1 lo que AniList tiene como otro anime.
 * Para saber en qué entrada de AniList cae un episodio usamos, en orden:
 *  1. el nombre del capítulo, comparado con los streamingEpisodes de AniList
 *     (vienen de Crunchyroll en inglés: "Episode 5 - Nombre"), si son confiables;
 *  2. la numeración corrida de Crunchyroll (171), contando desde la primera
 *     temporada de la serie;
 *  3. la fecha de emisión de Crunchyroll contra los airingSchedule de AniList
 *     (sirve cuando la secuela en emisión todavía no tiene streamingEpisodes);
 *  4. el número dentro de la temporada: si pasa el total, sigue en la secuela.
 * Si lo que dice el número choca con el nombre que AniList tiene para ese
 * episodio, no se adivina: devuelve null y se pregunta.
 */

const CHAIN_FORMATS = new Set(['TV', 'TV_SHORT', 'ONA']);
/** Un especial o película entre dos temporadas se saltea (Dr. Stone: Stone Wars → Ryuusui → New World). */
const BRIDGE_FORMATS = new Set(['SPECIAL', 'OVA', 'MOVIE']);
const MAX_BACK = 6;
const MAX_FORWARD = 4;
/** Una precuela con otro nombre (Naruto Shippuden antes de Boruto) no cuenta para la numeración corrida. */
const SAME_SERIES_SCORE = 0.6;
/** Diferencia aceptada entre la fecha de Crunchyroll y la emisión en AniList (cada episodio sale con 7 días de distancia). */
const AIR_DATE_SLACK_S = 36 * 3600;
/** Por debajo de esto, dos nombres de capítulo son de episodios distintos. */
const DIFFERENT_NAME_SCORE = 0.5;
/** Crunchyroll a veces publica un rato antes de la hora de AniList. */
const EARLY_RELEASE_S = 6 * 3600;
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
  /** Nombre de la serie en Crunchyroll ("Black Clover"): marca dónde empieza su numeración corrida. */
  seriesTitle?: string | null;
  /** Fecha de emisión del episodio según Crunchyroll, en segundos. */
  airDate?: number | null;
}

export interface PlaceOptions {
  /**
   * Asociación tentativa (la serie coincide pero no la temporada): solo vale una
   * confirmación positiva (nombre, numeración corrida o fecha), nunca el número solo.
   */
  requireEvidence?: boolean;
  /** Ahora, en ms (para saber qué episodios ya se emitieron). */
  now?: number;
}

export interface Placement {
  media: Media;
  episode: number;
  /**
   * title: por el nombre del capítulo; absolute: por la numeración corrida de la serie;
   * airdate: por la fecha de emisión; number: por el número, en la misma temporada;
   * overflow: el número pasó a la secuela.
   */
  via: 'title' | 'absolute' | 'airdate' | 'number' | 'overflow';
}

/** El nombre del capítulo sin "Episode 5 - " adelante, normalizado. */
export function episodeName(title: string | null | undefined): string {
  if (!title) return '';
  return normalizeTitle(title.replace(EPISODE_PREFIX, ''));
}

interface NamedEpisode {
  n: number;
  name: string;
}

/**
 * Número de cada streamingEpisode dentro de su entrada de AniList. A veces la
 * temporada 2 viene como "Episode 13, 14..." así que restamos desde el primero,
 * salvo que sepamos cuántos episodios hay antes (`before`) y no coincida: entonces
 * el número del título es de la serie entera (One Piece: "Episode 130").
 */
function numbered(episodes: StreamingEpisode[], before: number | null = null): NamedEpisode[] {
  const parsed = episodes.map((ep, index) => ({ name: episodeName(ep.title), index, num: parseEpisodeNumber(ep.title) }));
  const nums = parsed.map((p) => p.num).filter((n): n is number => n !== null);
  if (nums.length === parsed.length && nums.length > 0) {
    const offset = Math.max(0, Math.floor(Math.min(...nums)) - 1);
    const shift = before === null || offset === 0 || offset === before ? offset : before;
    return parsed.map((p) => ({ name: p.name, n: (p.num as number) - shift }));
  }
  return parsed.map((p) => ({ name: p.name, n: p.index + 1 }));
}

function matchName(list: NamedEpisode[], title: string | null | undefined): number | null {
  const wanted = episodeName(title);
  if (wanted.length < 3 || !list.length) return null;
  let best: { n: number; score: number } | null = null;
  for (const { name, n } of list) {
    if (!name) continue;
    const score = name === wanted ? 1 : similarity(name, wanted);
    if (!best || score > best.score) best = { n, score };
  }
  // Nombres cortos ("Fire") tienen que ser iguales; los largos aguantan una coma o un apóstrofo distinto.
  const needed = wanted.length < 12 ? 1 : 0.9;
  return best && best.score >= needed && Number.isInteger(best.n) && best.n >= 1 ? best.n : null;
}

/** El número del capítulo con ese nombre dentro de la entrada, o null si no está. */
export function findEpisodeByTitle(media: Pick<Media, 'streamingEpisodes'>, title: string | null | undefined): number | null {
  return matchName(numbered(media.streamingEpisodes ?? []), title);
}

function edgeId(media: Media, relation: 'SEQUEL' | 'PREQUEL', formats: Set<string>): number | null {
  const edge = media.relations?.edges.find(
    (e) => e.relationType === relation && e.node.type === 'ANIME' && formats.has(e.node.format ?? ''),
  );
  return edge?.node.id ?? null;
}

/**
 * La temporada anterior o siguiente (TV/TV_SHORT/ONA). Si en el medio hay un especial
 * o una película, la saltea.
 */
export async function adjacentSeason(
  media: Media,
  relation: 'SEQUEL' | 'PREQUEL',
  fetchById: (id: number) => Promise<Media>,
): Promise<Media | null> {
  const direct = edgeId(media, relation, CHAIN_FORMATS);
  if (direct !== null) return fetchById(direct);
  const bridgeId = edgeId(media, relation, BRIDGE_FORMATS);
  if (bridgeId === null) return null;
  const next = edgeId(await fetchById(bridgeId), relation, CHAIN_FORMATS);
  return next === null ? null : fetchById(next);
}

/** El nombre de la serie de Crunchyroll describe esta entrada ("Black Clover" → "Black Clover 2nd Season"). */
function sameSeries(seriesTitle: string, media: Media): boolean {
  const wanted = normalizeTitle(seriesTitle);
  if (!wanted) return false;
  return mediaTitles(media).some((t) => {
    const name = normalizeTitle(t);
    return name === wanted || name.startsWith(`${wanted} `) || similarity(name, wanted) >= SAME_SERIES_SCORE;
  });
}

interface Chain {
  /** De la temporada más vieja a la más nueva. */
  list: Media[];
  anchorIndex: number;
  /** Dónde empieza la numeración corrida de la serie; null si no se sabe. */
  rootIndex: number | null;
  /** Episodios con nombre de cada entrada; null si no hay o no son confiables. */
  episodes: (NamedEpisode[] | null)[];
}

async function loadChain(anchor: Media, seriesTitle: string | null, fetchById: (id: number) => Promise<Media>): Promise<Chain> {
  const ids = new Set([anchor.id]);
  const before: Media[] = [];
  let rootKnown = false;
  let current = anchor;
  for (let hop = 0; hop < MAX_BACK; hop++) {
    const prev = await adjacentSeason(current, 'PREQUEL', fetchById);
    // Sin precuela, o con otro nombre (otra serie de Crunchyroll): acá empieza la numeración.
    if (!prev || ids.has(prev.id) || (seriesTitle && !sameSeries(seriesTitle, prev))) {
      rootKnown = true;
      break;
    }
    ids.add(prev.id);
    before.unshift(prev);
    current = prev;
  }
  const after: Media[] = [];
  current = anchor;
  for (let hop = 0; hop < MAX_FORWARD; hop++) {
    const next = await adjacentSeason(current, 'SEQUEL', fetchById);
    if (!next || ids.has(next.id)) break;
    ids.add(next.id);
    after.push(next);
    current = next;
  }
  const list = [...before, anchor, ...after];
  const rootIndex = rootKnown ? 0 : null;
  return { list, anchorIndex: before.length, rootIndex, episodes: episodeLists(list, rootIndex) };
}

/** Episodios antes de la entrada `index` contando desde el comienzo de la serie, si se sabe. */
function episodesBefore(list: Media[], rootIndex: number | null, index: number): number | null {
  if (rootIndex === null || index < rootIndex) return null;
  let total = 0;
  for (let i = rootIndex; i < index; i++) {
    const n = list[i]!.episodes;
    if (n === null) return null;
    total += n;
  }
  return total;
}

/**
 * Los streamingEpisodes de cada entrada, numerados. AniList a veces repite la misma
 * lista en varias temporadas (Re:Zero, Dr. Stone): esa lista no dice a cuál pertenece
 * el capítulo, así que no se usa.
 */
function episodeLists(list: Media[], rootIndex: number | null): (NamedEpisode[] | null)[] {
  const signature = (m: Media) => (m.streamingEpisodes ?? []).map((e) => normalizeTitle(e.title ?? '')).join('|');
  const counts = new Map<string, number>();
  for (const m of list) {
    const s = signature(m);
    if (s) counts.set(s, (counts.get(s) ?? 0) + 1);
  }
  return list.map((m, i) => {
    const s = signature(m);
    if (!s || (counts.get(s) ?? 0) > 1) return null;
    const max = m.episodes;
    return numbered(m.streamingEpisodes ?? [], episodesBefore(list, rootIndex, i)).filter(
      (e) => e.n >= 1 && (max === null || e.n <= max),
    );
  });
}

type Found = { index: number; episode: number };

/**
 * Ese episodio de esa entrada ya salió: no es una temporada anunciada (NOT_YET_RELEASED)
 * ni un episodio que según AniList todavía no se emitió.
 */
export function hasAired(media: Media, episode: number, nowMs: number = Date.now()): boolean {
  if (media.status === 'NOT_YET_RELEASED') return false;
  const now = Math.floor(nowMs / 1000);
  const node = media.airingSchedule?.nodes.find((n) => n.episode === episode);
  if (node && node.airingAt > now + EARLY_RELEASE_S) return false;
  const next = media.nextAiringEpisode;
  if (next && (episode > next.episode || (episode === next.episode && next.airingAt > now + EARLY_RELEASE_S))) return false;
  return true;
}

/** Con la numeración corrida (171), la entrada en la que cae contando desde la primera temporada. */
function byAbsolute(chain: Chain, absolute: number, now: number): Found | null {
  if (chain.rootIndex === null || !Number.isInteger(absolute) || absolute < 1) return null;
  let total = 0;
  for (let i = chain.rootIndex; i < chain.list.length; i++) {
    const m = chain.list[i]!;
    const episode = absolute - total;
    if (m.status === 'NOT_YET_RELEASED') return null;
    if (m.episodes === null) {
      // Solo la última temporada conocida (o la que sigue en emisión antes de una anunciada) puede no tener total.
      const rest = chain.list.slice(i + 1);
      if (!rest.every((r) => r.status === 'NOT_YET_RELEASED')) return null;
      return hasAired(m, episode, now) ? { index: i, episode } : null;
    }
    if (episode <= m.episodes) return hasAired(m, episode, now) ? { index: i, episode } : null;
    total += m.episodes;
  }
  return null;
}

/**
 * Si el número pasa el total de la entrada, el que corresponde en la secuela inmediata
 * (solo una, ya emitida). Para respetar una asociación elegida a mano: Crunchyroll
 * sigue la temporada 1 con el 13 cuando AniList lo tiene en la 2.
 */
export async function overflowToSequel(
  media: Media,
  episode: number,
  fetchById: (id: number) => Promise<Media>,
  now: number = Date.now(),
): Promise<Placement | null> {
  if (media.episodes === null || episode <= media.episodes) return null;
  const next = await adjacentSeason(media, 'SEQUEL', fetchById);
  const rest = episode - media.episodes;
  if (!next || (next.episodes !== null && rest > next.episodes) || !hasAired(next, rest, now)) return null;
  return { media: next, episode: rest, via: 'overflow' };
}

/** La única emisión de la cadena que coincide con la fecha de Crunchyroll. */
function byAirDate(chain: Chain, airDate: number): Found | null {
  const found: Found[] = [];
  chain.list.forEach((m, index) => {
    for (const node of m.airingSchedule?.nodes ?? []) {
      if (Math.abs(node.airingAt - airDate) <= AIR_DATE_SLACK_S) found.push({ index, episode: node.episode });
    }
  });
  return found.length === 1 ? found[0]! : null;
}

/** El número cae en un episodio que AniList conoce con otro nombre: no es ese. */
function contradicts(chain: Chain, at: Found, name: string): boolean {
  if (name.length < 3) return false;
  const known = chain.episodes[at.index]?.find((e) => e.n === at.episode);
  return !!known?.name && similarity(known.name, name) < DIFFERENT_NAME_SCORE;
}

const numbersIn = (value: string) => (normalizeTitle(value).match(/\d+/g) ?? []).map(Number).sort((a, b) => a - b).join(',');

/**
 * Qué tan bien el nombre de la temporada de Crunchyroll describe esta entrada. Si los
 * números no coinciden ("Season 3" contra "Season 2 Part 2") vale la mitad.
 */
function seasonScore(media: Media, seasonTitle: string): number {
  const wanted = numbersIn(seasonTitle);
  return Math.max(
    0,
    ...mediaTitles(media).map((t) => {
      const score = similarity(seasonTitle, t);
      return numbersIn(t) === wanted ? score : score / 2;
    }),
  );
}

/** Orden de búsqueda por nombre: la asociada y después las vecinas, de la más cercana a la más lejana. */
function byDistance(chain: Chain): number[] {
  const order = [chain.anchorIndex];
  for (let d = 1; d < chain.list.length; d++) {
    if (chain.anchorIndex + d < chain.list.length) order.push(chain.anchorIndex + d);
    if (chain.anchorIndex - d >= 0) order.push(chain.anchorIndex - d);
  }
  return order;
}

/**
 * Ubica el episodio en la entrada correcta de AniList, partiendo de la que
 * tenemos asociada a esa temporada de Crunchyroll. Devuelve null si no hay
 * datos o si la ubicación no es segura (mejor preguntar que marcar otro).
 */
export async function placeEpisode(
  anchor: Media,
  hint: EpisodeHint,
  fetchById: (id: number) => Promise<Media>,
  options: PlaceOptions = {},
): Promise<Placement | null> {
  const name = episodeName(hint.title);
  const number = hint.number !== null && hint.number >= 1 ? hint.number : null;
  const absolute = hint.absolute ?? null;
  const airDate = hint.airDate ?? null;
  const now = options.now ?? Date.now();

  // Sin nombre ni otras pistas, si el número entra en la temporada asociada no hace falta consultar nada.
  if (!name && absolute === null && airDate === null && !options.requireEvidence) {
    if (number === null) return null;
    if (anchor.episodes === null || number <= anchor.episodes) {
      // B-SEC-2: nunca una temporada anunciada ni un episodio que todavía no salió.
      return hasAired(anchor, number, now) ? { media: anchor, episode: number, via: 'number' } : null;
    }
  }

  const chain = await loadChain(anchor, hint.seriesTitle?.trim() || null, fetchById);
  // B-SEC-2: ninguna salida marca una temporada anunciada ni un episodio que todavía no salió.
  const result = (at: Found, via: Placement['via']): Placement | null =>
    hasAired(chain.list[at.index]!, at.episode, now) ? { media: chain.list[at.index]!, episode: at.episode, via } : null;

  // 1. Por nombre.
  if (name) {
    for (const index of byDistance(chain)) {
      const list = chain.episodes[index];
      const n = list ? matchName(list, hint.title) : null;
      if (n !== null) return result({ index, episode: n }, 'title');
    }
  }

  // 2. Por la numeración corrida de la serie (Black Clover 171 → Season 2 ep 1). Si se
  // sabe dónde empieza y no cae en un episodio ya emitido, no se adivina con el número.
  if (absolute !== null) {
    const at = byAbsolute(chain, absolute, now);
    if (at && !contradicts(chain, at, name)) return result(at, 'absolute');
    if (chain.rootIndex !== null) return null;
  }

  if (number === null) return null;

  // 3. Por la fecha: solo si confirma el número (un doblaje sale semanas después).
  if (airDate !== null) {
    const at = byAirDate(chain, airDate);
    if (at && at.episode === number && !contradicts(chain, at, name)) return result(at, 'airdate');
  }

  // Una asociación tentativa no se marca solo por el número.
  if (options.requireEvidence) return null;

  // 4. Por número. El nombre de la temporada ayuda a elegir de cuál partir.
  let index = chain.anchorIndex;
  const seasonTitle = hint.seasonTitle?.trim();
  if (seasonTitle && chain.list.length > 1) {
    // Una temporada anunciada no compite: el nombre no alcanza para saltar a ella.
    const scored = chain.list
      .map((m, i) => ({ i, s: m.status === 'NOT_YET_RELEASED' ? 0 : seasonScore(m, seasonTitle) }))
      .sort((a, b) => b.s - a.s);
    const [first, second] = scored;
    if (first && first.s >= 0.75 && first.s - (second?.s ?? 0) >= 0.05) index = first.i;
  }
  let episode = number;
  let moved = false;
  while (index + 1 < chain.list.length) {
    const total = chain.list[index]!.episodes;
    if (total === null || episode <= total) break;
    // No se pasa a una secuela anunciada ni a un episodio que todavía no salió.
    if (!hasAired(chain.list[index + 1]!, episode - total, now)) break;
    episode -= total;
    index++;
    moved = true;
  }
  const at = { index, episode };
  if (contradicts(chain, at, name)) return null;
  return result(at, moved ? 'overflow' : 'number');
}
