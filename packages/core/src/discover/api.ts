import { anilistRequest, type RequestOptions } from '../anilist/client.ts';
import type { StreamingEpisode } from '../anilist/types.ts';
import { buildSeasonChain, currentSeason, sanitizeSynopsis, type SeasonChain } from './media.ts';
import {
  AIRED_SINCE_QUERY,
  AIRING_SCHEDULE_QUERY,
  DISCOVER_HOME_QUERY,
  MEDIA_BY_IDS_QUERY,
  MEDIA_DETAIL_QUERY,
  SEARCH_MEDIA_QUERY,
} from './queries.ts';
import { isMainstreamAiring } from './schedule.ts';
import type {
  AiringItem,
  ChainMedia,
  ExternalLink,
  MediaCard,
  MediaDetail,
  MediaSeason,
  RelationEdgeFull,
} from './types.ts';

/*
 * Funciones de datos de la Etapa 3. Todas usan la cola de AniList de core: respetan el
 * límite, las pausas por 429 y se cancelan con `abortAniListRequests(token)` o `signal`.
 * `token` es opcional: sin sesión no viene `mediaListEntry`.
 */

type Token = string | null | undefined;

// ---------------------------------------------------------------- normalización

type RawCard = Partial<MediaCard> & { id: number; title: MediaCard['title'] };

const ANILIST_IMAGE_DOMAINS = ['anilist.co'] as const;
const STREAMING_THUMB_DOMAINS = ['crunchyroll.com', 'anilist.co'] as const;

function matchesAllowedDomain(hostname: string, domains: readonly string[]): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  return domains.some((domain) => host === domain || host.endsWith(`.${domain}`));
}

function safeHttpsImageFor(url: unknown, domains: readonly string[]): string | null {
  if (typeof url !== 'string' || url.length === 0 || url.length > 2000) return null;
  if (/[\s\\]/.test(url)) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password || parsed.port) return null;
    if (!matchesAllowedDomain(parsed.hostname, domains)) return null;
    return parsed.href;
  } catch {
    return null;
  }
}

/** Solo imágenes HTTPS alojadas en AniList (sin puerto ni credenciales). */
export function anilistImage(url: unknown): string | null {
  return safeHttpsImageFor(url, ANILIST_IMAGE_DOMAINS);
}

/** Solo miniaturas de episodios HTTPS de CDNs esperables (Crunchyroll, AniList). */
export function streamingThumbnailImage(url: unknown): string | null {
  return safeHttpsImageFor(url, STREAMING_THUMB_DOMAINS);
}

/** Alias retrocompatible para imágenes de AniList (portada, banner, relaciones). */
export function httpsImage(url: unknown): string | null {
  return anilistImage(url);
}

function toCard(raw: RawCard): MediaCard {
  return {
    id: raw.id,
    title: raw.title,
    format: raw.format ?? null,
    status: raw.status ?? null,
    episodes: raw.episodes ?? null,
    season: (raw.season as MediaSeason | null | undefined) ?? null,
    seasonYear: raw.seasonYear ?? null,
    coverImage: {
      extraLarge: httpsImage(raw.coverImage?.extraLarge),
      large: httpsImage(raw.coverImage?.large),
      color: raw.coverImage?.color ?? null,
    },
    averageScore: raw.averageScore ?? null,
    genres: raw.genres ?? [],
    isAdult: raw.isAdult ?? false,
    siteUrl: raw.siteUrl ?? null,
    nextAiringEpisode: raw.nextAiringEpisode ?? null,
    mediaListEntry: raw.mediaListEntry ?? null,
  };
}

function toLinks(raw: Partial<ExternalLink>[] | null | undefined): ExternalLink[] {
  return (raw ?? [])
    .filter((l): l is Partial<ExternalLink> & { site: string; url: string } => typeof l?.site === 'string' && typeof l?.url === 'string')
    .map((l) => ({
      site: l.site,
      url: l.url,
      type: l.type ?? null,
      language: l.language ?? null,
      notes: l.notes ?? null,
      isDisabled: l.isDisabled ?? false,
      color: l.color ?? null,
      icon: l.icon ?? null,
    }));
}

/** Solo https: un link raro de la API no llega a la interfaz. */
const httpsOnly = (links: ExternalLink[]) =>
  links.filter((l) => {
    try {
      return new URL(l.url).protocol === 'https:';
    } catch {
      return false;
    }
  });

