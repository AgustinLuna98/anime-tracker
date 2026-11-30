/*
 * Doblaje en español. Dos fuentes:
 *  - AniList: si el anime tiene actores de voz en español (no distingue latino de España).
 *  - Crunchyroll (vía la extensión): los idiomas de audio de la temporada o de la serie.
 * Crunchyroll no tiene API pública: los parsers aceptan varias formas conocidas y,
 * si no reconocen la respuesta, devuelven "sin dato" en vez de tirar error.
 */

export interface CrDubInfo {
  onCrunchyroll: boolean;
  latam: boolean;
  spain: boolean;
  /** 'season' si se pudo emparejar la temporada; 'series' si es el dato de toda la serie. */
  level: 'season' | 'series';
}

/** 'unknown': Crunchyroll respondió algo que no entendemos. */
export type CrDubResult = CrDubInfo | 'unknown';

export type DubBadge = 'latam' | 'spain' | 'spanish' | null;
export type DubFilter = 'all' | 'spanish' | 'latam';

const LATAM_LOCALES = new Set(['es-419', 'es-LA']);
const SPAIN_LOCALE = 'es-ES';

export function dubBadge(hasSpanishVoices: boolean, cr: CrDubResult | undefined): DubBadge {
  if (cr && cr !== 'unknown') {
    if (cr.latam) return 'latam';
    if (cr.spain) return 'spain';
  }
  return hasSpanishVoices ? 'spanish' : null;
}

const LABELS: Record<Exclude<DubBadge, null>, string> = {
  latam: 'Doblaje latino',
  spain: 'Doblaje España',
  spanish: 'Doblaje en español',
};

export function dubLabel(badge: DubBadge, level?: 'season' | 'series'): string | null {
  if (!badge) return null;
  const fromCrunchyroll = badge === 'latam' || badge === 'spain';
  return LABELS[badge] + (fromCrunchyroll && level === 'series' ? ' (serie)' : '');
}

export function passesDub(badge: DubBadge, filter: DubFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'latam') return badge === 'latam';
  return badge !== null;
}

export function crunchyrollSeriesId(url: string): string | null {
  return /\/series\/([A-Z0-9]+)/.exec(url)?.[1] ?? null;
}

export function crDubFrom(locales: string[], level: 'season' | 'series'): CrDubInfo {
  return {
    onCrunchyroll: true,
    latam: locales.some((l) => LATAM_LOCALES.has(l)),
    spain: locales.includes(SPAIN_LOCALE),
    level,
  };
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const stringList = (v: unknown): string[] | null =>
  Array.isArray(v) && v.every((x) => typeof x === 'string') ? (v as string[]) : null;

/** Lista de objetos de una respuesta: `{ data: [...] }`, `{ items: [...] }` o `{ data: [{ items: [...] }] }`. */
function rows(body: unknown): Obj[] {
  if (!isObj(body)) return [];
  const list = Array.isArray(body.data) ? body.data : Array.isArray(body.items) ? body.items : [];
  return list.filter(isObj);
}

function localesOf(o: Obj): string[] | null {
  return stringList(o.audio_locales) ?? (isObj(o.series_metadata) ? stringList(o.series_metadata.audio_locales) : null);
}

/** Idiomas de audio de una serie. null si la respuesta no tiene una forma conocida. */
export function parseCrAudioLocales(body: unknown): string[] | null {
  if (!isObj(body)) return null;
  const direct = localesOf(body);
  if (direct) return direct;
  const first = rows(body)[0];
  return first ? localesOf(first) : null;
}

export interface CrSeason {
  seasonNumber: number;
  audioLocales: string[];
  /** Episodios de la temporada según Crunchyroll (la mayor entre sus variantes), si lo dice. */
  episodes: number | null;
}

/**
 * Temporadas con sus idiomas; junta las variantes de doblaje con el mismo número.
 * Las temporadas sin ningún dato de idioma se saltean (no sabemos, no es "sin doblaje").
 */
export function parseCrSeasons(body: unknown): CrSeason[] {
  const bySeason = new Map<number, { locales: Set<string>; episodes: number | null }>();
  for (const season of rows(body)) {
    const n = typeof season.season_number === 'number' ? season.season_number : null;
    if (n === null) continue;
    const entry = bySeason.get(n) ?? { locales: new Set<string>(), episodes: null };
    for (const l of stringList(season.audio_locales) ?? []) entry.locales.add(l);
    if (typeof season.audio_locale === 'string') entry.locales.add(season.audio_locale);
    if (Array.isArray(season.versions)) {
      for (const v of season.versions) if (isObj(v) && typeof v.audio_locale === 'string') entry.locales.add(v.audio_locale);
    }
    if (typeof season.number_of_episodes === 'number' && season.number_of_episodes > 0) {
      entry.episodes = Math.max(entry.episodes ?? 0, season.number_of_episodes);
    }
    bySeason.set(n, entry);
  }
  return [...bySeason.entries()]
    .filter(([, e]) => e.locales.size > 0)
    .sort((a, b) => a[0] - b[0])
    .map(([seasonNumber, e]) => ({ seasonNumber, audioLocales: [...e.locales], episodes: e.episodes }));
}

/** Series de una búsqueda: `{ data: [{ items }] }` o `{ items }`. */
export function parseCrSearch(body: unknown): { id: string; title: string; audioLocales: string[] }[] {
  const top = rows(body);
  const items = top.some((r) => Array.isArray(r.items)) ? top.flatMap((r) => rows(r)) : top;
  return items.flatMap((item) => {
    if (item.type !== undefined && item.type !== 'series') return [];
    if (typeof item.id !== 'string' || typeof item.title !== 'string') return [];
    return [{ id: item.id, title: item.title, audioLocales: localesOf(item) ?? [] }];
  });
}

/** Lo que la app le pide a la extensión para consultar el doblaje en Crunchyroll. */
export interface DubRequestItem {
  anilistId: number;
  /** Títulos para buscar si no hay link (el primero es el principal). */
  titles: string[];
  crunchyrollUrl: string | null;
  seasonIndex: number | null;
  /** Episodios según AniList, para confirmar que la temporada de Crunchyroll es la misma. */
  episodes: number | null;
}

export type DubInfoResponse = { ok: true; results: Record<number, CrDubResult> } | { ok: false; error: string };
