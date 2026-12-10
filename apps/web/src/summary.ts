import {
  ARGENTINA_TZ,
  SUMMARY_CACHE_PREFIX,
  clearSummaryCache,
  localDateKey,
  parseMediaCache,
  parseYearCache,
  serializeMediaCache,
  serializeYearCache,
  summaryCacheKey,
  summaryMediaCacheKey,
  yearCacheTotals,
  type FuzzyDay,
  type MediaCache,
  type YearCache,
} from '@anime-tracker/core';

export const SUMMARY_FIRST_ACTIVITY_TTL_MS = 24 * 60 * 60 * 1000;

export const MONTH_SHORT = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'] as const;
export const MONTH_LONG = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
] as const;

function firstActivityCacheKey(userId: number): string {
  return `${SUMMARY_CACHE_PREFIX}v1.${userId}.first`;
}

/** Año actual en hora de Argentina (GMT-3). */
export function currentArgentinaYear(now = Date.now(), timeZone: string = ARGENTINA_TZ): number {
  const [year] = localDateKey(now, timeZone).split('-').map(Number) as [number, number, number];
  return year;
}

/**
 * Año que muestra la tarjeta estacional de Mi lista:
 * diciembre → año en curso; enero → año anterior; resto del año → null.
 */
export function seasonalSummaryYear(now = Date.now(), timeZone: string = ARGENTINA_TZ): number | null {
  const [year, month] = localDateKey(now, timeZone).split('-').map(Number) as [number, number, number];
  if (month === 12) return year;
  if (month === 1) return year - 1;
  return null;
}

/** Limpia todas las claves `anime-tracker.resumen.*` al cerrar o cambiar de sesión. */
export function clearSummaryStorage(): number {
  try {
    return clearSummaryCache(localStorage);
  } catch {
    return 0;
  }
}

export function readYearCache(userId: number, year: number): YearCache | null {
  try {
    const raw = localStorage.getItem(summaryCacheKey(userId, year));
    if (!raw) return null;
    return parseYearCache(JSON.parse(raw), year);
  } catch {
    return null;
  }
}

/**
 * Libera claves de resumen del mismo usuario (primero otros años más viejos y luego medias)
 * para intentar guardar ante `QuotaExceededError`.
 */
function evictSummaryKeysForQuota(userId: number, keepKey: string): boolean {
  try {
    const prefix = `${SUMMARY_CACHE_PREFIX}v1.${userId}.`;
    const mediaKey = summaryMediaCacheKey(userId);
    const otherYears: { key: string; year: number }[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || k === keepKey || !k.startsWith(prefix)) continue;
      const suffix = k.slice(prefix.length);
      if (/^\d{4}$/.test(suffix)) otherYears.push({ key: k, year: Number(suffix) });
    }
    otherYears.sort((a, b) => a.year - b.year);
    for (const item of otherYears) {
      localStorage.removeItem(item.key);
      return true;
    }
    if (keepKey !== mediaKey && localStorage.getItem(mediaKey) !== null) {
      localStorage.removeItem(mediaKey);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

const MAX_QUOTA_EVICTIONS = 24;

/** Guarda la caché de un año; ante QuotaExceededError desaloja claves viejas (años y medias) y si persiste sigue en memoria. */
export function writeYearCache(userId: number, year: number, cache: YearCache): boolean {
  const key = summaryCacheKey(userId, year);
  const serialized = JSON.stringify(serializeYearCache(cache));
  for (let attempt = 0; attempt <= MAX_QUOTA_EVICTIONS; attempt++) {
    try {
      localStorage.setItem(key, serialized);
      return true;
    } catch {
      if (attempt === MAX_QUOTA_EVICTIONS || !evictSummaryKeysForQuota(userId, key)) return false;
    }
  }
  return false;
}

export function removeYearCache(userId: number, year: number): void {
  try {
    localStorage.removeItem(summaryCacheKey(userId, year));
  } catch {
    /* sin almacenamiento disponible */
  }
}

export function readMediaCache(userId: number, now = Date.now()): MediaCache {
  try {
    const raw = localStorage.getItem(summaryMediaCacheKey(userId));
    if (!raw) return { items: {} };
    return parseMediaCache(JSON.parse(raw), now);
  } catch {
    return { items: {} };
  }
}

function trimMediaCache(cache: MediaCache, maxItems: number): MediaCache {
  const sorted = Object.values(cache.items)
    .sort((a, b) => b.at - a.at)
    .slice(0, maxItems);
  return { items: Object.fromEntries(sorted.map((item) => [item.media.id, item])) };
}

/** Guarda la caché de medias; ante QuotaExceededError recorta las más viejas y si falla sigue en memoria. */
export function writeMediaCache(userId: number, cache: MediaCache): boolean {
  const key = summaryMediaCacheKey(userId);
  const candidates = [cache, trimMediaCache(cache, 500), trimMediaCache(cache, 150)];
  for (const candidate of candidates) {
    try {
      localStorage.setItem(key, JSON.stringify(serializeMediaCache(candidate)));
      return true;
    } catch {
      /* intenta con una versión más compacta */
    }
  }
  return false;
}

export function readFirstActivityCache(userId: number, now = Date.now()): { found: true; value: number | null } | { found: false } {
  try {
    const raw = localStorage.getItem(firstActivityCacheKey(userId));
    if (!raw) return { found: false };
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return { found: false };
    const record = parsed as Record<string, unknown>;
    if (record.v !== 1 || typeof record.at !== 'number' || !Number.isSafeInteger(record.at)) return { found: false };
    if (now - record.at >= SUMMARY_FIRST_ACTIVITY_TTL_MS || record.at > now + 60_000) return { found: false };
    const value = record.value;
    if (value === null) return { found: true, value: null };
    if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 946_684_800 && value < 1e11) {
      return { found: true, value };
    }
    return { found: false };
  } catch {
    return { found: false };
  }
}

export function writeFirstActivityCache(userId: number, value: number | null, now = Date.now()): boolean {
  try {
    localStorage.setItem(firstActivityCacheKey(userId), JSON.stringify({ v: 1, at: now, value }));
    return true;
  } catch {
    return false;
  }
}

/** Episodios (sin ráfagas) desde la caché local de un año, sin disparar consultas de red. */
export function cachedYearEpisodeCount(userId: number, year: number, timeZone: string = ARGENTINA_TZ): number | null {
  const cached = readYearCache(userId, year);
  if (!cached) return null;
  const totals = yearCacheTotals(cached, timeZone);
  if (totals.activities === 0) return null;
  let episodes = 0;
  for (const row of totals.rows) {
    if (!row.burst) episodes += row.episodes;
  }
  return episodes;
}

/** Formatea una fecha difusa de AniList en español corto: "14 mar", "Mar 2026" o "2026". */
export function formatFuzzyDate(date: FuzzyDay): string {
  if (date.month && date.month >= 1 && date.month <= 12) {
    const monthName = MONTH_SHORT[date.month - 1]!.toLowerCase();
    if (date.day && date.day >= 1 && date.day <= 31) return `${date.day} ${monthName}`;
    return date.year ? `${MONTH_SHORT[date.month - 1]} ${date.year}` : MONTH_SHORT[date.month - 1]!;
  }
  return date.year ? String(date.year) : '';
}

export function formatEpisodesLabel(count: number): string {
  return count === 1 ? '1 episodio' : `${count.toLocaleString('es-AR')} episodios`;
}

export function formatHoursFromMinutes(minutes: number): number {
  return Math.round(minutes / 60);
}