function toEdges(raw: { edges?: RelationEdgeFull[] | null } | null | undefined): RelationEdgeFull[] {
  return (raw?.edges ?? [])
    .filter((e) => e?.node && typeof e.node.id === 'number')
    .map((e) => ({ ...e, node: { ...e.node, coverImage: { large: httpsImage(e.node.coverImage?.large) } } }));
}

// ---------------------------------------------------------------- búsqueda

export interface SearchFilters {
  /** 'TV' incluye TV_SHORT. null = todos. */
  format?: 'TV' | 'MOVIE' | null;
  /** 'RELEASING' = en emisión, 'FINISHED' = terminado. null = todos. */
  status?: 'RELEASING' | 'FINISHED' | null;
  page?: number;
  perPage?: number;
}

export const SEARCH_MIN_CHARS = 2;

/**
 * Busca animes (sin adultos). Con menos de 2 letras no consulta (devuelve vacío):
 * junto con el debounce de la web cuida el límite de AniList.
 */
export async function searchMedia(
  query: string,
  filters: SearchFilters = {},
  token?: Token,
  opts: RequestOptions = {},
): Promise<{ items: MediaCard[]; hasNextPage: boolean }> {
  const search = query.trim();
  if (search.length < SEARCH_MIN_CHARS) return { items: [], hasNextPage: false };
  const format_in = filters.format === 'TV' ? ['TV', 'TV_SHORT'] : filters.format === 'MOVIE' ? ['MOVIE'] : undefined;
  const data = await anilistRequest<{ Page: { pageInfo: { hasNextPage: boolean } | null; media: RawCard[] } }>(
    SEARCH_MEDIA_QUERY,
    { search, page: filters.page ?? 1, perPage: filters.perPage ?? 20, format_in, status: filters.status ?? undefined },
    token,
    opts,
  );
  return {
    items: (data.Page.media ?? []).filter((m) => !m.isAdult).map(toCard),
    hasNextPage: data.Page.pageInfo?.hasNextPage ?? false,
  };
}

// ---------------------------------------------------------------- Descubrir

export interface DiscoverHome {
  season: { season: MediaSeason; year: number };
  seasonal: MediaCard[];
  trending: MediaCard[];
}

/** Temporada actual (por popularidad) y Tendencias, en una sola consulta. */
export async function fetchDiscoverHome(
  token?: Token,
  opts: RequestOptions & { now?: Date; perPage?: number } = {},
): Promise<DiscoverHome> {
  const season = currentSeason(opts.now);
  const data = await anilistRequest<{ seasonal: { media: RawCard[] }; trending: { media: RawCard[] } }>(
    DISCOVER_HOME_QUERY,
    { season: season.season, seasonYear: season.year, perPage: opts.perPage ?? 20 },
    token,
    opts,
  );
  const clean = (list: RawCard[] | undefined) => (list ?? []).filter((m) => !m.isAdult).map(toCard);
  return { season, seasonal: clean(data.seasonal?.media), trending: clean(data.trending?.media) };
}

// ---------------------------------------------------------------- ficha

type RawDetail = RawCard & {
  type?: string | null;
  bannerImage?: string | null;
  description?: string | null;
  studios?: { nodes?: { name: string }[] | null } | null;
  trailer?: { id: string | null; site: string | null } | null;
  externalLinks?: Partial<ExternalLink>[] | null;
  relations?: { edges?: RelationEdgeFull[] | null } | null;
  recommendations?: { nodes?: { mediaRecommendation: RawCard | null }[] | null } | null;
};

function trailerUrl(trailer: RawDetail['trailer']): string | null {
  if (!trailer?.id || trailer.site?.toLowerCase() !== 'youtube' || !/^[\w-]{6,20}$/.test(trailer.id)) return null;
  return `https://www.youtube.com/watch?v=${trailer.id}`;
}

