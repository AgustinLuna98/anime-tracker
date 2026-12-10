import { anilistRequest, type RequestOptions } from '../anilist/client.ts';
import { anilistImage } from '../discover/api.ts';
import { ARGENTINA_TZ, zonedMidnight } from '../discover/schedule.ts';
import type { FuzzyDay, SummaryEntry, SummaryMedia, YearActivity } from './year.ts';

/*
 * Consultas del resumen del año (anexo §2.1 y §2.3). Todo por la cola de AniList de core
 * (límite, pausas por 429, cancelación al cerrar sesión). Lo que llega se valida campo por campo:
 * ids enteros positivos, portadas solo de AniList, colores hex y números en rango.
 */

// ---------------------------------------------------------------- validación

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Id de AniList: entero positivo seguro. */
export const isSummaryId = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v > 0;

const intIn = (v: unknown, min: number, max: number): number | null =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max ? v : null;

const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const text = (v: unknown, max = 300): string | null => (typeof v === 'string' && v.trim() && v.length <= max ? v : null);

/** Segundos Unix: desde 2000 hasta antes de 5138. */
const seconds = (v: unknown): number | null => intIn(v, 946_684_800, 1e11 - 1);

/** Una actividad de lista de AniList (o de la caché) limpia, o null. */
export function parseYearActivity(v: unknown): YearActivity | null {
  if (!isObject(v)) return null;
  const media = isObject(v.media) ? v.media : null;
  const id = v.id;
  const mediaId = media ? media.id : v.mediaId;
  const createdAt = seconds(v.createdAt);
  const status = text(v.status, 40);
  if (!isSummaryId(id) || !isSummaryId(mediaId) || createdAt === null || status === null) return null;
  const progress = typeof v.progress === 'string' && v.progress.length <= 40 ? v.progress : null;
  const source = media ?? v;
  return {
    id,
    mediaId,
    status,
    progress,
    createdAt,
    episodes: intIn(source.episodes, 1, 100_000),
    duration: intIn(source.duration, 1, 1_440),
    format: typeof source.format === 'string' && /^[A-Z_]{1,20}$/.test(source.format) ? source.format : null,
  };
}

function parseFuzzyDay(v: unknown): FuzzyDay | null {
  if (!isObject(v)) return null;
  const year = intIn(v.year, 1900, 9999);
  if (year === null) return null;
  const month = intIn(v.month, 1, 12);
  return { year, month, day: month === null ? null : intIn(v.day, 1, 31) };
}

export function parseSummaryEntry(v: unknown): SummaryEntry | null {
  if (!isObject(v) || !isSummaryId(v.mediaId)) return null;
  if (v.status !== 'COMPLETED' && v.status !== 'REPEATING') return null;
  return {
    mediaId: v.mediaId,
    status: v.status,
    score: typeof v.score === 'number' && Number.isFinite(v.score) && v.score > 0 && v.score <= 100 ? Math.round(v.score) : 0,
    completedAt: parseFuzzyDay(v.completedAt),
  };
}

const names = (v: unknown, max: number): string[] =>
  Array.isArray(v) ? [...new Set(v.map((x) => text(x, 100)).filter((x): x is string => x !== null))].slice(0, max) : [];

/** Un anime de `Page.media` o de la caché, limpio, o null. */
export function parseSummaryMedia(v: unknown): SummaryMedia | null {
  if (!isObject(v) || !isSummaryId(v.id)) return null;
  const title = isObject(v.title) ? v.title : {};
  const cover = isObject(v.coverImage) ? v.coverImage : null;
  const studios = isObject(v.studios) && Array.isArray(v.studios.nodes)
    ? v.studios.nodes.map((s) => (isObject(s) ? s.name : null))
    : v.studios;
  return {
    id: v.id,
    title: { english: text(title.english), romaji: text(title.romaji) },
    cover: anilistImage(cover ? cover.large : v.cover),
    color: (() => {
      const c = cover ? cover.color : v.color;
      return typeof c === 'string' && HEX_COLOR.test(c) ? c : null;
    })(),
    genres: names(v.genres, 20),
    studios: names(studios, 10),
    duration: intIn(v.duration, 1, 1_440),
  };
}

