import {
  ARGENTINA_TZ,
  anilistImage,
  fetchAiringSchedules,
  streamingThumbnailImage,
  type AiringItem,
  type ExternalLink,
  type ListEntryState,
  type MediaListStatus,
  type RequestOptions,
  type StreamingEpisode,
} from '@anime-tracker/core';
import { ASIA_ONLY_STREAM_NOTE, arPlatformMeta, hasKnownProviderDomains, providerLink } from './providerLink.ts';

export type CalendarScope = 'following' | 'season';

export const CALENDAR_TZ = ARGENTINA_TZ;
/** Spec §2 y §9: caché de 6 h para "Toda la temporada" (3–5 consultas por semana). */
export const SEASON_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
export const FOLLOWING_STALE_MS = 5 * 60 * 1000;

export const SEASON_CACHE_PREFIX = 'anime-tracker.calendar.season.v3.';
const LEGACY_SEASON_CACHE_PREFIXES = [
  'anime-tracker.calendar.season.v1.',
  'anime-tracker.calendar.season.v2.',
] as const;
export const MAX_CACHED_WEEKS = 2;
export const MAX_CACHED_SYNOPSIS_CHARS = 320;

export const HOVER_OPEN_DELAY_MS = 300;
export const HOVER_CLOSE_DELAY_MS = 120;

const VALID_LIST_STATUSES = new Set<string>(['CURRENT', 'PLANNING', 'COMPLETED', 'DROPPED', 'PAUSED', 'REPEATING']);
const VALID_LINK_TYPES = new Set<string>(['STREAMING', 'INFO', 'SOCIAL']);

export interface CalendarWeekResult {
  items: AiringItem[];
  truncated: boolean;
  cachedAt: number;
}

interface StoredSeasonEntry {
  at: number;
  items: AiringItem[];
  truncated: boolean;
}

type StoredSeasonMap = Record<string, StoredSeasonEntry>;

