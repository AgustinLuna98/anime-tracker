import {
  ARGENTINA_TZ,
  fetchAiringSchedules,
  type AiringItem,
  type ExternalLink,
  type MediaListStatus,
  type RequestOptions,
} from '@anime-tracker/core';
import { providerLink } from './providerLink.ts';

export type CalendarScope = 'following' | 'season';

export const CALENDAR_TZ = ARGENTINA_TZ;
/** Spec §2 y §9: caché de 6 h para "Toda la temporada" (3–5 consultas por semana). */
export const SEASON_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
export const FOLLOWING_STALE_MS = 5 * 60 * 1000;

const SEASON_CACHE_PREFIX = 'anime-tracker.calendar.season.v1.';
const MAX_CACHED_WEEKS = 4;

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

function isValidEntry(value: unknown): value is StoredSeasonEntry {
  if (!value || typeof value !== 'object') return false;
  const v = value as Partial<StoredSeasonEntry>;
  return typeof v.at === 'number' && Number.isFinite(v.at) && Array.isArray(v.items) && typeof v.truncated === 'boolean';
}

function readSeasonMap(userId: number): StoredSeasonMap {
  try {
    const raw = JSON.parse(localStorage.getItem(seasonCacheKey(userId)) ?? 'null');
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out: StoredSeasonMap = {};
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (isValidEntry(v)) out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

export function readSeasonCache(userId: number, weekKey: string, now: number = Date.now()): CalendarWeekResult | null {
  const entry = readSeasonMap(userId)[weekKey];
  if (!entry) return null;
  if (now < entry.at || now - entry.at >= SEASON_CACHE_TTL_MS) return null;
  return { items: entry.items, truncated: entry.truncated, cachedAt: entry.at };
}

export function writeSeasonCache(
  userId: number,
  weekKey: string,
  result: { items: AiringItem[]; truncated: boolean },
  now: number = Date.now(),
): void {
  try {
    const map = readSeasonMap(userId);
    const fresh: [string, StoredSeasonEntry][] = [];
    for (const [k, v] of Object.entries(map)) {
      if (k !== weekKey && now >= v.at && now - v.at < SEASON_CACHE_TTL_MS) fresh.push([k, v]);
    }
    fresh.push([weekKey, { at: now, items: result.items, truncated: result.truncated }]);
    fresh.sort((a, b) => b[1].at - a[1].at);
    const trimmed = Object.fromEntries(fresh.slice(0, MAX_CACHED_WEEKS));
    localStorage.setItem(seasonCacheKey(userId), JSON.stringify(trimmed));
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
  heading: string;
}

export function formatDayLabel(dateKey: string, weekday: number): DayLabel {
  const { month, day } = parseIsoDay(dateKey);
  const fullDay = FULL_WEEKDAYS[weekday] ?? 'Día';
  const shortDay = SHORT_WEEKDAYS[weekday] ?? 'Día';
  const monthShort = SHORT_MONTHS[month] ?? '';
  const dayNum = String(day);
  return { fullDay, shortDay, dayNum, monthShort, heading: `${fullDay} ${dayNum} ${monthShort}` };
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

// ---------------------------------------------------------------- estado en lista y streaming

export interface ListBadge {
  label: string;
  tone: 'accent' | 'warning' | 'success' | 'muted';
}

export function listBadgeFor(item: AiringItem, watchingMap?: Map<number, MediaListStatus>): ListBadge | null {
  const status = watchingMap?.get(item.media.id) ?? item.media.mediaListEntry?.status ?? null;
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

/** Plataformas disponibles en Argentina para no mostrar links bloqueados (p. ej. Hulu o Muse Asia). */
const AR_STREAMING_ORDER = [
  'crunchyroll',
  'netflix',
  'amazon prime video',
  'prime video',
  'disney plus',
  'disney+',
  'max',
  'hbo max',
  'anime onegai',
  'pluto tv',
  'youtube',
];

const ASIA_ONLY_NOTE = /\b(asia|muse asia|ani-one|bilibili|southeast asia|south asia)\b/i;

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
    const rank = AR_STREAMING_ORDER.indexOf(siteKey);
    if (rank < 0) continue;
    if (siteKey === 'youtube' && link.notes && ASIA_ONLY_NOTE.test(link.notes)) continue;
    const domainCheck = siteKey === 'crunchyroll' || siteKey === 'netflix' ? siteKey : undefined;
    const safeUrl = providerLink(link.url, domainCheck);
    if (!safeUrl) continue;
    if (!best || rank < best.rank) best = { rank, site: link.site.trim(), url: safeUrl.href };
  }
  return best ? { site: best.site, url: best.url } : null;
}