// ---------------------------------------------------------------- actividad del año

export const SUMMARY_ACTIVITY_PER_PAGE = 50;
/** Tope de pedidos por lectura: unos 1,5 min por la cola; lo que falta sigue después. */
export const SUMMARY_MAX_REQUESTS = 40;
/** Tope de ids del mismo segundo que guarda el cursor (id_not_in). */
export const SUMMARY_CURSOR_MAX_IDS = 500;
/** Al refrescar el año en curso se relee el último día: AniList junta actividades seguidas. */
export const SUMMARY_REFRESH_OVERLAP_S = 24 * 60 * 60;

/**
 * Actividad de lista de un rango, de a 50, siempre la página 1: la paginación por número de
 * página de AniList corta antes de tiempo. El cursor avanza por `createdAt` y descarta los ids
 * ya leídos de ese segundo.
 */
export const YEAR_ACTIVITIES_QUERY = /* GraphQL */ `
  query YearActivities($userId: Int, $from: Int, $to: Int, $skip: [Int], $perPage: Int) {
    Page(page: 1, perPage: $perPage) {
      activities(
        userId: $userId
        type: ANIME_LIST
        createdAt_greater: $from
        createdAt_lesser: $to
        id_not_in: $skip
        sort: ID
      ) {
        ... on ListActivity {
          id
          status
          progress
          createdAt
          media { id episodes duration format }
        }
      }
    }
  }
`;

/** Hasta dónde se leyó: el último segundo y los ids de ese segundo. */
export interface ActivityCursor {
  at: number;
  ids: number[];
}

/** Inicio y fin del año (segundos) en la zona: [desde, hasta). */
export function yearBounds(year: number, timeZone: string = ARGENTINA_TZ): { start: number; end: number } {
  return {
    start: zonedMidnight(year, 1, 1, timeZone) / 1000,
    end: zonedMidnight(year + 1, 1, 1, timeZone) / 1000,
  };
}

export interface YearReadOptions extends RequestOptions {
  /** Dónde quedó la lectura anterior (reanudación o refresco). */
  cursor?: ActivityCursor | null;
  /** Pedidos de esta lectura, entre 1 y SUMMARY_MAX_REQUESTS (40); fuera de eso, 40. */
  maxRequests?: number;
  timeZone?: string;
  /** Para la barra "Leyendo tu año…": 0 a 1, según cuánto del año ya se recorrió. */
  onPage?: (page: { activities: YearActivity[]; progress: number; requests: number }) => void;
  now?: number;
}

export interface YearReadResult {
  activities: YearActivity[];
  cursor: ActivityCursor | null;
  /** true: se llegó al final (del año, o a hoy en el año en curso). */
  done: boolean;
  requests: number;
}

function validCursor(c: ActivityCursor | null | undefined, start: number, end: number): ActivityCursor | null {
  if (!c || seconds(c.at) === null || c.at < start || c.at >= end || !Array.isArray(c.ids)) return null;
  return { at: c.at, ids: c.ids.filter(isSummaryId).slice(-SUMMARY_CURSOR_MAX_IDS) };
}