function seasonCacheKey(userId: number): string {
  return `${SEASON_CACHE_PREFIX}${userId}`;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function isPositiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function isValidExternalLink(value: unknown): value is ExternalLink {
  if (!isPlainObject(value)) return false;
  if (typeof value.site !== 'string' || typeof value.url !== 'string') return false;
  if (!providerLink(value.url)) return false;
  if (value.type !== null && (typeof value.type !== 'string' || !VALID_LINK_TYPES.has(value.type))) return false;
  return (
    typeof value.isDisabled === 'boolean' &&
    isNullableString(value.language) &&
    isNullableString(value.notes) &&
    isNullableString(value.color) &&
    isNullableString(value.icon)
  );
}

function isValidStreamingEpisode(value: unknown): value is StreamingEpisode {
  if (!isPlainObject(value)) return false;
  if (
    !isNullableString(value.title) ||
    !isNullableString(value.thumbnail) ||
    !isNullableString(value.url) ||
    !isNullableString(value.site)
  ) {
    return false;
  }
  if (value.thumbnail !== null && !streamingThumbnailImage(value.thumbnail)) return false;
  if (value.url !== null && !streamingThumbnailImage(value.url)) return false;
  return true;
}

function isValidAiringItem(value: unknown): value is AiringItem {
  if (!isPlainObject(value)) return false;
  if (!isPositiveInt(value.id)) return false;
  if (typeof value.episode !== 'number' || !Number.isFinite(value.episode) || value.episode < 0) return false;
  if (typeof value.airingAt !== 'number' || !Number.isFinite(value.airingAt) || value.airingAt < 0) return false;

  const media = value.media;
  if (!isPlainObject(media) || !isPositiveInt(media.id)) return false;
  if (!isPlainObject(media.title)) return false;
  const title = media.title;
  if (
    !isNullableString(title.romaji) ||
    !isNullableString(title.english) ||
    !isNullableString(title.native) ||
    !isNullableString(title.userPreferred)
  ) {
    return false;
  }
  if (!isNullableString(media.format) || typeof media.isAdult !== 'boolean') return false;

  if (media.episodes !== undefined && media.episodes !== null) {
    if (typeof media.episodes !== 'number' || !Number.isFinite(media.episodes) || media.episodes < 0) return false;
  }

  if (media.coverImage !== null) {
    if (!isPlainObject(media.coverImage)) return false;
    if (!isNullableString(media.coverImage.large) || !isNullableString(media.coverImage.color)) return false;
    if (media.coverImage.large !== null && !anilistImage(media.coverImage.large)) return false;
  }

  if (media.bannerImage !== undefined && media.bannerImage !== null) {
    if (typeof media.bannerImage !== 'string' || !anilistImage(media.bannerImage)) return false;
  }
  if (media.synopsis !== undefined && typeof media.synopsis !== 'string') return false;
  if (media.genres !== undefined && (!Array.isArray(media.genres) || !media.genres.every((g) => typeof g === 'string'))) {
    return false;
  }
  if (media.averageScore !== undefined && media.averageScore !== null && typeof media.averageScore !== 'number') {
    return false;
  }
  if (media.studios !== undefined && (!Array.isArray(media.studios) || !media.studios.every((s) => typeof s === 'string'))) {
    return false;
  }
  if (media.streamingEpisodes !== undefined) {
    if (!Array.isArray(media.streamingEpisodes) || !media.streamingEpisodes.every(isValidStreamingEpisode)) return false;
  }

  if (!isNullableString(media.siteUrl)) return false;
  if (media.siteUrl !== null && !providerLink(media.siteUrl, 'anilist')) return false;

  if (media.mediaListEntry !== null) {
    if (!isPlainObject(media.mediaListEntry)) return false;
    const { status, progress } = media.mediaListEntry;
    if (typeof status !== 'string' || !VALID_LIST_STATUSES.has(status)) return false;
    if (typeof progress !== 'number' || !Number.isFinite(progress) || progress < 0) return false;
  }

  if (!Array.isArray(media.externalLinks) || !media.externalLinks.every(isValidExternalLink)) return false;
  return true;
}

function isValidEntry(value: unknown): value is StoredSeasonEntry {
  if (!isPlainObject(value)) return false;
  if (typeof value.at !== 'number' || !Number.isFinite(value.at)) return false;
  if (typeof value.truncated !== 'boolean') return false;
  if (!Array.isArray(value.items)) return false;
  return value.items.every(isValidAiringItem);
}

const ISO_DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

function readSeasonMap(userId: number): StoredSeasonMap {
  const out = Object.create(null) as StoredSeasonMap;
  try {
    const raw = JSON.parse(localStorage.getItem(seasonCacheKey(userId)) ?? 'null');
    if (!isPlainObject(raw)) return out;
    for (const [k, v] of Object.entries(raw)) {
      if (ISO_DATE_KEY.test(k) && isValidEntry(v)) out[k] = v;
    }
    return out;
  } catch {
    return out;
  }
}

export function clearSeasonCache(): void {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (
        k &&
        (k.startsWith(SEASON_CACHE_PREFIX) || LEGACY_SEASON_CACHE_PREFIXES.some((prefix) => k.startsWith(prefix)))
      ) {
        keys.push(k);
      }
    }
    for (const k of keys) localStorage.removeItem(k);
  } catch {
    /* sin almacenamiento disponible */
  }
}

/**
 * Compacta un `AiringItem` antes de guardarlo en localStorage: conserva solo la
 * miniatura ganadora (de host permitido), recorta la sinopsis en texto plano,
 * limita géneros/estudio y omite `externalLinks` que el calendario no usa.
 */