/** La ficha de un anime: sinopsis saneada, estudio, tráiler, links, relaciones y 6 recomendaciones. */
export async function fetchMediaDetail(id: number, token?: Token, opts: RequestOptions = {}): Promise<MediaDetail> {
  const data = await anilistRequest<{ Media: RawDetail }>(MEDIA_DETAIL_QUERY, { id }, token, opts);
  const m = data.Media;
  return {
    ...toCard(m),
    type: m.type ?? null,
    bannerImage: httpsImage(m.bannerImage),
    synopsis: sanitizeSynopsis(m.description),
    studios: (m.studios?.nodes ?? []).map((s) => s.name).filter(Boolean),
    trailerUrl: trailerUrl(m.trailer),
    externalLinks: httpsOnly(toLinks(m.externalLinks)),
    relations: toEdges(m.relations),
    recommendations: (m.recommendations?.nodes ?? [])
      .map((n) => n.mediaRecommendation)
      .filter((r): r is RawCard => !!r && !r.isAdult)
      .map(toCard),
  };
}

/** Varios animes con sus relaciones (una consulta). */
export async function fetchMediaByIds(ids: number[], token?: Token, opts: RequestOptions = {}): Promise<ChainMedia[]> {
  const unique = [...new Set(ids)].filter((id) => Number.isInteger(id) && id > 0);
  if (unique.length === 0) return [];
  const data = await anilistRequest<{ Page: { media: ChainMedia[] } }>(
    MEDIA_BY_IDS_QUERY,
    { ids: unique, perPage: Math.min(unique.length, 50) },
    token,
    opts,
  );
  return (data.Page.media ?? []).map((m) => ({ ...m, relations: { edges: toEdges(m.relations) } }));
}

/** La ficha como punto de partida de la cadena de temporadas. */
export function detailAsChainMedia(d: MediaDetail): ChainMedia {
  return {
    id: d.id,
    type: d.type,
    format: d.format,
    title: d.title,
    season: d.season,
    seasonYear: d.seasonYear,
    status: d.status,
    episodes: d.episodes,
    coverImage: { large: d.coverImage.large },
    siteUrl: d.siteUrl,
    mediaListEntry: d.mediaListEntry,
    relations: { edges: d.relations },
  };
}

/**
 * "Ver toda la cadena": parte de la ficha y resuelve los extremos desconocidos con UNA
 * consulta (`fetchMediaByIds`), lo que suma hasta 2 niveles más de cada lado (spec §3).
 */
export async function fetchSeasonChain(detail: MediaDetail, token?: Token, opts: RequestOptions = {}): Promise<SeasonChain> {
  const start = detailAsChainMedia(detail);
  const first = buildSeasonChain(start);
  if (first.pendingIds.length === 0) return first;
  const loaded = await fetchMediaByIds(first.pendingIds, token, opts);
  return buildSeasonChain(start, new Map(loaded.map((m) => [m.id, m])));
}

// ---------------------------------------------------------------- calendario y avisos

type RawAiring = Omit<AiringItem, 'media'> & {
  media: Omit<AiringItem['media'], 'externalLinks' | 'mediaListEntry' | 'studios' | 'synopsis' | 'streamingEpisodes'> & {
    description?: string | null;
    studios?: { nodes?: { name: string }[] | null } | null;
    streamingEpisodes?: Partial<StreamingEpisode>[] | null;
    externalLinks?: Partial<ExternalLink>[] | null;
    mediaListEntry?: AiringItem['media']['mediaListEntry'];
  };
};

function toStreamingEpisodes(raw: Partial<StreamingEpisode>[] | null | undefined): StreamingEpisode[] {
  return (raw ?? [])
    .filter((ep): ep is Partial<StreamingEpisode> => !!ep && typeof ep === 'object')
    .map((ep) => ({
      title: typeof ep.title === 'string' ? ep.title : null,
      thumbnail: streamingThumbnailImage(ep.thumbnail),
      url: streamingThumbnailImage(ep.url),
      site: typeof ep.site === 'string' ? ep.site : null,
    }));
}

function toAiring(raw: RawAiring): AiringItem {
  return {
    id: raw.id,
    episode: raw.episode,
    airingAt: raw.airingAt,
    media: {
      id: raw.media.id,
      title: raw.media.title,
      format: raw.media.format ?? null,
      episodes: typeof raw.media.episodes === 'number' ? raw.media.episodes : null,
      isAdult: raw.media.isAdult ?? false,
      coverImage: raw.media.coverImage
        ? { large: httpsImage(raw.media.coverImage.large), color: raw.media.coverImage.color ?? null }
        : null,
      bannerImage: httpsImage(raw.media.bannerImage),
      synopsis: sanitizeSynopsis(raw.media.description),
      genres: (raw.media.genres ?? []).filter((g): g is string => typeof g === 'string' && g.length > 0),
      averageScore: typeof raw.media.averageScore === 'number' ? raw.media.averageScore : null,
      studios: (raw.media.studios?.nodes ?? []).map((s) => s.name).filter(Boolean),
      streamingEpisodes: toStreamingEpisodes(raw.media.streamingEpisodes),
      siteUrl: raw.media.siteUrl ?? null,
      mediaListEntry: raw.media.mediaListEntry ?? null,
      externalLinks: httpsOnly(toLinks(raw.media.externalLinks)),
    },
  };
}