/** Lee la actividad de lista de un año, con tope de pedidos y reanudable con `cursor`. */
export async function readYearActivities(
  token: string,
  userId: number,
  year: number,
  opts: YearReadOptions = {},
): Promise<YearReadResult> {
  const { cursor: previous, maxRequests, timeZone = ARGENTINA_TZ, onPage, now = Date.now(), ...request } = opts;
  const budget =
    Number.isSafeInteger(maxRequests) && maxRequests! > 0 ? Math.min(maxRequests!, SUMMARY_MAX_REQUESTS) : SUMMARY_MAX_REQUESTS;
  const { start, end } = yearBounds(year, timeZone);
  const until = Math.min(end, Math.ceil(now / 1000) + 1);
  let cursor = validCursor(previous, start, end);
  const activities: YearActivity[] = [];
  let requests = 0;

  while (requests < budget) {
    requests++;
    const data = await anilistRequest<{ Page: { activities: unknown[] | null } | null }>(
      YEAR_ACTIVITIES_QUERY,
      {
        userId,
        from: (cursor?.at ?? start) - 1, // createdAt_greater es estricto: -1 incluye ese segundo
        to: end,
        skip: cursor?.ids.length ? cursor.ids : undefined,
        perPage: SUMMARY_ACTIVITY_PER_PAGE,
      },
      token,
      request,
    );
    const raw = data.Page?.activities ?? [];
    const page = raw.map(parseYearActivity).filter((a): a is YearActivity => a !== null && a.createdAt >= start && a.createdAt < end);
    const known = new Set(cursor?.ids ?? []);
    const fresh = page.filter((a) => !known.has(a.id));
    activities.push(...fresh);
    if (fresh.length) {
      const at = Math.max(...fresh.map((a) => a.createdAt));
      const sameSecond = fresh.filter((a) => a.createdAt === at).map((a) => a.id);
      const ids = cursor && cursor.at === at ? [...cursor.ids, ...sameSecond] : sameSecond;
      // Más de 500 en el mismo segundo (no pasa en la práctica): recortar ids haría releer los
      // viejos en ciclo, así que se pasa al segundo siguiente y se pierde el resto de ese segundo.
      cursor = ids.length > SUMMARY_CURSOR_MAX_IDS ? { at: at + 1, ids: [] } : { at, ids };
    }
    const progress = cursor ? Math.min(1, Math.max(0, (cursor.at - start) / Math.max(1, until - start))) : 0;
    // El salto de segundo en el último segundo del año deja `cursor.at === end`: no queda nada por leer
    // (y validCursor descartaría ese cursor al reanudar, releyendo el año entero).
    const finished = raw.length < SUMMARY_ACTIVITY_PER_PAGE || fresh.length === 0 || (cursor !== null && cursor.at >= end);
    onPage?.({ activities: fresh, progress: finished ? 1 : progress, requests });
    if (finished) return { activities, cursor, done: true, requests };
  }
  return { activities, cursor, done: false, requests };
}

/** Desde dónde refrescar el año en curso: el último día leído otra vez (sin ids a saltear). */
export function refreshCursor(cursor: ActivityCursor | null): ActivityCursor | null {
  return cursor ? { at: Math.max(0, cursor.at - SUMMARY_REFRESH_OVERLAP_S), ids: [] } : null;
}

/** Junta lo guardado con lo nuevo: una actividad por id (la más reciente gana). */
export function mergeYearActivities(saved: readonly YearActivity[], fresh: readonly YearActivity[]): YearActivity[] {
  const byId = new Map<number, YearActivity>();
  for (const a of [...saved, ...fresh]) byId.set(a.id, a);
  return [...byId.values()].sort((a, b) => a.createdAt - b.createdAt || a.id - b.id);
}

/** La primera actividad de lista (para los años del selector), en segundos, o null. */
export const FIRST_ACTIVITY_QUERY = /* GraphQL */ `
  query FirstActivity($userId: Int) {
    Page(page: 1, perPage: 1) {
      activities(userId: $userId, type: ANIME_LIST, sort: ID) {
        ... on ListActivity { createdAt }
      }
    }
  }
`;

export async function fetchFirstActivityAt(token: string, userId: number, opts: RequestOptions = {}): Promise<number | null> {
  const data = await anilistRequest<{ Page: { activities: unknown[] | null } | null }>(FIRST_ACTIVITY_QUERY, { userId }, token, opts);
  const first = data.Page?.activities?.[0];
  return isObject(first) ? seconds(first.createdAt) : null;
}

// ---------------------------------------------------------------- entradas, medias y "Desde siempre"