export function compactAiringItem(item: AiringItem): AiringItem {
  const chosenThumb = pickEpisodeThumbnail(item);
  const compactStreams: StreamingEpisode[] =
    chosenThumb?.kind === 'episode'
      ? [{ title: `Episode ${item.episode}`, thumbnail: chosenThumb.src, url: null, site: null }]
      : [];

  const plainSynopsis = synopsisPlainText(item.media.synopsis);
  const trimmedSynopsis =
    plainSynopsis.length > MAX_CACHED_SYNOPSIS_CHARS
      ? `${plainSynopsis.slice(0, MAX_CACHED_SYNOPSIS_CHARS - 1).trimEnd()}…`
      : plainSynopsis;

  const coverLarge = anilistImage(item.media.coverImage?.large);
  const banner = anilistImage(item.media.bannerImage);
  const safeSiteUrl = item.media.siteUrl && providerLink(item.media.siteUrl, 'anilist') ? item.media.siteUrl : null;

  return {
    id: item.id,
    episode: item.episode,
    airingAt: item.airingAt,
    media: {
      id: item.media.id,
      title: {
        romaji: item.media.title.romaji,
        english: item.media.title.english,
        native: item.media.title.native,
        userPreferred: item.media.title.userPreferred,
      },
      format: item.media.format,
      episodes: item.media.episodes ?? null,
      isAdult: item.media.isAdult,
      coverImage: coverLarge || item.media.coverImage?.color
        ? { large: coverLarge, color: item.media.coverImage?.color ?? null }
        : null,
      bannerImage: banner,
      synopsis: trimmedSynopsis,
      genres: (item.media.genres ?? []).slice(0, 4),
      averageScore: item.media.averageScore ?? null,
      studios: (item.media.studios ?? []).slice(0, 1),
      streamingEpisodes: compactStreams,
      siteUrl: safeSiteUrl,
      mediaListEntry: item.media.mediaListEntry
        ? { status: item.media.mediaListEntry.status, progress: item.media.mediaListEntry.progress }
        : null,
      externalLinks: [],
    },
  };
}

export function readSeasonCache(userId: number, weekKey: string, now = Date.now()): CalendarWeekResult | null {
  if (!ISO_DATE_KEY.test(weekKey)) return null;
  const map = readSeasonMap(userId);
  const entry = map[weekKey];
  if (!entry || now - entry.at >= SEASON_CACHE_TTL_MS) return null;
  return { items: entry.items, truncated: entry.truncated, cachedAt: entry.at };
}

export function writeSeasonCache(
  userId: number,
  weekKey: string,
  data: { items: AiringItem[]; truncated: boolean },
  now = Date.now(),
): void {
  if (!ISO_DATE_KEY.test(weekKey)) return;
  try {
    const key = seasonCacheKey(userId);
    const map = readSeasonMap(userId);
    map[weekKey] = {
      at: now,
      items: data.items.map(compactAiringItem),
      truncated: data.truncated,
    };
    const candidates = Object.entries(map)
      .filter(([, entry]) => now - entry.at < SEASON_CACHE_TTL_MS)
      .sort((a, b) => b[1].at - a[1].at)
      .slice(0, MAX_CACHED_WEEKS);

    while (candidates.length > 0) {
      try {
        localStorage.setItem(key, JSON.stringify(Object.fromEntries(candidates)));
        return;
      } catch {
        // Ante QuotaExceededError, desalojamos la semana más vieja y reintentamos.
        candidates.pop();
      }
    }
    try {
      localStorage.removeItem(key);
    } catch {
      /* sin almacenamiento disponible */
    }
  } catch {
    /* sin almacenamiento disponible */
  }
}

export async function loadSeasonWeek(
  userId: number,
  week: { start: number; end: number; days: string[] },
  token: string,
  opts: RequestOptions & { forceRefresh?: boolean; now?: number } = {},
): Promise<CalendarWeekResult> {
  const weekKey = week.days[0] ?? String(week.start);
  const now = opts.now ?? Date.now();
  if (!opts.forceRefresh) {
    const cached = readSeasonCache(userId, weekKey, now);
    if (cached) return cached;
  }
  const { items, truncated } = await fetchAiringSchedules(
    { from: week.start - 1, to: week.end },
    token,
    { signal: opts.signal },
  );
  const fetchedAt = opts.now ?? Date.now();
  writeSeasonCache(userId, weekKey, { items, truncated }, fetchedAt);
  return { items, truncated, cachedAt: fetchedAt };
}

export async function loadFollowingWeek(
  mediaIds: number[],
  week: { start: number; end: number },
  token: string,
  opts: RequestOptions = {},
): Promise<CalendarWeekResult> {
  const { items, truncated } = await fetchAiringSchedules(
    { from: week.start - 1, to: week.end, mediaIds },
    token,
    opts,
  );
  return { items, truncated, cachedAt: Date.now() };
}