export interface AiringRange {
  /** Desde (segundos, excluido) y hasta (segundos, excluido), como `weekRange`. */
  from: number;
  to: number;
  /** Solo estos animes ("Lo que sigo"). Sin esto: toda la temporada. */
  mediaIds?: number[];
  perPage?: number;
  /** Tope de páginas (cada una es una consulta). */
  maxPages?: number;
}

/**
 * Emisiones en un rango, paginando de a 50. Con `mediaIds` suele ser 1 consulta; para
 * "Toda la temporada" son 3–5 y se descartan adultos y videoclips. `truncated` avisa si
 * quedaron páginas sin leer por el tope.
 */
export async function fetchAiringSchedules(
  range: AiringRange,
  token?: Token,
  opts: RequestOptions = {},
): Promise<{ items: AiringItem[]; truncated: boolean }> {
  if (range.mediaIds && range.mediaIds.length === 0) return { items: [], truncated: false };
  const perPage = range.perPage ?? 50;
  const maxPages = range.maxPages ?? (range.mediaIds ? 2 : 6);
  const items: AiringItem[] = [];
  for (let page = 1; page <= maxPages; page++) {
    const data = await anilistRequest<{ Page: { pageInfo: { hasNextPage: boolean } | null; airingSchedules: RawAiring[] } }>(
      AIRING_SCHEDULE_QUERY,
      { from: range.from, to: range.to, mediaIds: range.mediaIds, page, perPage },
      token,
      opts,
    );
    items.push(...(data.Page.airingSchedules ?? []).map(toAiring));
    if (!data.Page.pageInfo?.hasNextPage) {
      return { items: range.mediaIds ? items : items.filter(isMainstreamAiring), truncated: false };
    }
  }
  return { items: range.mediaIds ? items : items.filter(isMainstreamAiring), truncated: true };
}

/** Cuántos episodios trae como máximo un chequeo de avisos (una sola consulta). */
export const AIRED_PAGE_SIZE = 50;

/**
 * Para avisos y la campanita "Novedades": UNA consulta liviana con los episodios de esos
 * animes emitidos después de `since` y hasta `now` inclusive (ms), en orden de emisión.
 * `truncated` = hubo más de `perPage`: el próximo chequeo sigue desde el último (ver
 * `airedCheckedUntil`).
 */
export async function fetchAiredPage(
  mediaIds: number[],
  since: number,
  now: number,
  token?: Token,
  opts: RequestOptions & { perPage?: number } = {},
): Promise<{ items: AiringItem[]; truncated: boolean }> {
  if (mediaIds.length === 0 || now <= since) return { items: [], truncated: false };
  const { perPage = AIRED_PAGE_SIZE, ...request } = opts;
  const data = await anilistRequest<{ Page: { pageInfo: { hasNextPage: boolean } | null; airingSchedules: RawAiring[] | null } | null }>(
    AIRED_SINCE_QUERY,
    { from: Math.floor(since / 1000), to: Math.floor(now / 1000) + 1, mediaIds, page: 1, perPage },
    token,
    request,
  );
  const raw = (data.Page?.airingSchedules ?? []).filter((r) => r && typeof r.id === 'number' && r.media && typeof r.media.id === 'number');
  return { items: raw.map(toAiring), truncated: data.Page?.pageInfo?.hasNextPage === true };
}

/**
 * Lo mismo que `fetchAiredPage`, solo los episodios. Pasá el resultado por `newAiredEpisodes`
 * (o usá `checkAiredEpisodes`, que hace todo el chequeo).
 */
export async function fetchAiredSince(
  mediaIds: number[],
  since: number,
  now: number,
  token?: Token,
  opts: RequestOptions = {},
): Promise<AiringItem[]> {
  return (await fetchAiredPage(mediaIds, since, now, token, opts)).items;
}