export const SUMMARY_ENTRIES_QUERY = /* GraphQL */ `
  query SummaryEntries($userId: Int, $chunk: Int, $perChunk: Int) {
    MediaListCollection(userId: $userId, type: ANIME, status_in: [COMPLETED, REPEATING], chunk: $chunk, perChunk: $perChunk) {
      hasNextChunk
      lists {
        entries {
          mediaId
          status
          score(format: POINT_100)
          completedAt { year month day }
        }
      }
    }
  }
`;

const ENTRIES_PER_CHUNK = 500;
const ENTRIES_MAX_REQUESTS = 10;

/** Lo terminado y en rewatch (nota sobre 100 y fecha de fin), sin repetir las listas personalizadas. */
export async function fetchYearEntries(token: string, userId: number, opts: RequestOptions = {}): Promise<SummaryEntry[]> {
  const byId = new Map<number, SummaryEntry>();
  for (let chunk = 1; chunk <= ENTRIES_MAX_REQUESTS; chunk++) {
    const data = await anilistRequest<{
      MediaListCollection: { hasNextChunk: boolean | null; lists: ({ entries: unknown[] | null } | null)[] | null } | null;
    }>(SUMMARY_ENTRIES_QUERY, { userId, chunk, perChunk: ENTRIES_PER_CHUNK }, token, opts);
    const collection = data.MediaListCollection;
    for (const list of collection?.lists ?? []) {
      for (const raw of list?.entries ?? []) {
        const entry = parseSummaryEntry(raw);
        if (entry && !byId.has(entry.mediaId)) byId.set(entry.mediaId, entry);
      }
    }
    if (collection?.hasNextChunk !== true) break;
  }
  return [...byId.values()];
}

export const SUMMARY_MEDIA_QUERY = /* GraphQL */ `
  query SummaryMedia($ids: [Int], $perPage: Int) {
    Page(page: 1, perPage: $perPage) {
      media(id_in: $ids, type: ANIME) {
        id
        title { english romaji }
        coverImage { large color }
        genres
        studios(isMain: true) { nodes { name } }
        duration
      }
    }
  }
`;

export const SUMMARY_MEDIA_PER_PAGE = 50;

/** Géneros, estudios, portada y duración: 1 pedido cada 50 animes. */
export async function fetchSummaryMedia(token: string, ids: Iterable<number>, opts: RequestOptions = {}): Promise<SummaryMedia[]> {
  const unique = [...new Set([...ids].filter(isSummaryId))];
  const out: SummaryMedia[] = [];
  for (let i = 0; i < unique.length; i += SUMMARY_MEDIA_PER_PAGE) {
    const batch = unique.slice(i, i + SUMMARY_MEDIA_PER_PAGE);
    const data = await anilistRequest<{ Page: { media: unknown[] | null } | null }>(
      SUMMARY_MEDIA_QUERY,
      { ids: batch, perPage: SUMMARY_MEDIA_PER_PAGE },
      token,
      opts,
    );
    const wanted = new Set(batch);
    for (const raw of data.Page?.media ?? []) {
      const media = parseSummaryMedia(raw);
      if (media && wanted.has(media.id)) out.push(media);
    }
  }
  return out;
}

export const LIFETIME_STATS_QUERY = /* GraphQL */ `
  query LifetimeStats($userId: Int) {
    User(id: $userId) {
      statistics { anime { count minutesWatched episodesWatched } }
    }
  }
`;

export interface LifetimeStats {
  count: number;
  minutesWatched: number;
  episodesWatched: number;
}

/** Recuadro "Desde siempre" (`User.statistics.anime`): 1 pedido. */
export async function fetchLifetimeStats(token: string, userId: number, opts: RequestOptions = {}): Promise<LifetimeStats | null> {
  const data = await anilistRequest<{ User: { statistics: { anime: unknown } | null } | null }>(LIFETIME_STATS_QUERY, { userId }, token, opts);
  const anime = data.User?.statistics?.anime;
  if (!isObject(anime)) return null;
  const n = (v: unknown) => intIn(v, 0, Number.MAX_SAFE_INTEGER) ?? 0;
  return { count: n(anime.count), minutesWatched: n(anime.minutesWatched), episodesWatched: n(anime.episodesWatched) };
}