// ---------------------------------------------------------------- fechas (es-AR determinista)

const FULL_WEEKDAYS = ['', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'] as const;
const SHORT_WEEKDAYS = ['', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'] as const;
const SHORT_MONTHS = ['', 'ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'] as const;

function parseIsoDay(dateKey: string): { year: number; month: number; day: number } {
  const [y, m, d] = dateKey.split('-').map(Number) as [number, number, number];
  return { year: y, month: m, day: d };
}

export interface DayLabel {
  fullDay: string;
  shortDay: string;
  dayNum: string;
  monthShort: string;
  shortDate: string;
  heading: string;
}

export function formatDayLabel(dateKey: string, weekday: number): DayLabel {
  const { month, day } = parseIsoDay(dateKey);
  const fullDay = FULL_WEEKDAYS[weekday] ?? 'Día';
  const shortDay = SHORT_WEEKDAYS[weekday] ?? 'Día';
  const monthShort = SHORT_MONTHS[month] ?? '';
  const dayNum = String(day);
  return {
    fullDay,
    shortDay,
    dayNum,
    monthShort,
    shortDate: `${dayNum} ${monthShort}`,
    heading: `${fullDay} ${dayNum} ${monthShort}`,
  };
}

export function formatWeekRangeLabel(days: string[]): string {
  if (days.length === 0) return '';
  const first = parseIsoDay(days[0]!);
  const last = parseIsoDay(days[days.length - 1]!);
  const m1 = SHORT_MONTHS[first.month] ?? '';
  const m2 = SHORT_MONTHS[last.month] ?? '';
  if (first.year !== last.year) return `${first.day} ${m1} ${first.year} – ${last.day} ${m2} ${last.year}`;
  if (first.month === last.month) return `${first.day} – ${last.day} ${m2}`;
  return `${first.day} ${m1} – ${last.day} ${m2}`;
}

export function japanAiringText(airingAt: number, nowMs: number): string {
  return airingAt * 1000 <= nowMs ? 'Salió en Japón' : 'Sale en Japón';
}

// ---------------------------------------------------------------- miniaturas, temporada, marcas

/** Extrae el número de episodio desde el título de `streamingEpisodes` de AniList. */
export function extractEpisodeNumberFromTitle(title: string | null | undefined): number | null {
  if (!title) return null;
  const explicit = title.match(/(?:episode|episodio|ep\.?|#)\s*0*(\d{1,4})\b/i);
  if (explicit) return Number(explicit[1]);
  const sxe = title.match(/\bS\d+\s*E0*(\d{1,4})\b/i);
  if (sxe) return Number(sxe[1]);
  const leading = title.match(/^\s*0*(\d{1,4})\s*(?:[-–—:.]|$)/);
  if (leading) return Number(leading[1]);
  return null;
}

export interface EpisodeThumbnail {
  src: string;
  kind: 'episode' | 'banner' | 'cover';
}

/**
 * Devuelve la cadena ordenada de respaldos válidos para la miniatura 16:9:
 * 1. `streamingEpisodes` del episodio correspondiente (o el más reciente), solo de CDN permitido.
 * 2. `bannerImage` de AniList.
 * 3. `coverImage.large` de AniList (se recorta en 16:9 con desenfoque de fondo).
 */
export function episodeThumbnailChain(item: AiringItem): EpisodeThumbnail[] {
  const out: EpisodeThumbnail[] = [];
  const seen = new Set<string>();
  const push = (src: string | null, kind: EpisodeThumbnail['kind']) => {
    if (!src || seen.has(src)) return;
    seen.add(src);
    out.push({ src, kind });
  };

  const streams = (item.media.streamingEpisodes ?? [])
    .map((ep, index) => ({
      index,
      num: extractEpisodeNumberFromTitle(ep.title),
      src: streamingThumbnailImage(ep.thumbnail),
    }))
    .filter((ep): ep is { index: number; num: number | null; src: string } => ep.src !== null);

  if (streams.length > 0) {
    const exact = streams.find((ep) => ep.num === item.episode);
    if (exact) {
      push(exact.src, 'episode');
    } else {
      const numbered = streams.filter((ep): ep is { index: number; num: number; src: string } => ep.num !== null);
      if (numbered.length > 0) {
        const upToCurrent = numbered.filter((ep) => ep.num <= item.episode).sort((a, b) => b.num - a.num);
        const best = upToCurrent[0] ?? [...numbered].sort((a, b) => b.num - a.num)[0]!;
        push(best.src, 'episode');
      } else {
        push(streams[streams.length - 1]!.src, 'episode');
      }
    }
  }

  push(anilistImage(item.media.bannerImage), 'banner');
  push(anilistImage(item.media.coverImage?.large), 'cover');
  return out;
}

/** Primera miniatura válida de la cadena de respaldo 16:9. */
export function pickEpisodeThumbnail(item: AiringItem): EpisodeThumbnail | null {
  return episodeThumbnailChain(item)[0] ?? null;
}

/** Detecta el número de temporada a partir de los títulos de AniList (p. ej. "Season 2", "2nd Season", "S2"). */
export function extractSeasonNumber(title: AiringItem['media']['title']): number | null {
  const candidates = [title.english, title.userPreferred, title.romaji].filter((t): t is string => !!t);
  const patterns = [
    /\b(?:season|temporada)\s+(\d{1,2})\b/i,
    /\b(\d{1,2})(?:nd|rd|th)\s+season\b/i,
    /\bS(\d{1,2})\b/,
  ];
  for (const text of candidates) {
    for (const pattern of patterns) {
      const match = text.match(pattern);
      if (match) {
        const n = Number(match[1]);
        if (Number.isInteger(n) && n >= 1 && n <= 30) return n;
      }
    }
  }
  return null;
}

/** "T2 · Ep 10" si hay temporada conocida en el título, o "Ep 10" si no. */
export function formatEpisodeCode(item: AiringItem): string {
  const season = extractSeasonNumber(item.media.title);
  return season ? `T${season} · Ep ${item.episode}` : `Ep ${item.episode}`;
}

export interface ReleaseMark {
  kind: 'premiere' | 'finale';
  label: string;
}

/** "Estreno" si es el episodio 1; "Final" si es el último episodio conocido (> 1). */
export function episodeReleaseMark(item: AiringItem): ReleaseMark | null {
  if (item.episode === 1) return { kind: 'premiere', label: 'Estreno' };
  const total = item.media.episodes;
  if (typeof total === 'number' && total > 1 && item.episode === total) {
    return { kind: 'finale', label: 'Final' };
  }
  return null;
}

// ---------------------------------------------------------------- estado en lista, progreso, sinopsis

export interface ListBadge {
  label: string;
  tone: 'accent' | 'warning' | 'success' | 'muted';
}

export function listEntryFor(
  item: AiringItem,
  watchingMap?: Map<number, ListEntryState>,
): ListEntryState | null {
  return watchingMap?.get(item.media.id) ?? item.media.mediaListEntry ?? null;
}

export function listBadgeFor(
  item: AiringItem,
  watchingMap?: Map<number, MediaListStatus | ListEntryState>,
): ListBadge | null {
  const mapped = watchingMap?.get(item.media.id);
  const status = typeof mapped === 'string' ? mapped : (mapped?.status ?? item.media.mediaListEntry?.status ?? null);
  switch (status) {
    case 'CURRENT':
    case 'REPEATING':
      return { label: 'Sigo', tone: 'accent' };
    case 'PAUSED':
      return { label: 'En pausa', tone: 'warning' };
    case 'PLANNING':
      return { label: 'Pendiente', tone: 'muted' };
    case 'COMPLETED':
      return { label: 'Completado', tone: 'success' };
    case 'DROPPED':
      return { label: 'Abandonado', tone: 'muted' };
    default:
      return null;
  }
}

export interface ListProgressSummary {
  statusLabel: string;
  progressText: string;
  tone: ListBadge['tone'];
}

export function listProgressSummary(entry: ListEntryState | null): ListProgressSummary | null {
  if (!entry) return null;
  const statusMeta: Record<MediaListStatus, { label: string; tone: ListBadge['tone'] }> = {
    CURRENT: { label: 'Viendo', tone: 'accent' },
    REPEATING: { label: 'Reviendo', tone: 'accent' },
    PAUSED: { label: 'En pausa', tone: 'warning' },
    PLANNING: { label: 'Pendiente', tone: 'muted' },
    COMPLETED: { label: 'Completado', tone: 'success' },
    DROPPED: { label: 'Abandonado', tone: 'muted' },
  };
  const meta = statusMeta[entry.status];
  const progressText =
    entry.progress > 0
      ? `Vas por el ep ${entry.progress}`
      : entry.status === 'PLANNING'
        ? 'En tu lista'
        : 'Vas por el ep 0';
  return { statusLabel: meta.label, progressText, tone: meta.tone };
}

const ENTITY_MAP = new Map<string, string>([
  ['&amp;', '&'],
  ['&lt;', '<'],
  ['&gt;', '>'],
  ['&quot;', '"'],
  ['&apos;', "'"],
  ['&nbsp;', ' '],
  ['&mdash;', '—'],
  ['&ndash;', '–'],
  ['&hellip;', '…'],
  ['&lsquo;', '‘'],
  ['&rsquo;', '’'],
  ['&ldquo;', '“'],
  ['&rdquo;', '”'],
]);

function decodeNumericEntity(match: string, hex: string | undefined, dec: string | undefined): string {
  const code = hex ? Number.parseInt(hex, 16) : Number.parseInt(dec ?? '', 10);
  if (!Number.isInteger(code) || code < 0x20 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) {
    return match;
  }
  return String.fromCodePoint(code);
}

/** Convierte la sinopsis saneada a texto plano limpio decodificando entidades nombradas y numéricas. */
export function synopsisPlainText(synopsis: string | null | undefined): string {
  if (!synopsis) return '';
  return synopsis
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&#(?:x([0-9a-fA-F]{1,6})|(\d{1,7}));/g, decodeNumericEntity)
    .replace(/&(?:amp|lt|gt|quot|apos|nbsp|mdash|ndash|hellip|lsquo|rsquo|ldquo|rdquo);/g, (m) => ENTITY_MAP.get(m) ?? m)
    .replace(/\s+/g, ' ')
    .trim();
}

// ---------------------------------------------------------------- posicionamiento del hover card

export interface HoverCardRect {
  top: number;
  left: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export function computeHoverCardPosition(
  trigger: HoverCardRect,
  viewport: { width: number; height: number },
  card: { width: number; height: number },
  margin = 12,
): { top: number; left: number; side: 'right' | 'left' } {
  const spaceRight = viewport.width - trigger.right - margin;
  const side: 'right' | 'left' = spaceRight >= card.width + margin ? 'right' : 'left';
  const rawLeft = side === 'right' ? trigger.right + margin : trigger.left - card.width - margin;
  const maxLeft = Math.max(margin, viewport.width - card.width - margin);
  const left = Math.min(maxLeft, Math.max(margin, Math.round(rawLeft)));

  const maxTop = Math.max(margin, viewport.height - card.height - margin);
  const top = Math.min(maxTop, Math.max(margin, Math.round(trigger.top - 8)));

  return { top, left, side };
}

// ---------------------------------------------------------------- streaming (compatibilidad)

export interface StreamingTarget {
  site: string;
  url: string;
}

export function pickStreamingLink(links: ExternalLink[] | null | undefined): StreamingTarget | null {
  if (!links?.length) return null;
  let best: { rank: number; site: string; url: string } | null = null;
  for (const link of links) {
    if (link.isDisabled || link.type !== 'STREAMING') continue;
    const siteKey = link.site.trim().toLowerCase();
    const meta = arPlatformMeta(siteKey);
    if (!meta || !hasKnownProviderDomains(siteKey)) continue;
    if (meta.id === 'youtube' && link.notes && ASIA_ONLY_STREAM_NOTE.test(link.notes)) continue;
    const safeUrl = providerLink(link.url, siteKey);
    if (!safeUrl) continue;
    if (!best || meta.rank < best.rank) best = { rank: meta.rank, site: link.site.trim(), url: safeUrl.href };
  }
  return best ? { site: best.site, url: best.url } : null;
}
