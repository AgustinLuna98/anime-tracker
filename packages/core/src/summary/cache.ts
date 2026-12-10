import { ARGENTINA_TZ } from '../discover/schedule.ts';
import { SUMMARY_CURSOR_MAX_IDS, isSummaryId, parseSummaryMedia, parseYearActivity, type ActivityCursor } from './api.ts';
import { yearTotals, type SummaryMedia, type YearActivity, type YearTotals, type YearTotalsRow } from './year.ts';

/*
 * Caché del resumen en localStorage (anexo §2.3), una clave por usuario y año:
 * - año pasado leído entero: sus totales por anime y mes, para siempre ("Recalcular" la borra);
 * - año en curso, o una lectura cortada: las actividades compactas y el cursor, para seguir o
 *   refrescar solo lo nuevo. El año en curso vale 12 h.
 * Medias (géneros, estudios, duración, portada) aparte, 30 días cada una.
 * Todo lo que se lee se valida campo por campo; si algo no cierra, se descarta.
 */

export const SUMMARY_CURRENT_MAX_AGE_MS = 12 * 60 * 60 * 1000;
export const SUMMARY_MEDIA_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
/** Tope de medias guardadas (las más viejas se van primero). */
export const SUMMARY_MEDIA_MAX = 3_000;
/** Tope de actividades guardadas por año (~2.000 en un año con mucho uso). */
export const SUMMARY_ACTIVITIES_MAX = 20_000;

export function summaryCacheKey(userId: number, year: number): string {
  return `anime-tracker.resumen.v1.${userId}.${year}`;
}

export function summaryMediaCacheKey(userId: number): string {
  return `anime-tracker.resumen.v1.${userId}.medias`;
}

/** Prefijo de todas las claves del resumen (cualquier versión y usuario). */
export const SUMMARY_CACHE_PREFIX = 'anime-tracker.resumen.';

/** Lo mínimo de `Storage` para borrar (localStorage o un doble en los tests). */
export interface SummaryCacheStorage {
  readonly length: number;
  key(index: number): string | null;
  removeItem(key: string): void;
}

/**
 * Borra todas las claves del resumen (`anime-tracker.resumen.*`, de cualquier usuario y versión):
 * para cerrar o cambiar de sesión. Devuelve cuántas borró. No toca otras claves.
 * Ojo: el parámetro no se llama `storage` a propósito; WXT importa solo ese nombre en la extensión.
 */
export function clearSummaryCache(store: SummaryCacheStorage): number {
  const keys: string[] = [];
  for (let i = 0; i < store.length; i++) {
    const key = store.key(i);
    if (key?.startsWith(SUMMARY_CACHE_PREFIX)) keys.push(key);
  }
  for (const key of keys) store.removeItem(key);
  return keys.length;
}

/** [id, mediaId, status, progress, createdAt, episodes, duration, format]: ~3 veces menos que un objeto. */
type CompactActivity = [number, number, string, string | null, number, number | null, number | null, string | null];

export type YearCache =
  | { kind: 'totals'; year: number; savedAt: number; totals: YearTotals }
  | { kind: 'activities'; year: number; savedAt: number; done: boolean; cursor: ActivityCursor | null; activities: YearActivity[] };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
/** Hora en ms (o segundos del cursor) razonable: < 1e14 ms (año ~5138), lejos del tope de Date. */
const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v < 1e14;
const intIn = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;

/** Lo que va a localStorage (JSON). */
export function serializeYearCache(cache: YearCache): unknown {
  if (cache.kind === 'totals') return { v: 1, ...cache };
  const { activities, ...rest } = cache;
  return {
    v: 1,
    ...rest,
    activities: activities.map((a): CompactActivity => [a.id, a.mediaId, a.status, a.progress, a.createdAt, a.episodes, a.duration, a.format]),
  };
}

/** Minutos por episodio como mucho (lo mismo que acepta `parseYearActivity`). */
const MAX_EPISODE_MINUTES = 1440;

function parseRow(v: unknown): YearTotalsRow | null {
  if (!isObject(v) || !isSummaryId(v.mediaId) || !intIn(v.month, 1, 12) || !intIn(v.episodes, 0, 1e7)) return null;
  // Los minutos son episodios × duración (entera, 1–1440): más que eso es un dato roto.
  if (!intIn(v.minutes, 0, v.episodes * MAX_EPISODE_MINUTES)) return null;
  return { mediaId: v.mediaId, month: v.month, episodes: v.episodes, minutes: v.minutes, approximate: v.approximate === true, burst: v.burst === true };
}

const DAY_MS = 24 * 60 * 60 * 1000;

function parseTotals(v: unknown, year: number): YearTotals | null {
  if (!isObject(v) || v.year !== year || !Array.isArray(v.rows) || !intIn(v.activities, 0, 1e7)) return null;
  const completedAt: Record<number, number> = {};
  // Solo fechas de ese año (con un día de margen por la zona horaria): una enorme haría tirar
  // RangeError al pasarla a fecha en el resumen.
  const from = Date.UTC(year, 0, 1) - DAY_MS;
  const to = Date.UTC(year + 1, 0, 1) + DAY_MS;
  if (isObject(v.completedAt)) {
    for (const [key, at] of Object.entries(v.completedAt)) {
      if (/^[1-9]\d*$/.test(key) && isSummaryId(Number(key)) && intIn(at, from, to)) completedAt[Number(key)] = at;
    }
  }
  return {
    year,
    rows: v.rows.map(parseRow).filter((r): r is YearTotalsRow => r !== null),
    completedAt,
    activities: v.activities,
  };
}

function parseCursor(v: unknown): ActivityCursor | null {
  if (!isObject(v) || !isTime(v.at) || !Array.isArray(v.ids)) return null;
  return { at: v.at, ids: v.ids.filter(isSummaryId).slice(-SUMMARY_CURSOR_MAX_IDS) };
}

/** Lee la caché de un año; rota, de otra versión o de otro año → null (se lee de cero). */
export function parseYearCache(raw: unknown, year: number): YearCache | null {
  if (!isObject(raw) || raw.v !== 1 || raw.year !== year || !intIn(year, 2000, 9999) || !isTime(raw.savedAt)) return null;
  if (raw.kind === 'totals') {
    const totals = parseTotals(raw.totals, year);
    return totals ? { kind: 'totals', year, savedAt: raw.savedAt, totals } : null;
  }
  if (raw.kind !== 'activities' || !Array.isArray(raw.activities)) return null;
  const activities: YearActivity[] = [];
  for (const t of raw.activities.slice(0, SUMMARY_ACTIVITIES_MAX)) {
    if (!Array.isArray(t)) continue;
    // Sin el 8.º elemento (formato), queda null.
    const [id, mediaId, status, progress, createdAt, episodes, duration, format] = t as unknown[];
    const a = parseYearActivity({ id, mediaId, status, progress, createdAt, episodes, duration, format });
    if (a) activities.push(a);
  }
  return {
    kind: 'activities',
    year,
    savedAt: raw.savedAt,
    done: raw.done === true,
    cursor: parseCursor(raw.cursor),
    activities,
  };
}

/**
 * Qué guardar después de leer: un año que ya terminó y se leyó entero pasa a totales (para
 * siempre); si no, actividades y cursor.
 */
export function yearCacheAfterRead(
  year: number,
  read: { activities: YearActivity[]; cursor: ActivityCursor | null; done: boolean },
  now: number,
  currentYear: number,
  timeZone: string = ARGENTINA_TZ,
): YearCache {
  if (read.done && year < currentYear) {
    return { kind: 'totals', year, savedAt: now, totals: yearTotals(read.activities, year, timeZone) };
  }
  return { kind: 'activities', year, savedAt: now, done: read.done, cursor: read.cursor, activities: read.activities.slice(-SUMMARY_ACTIVITIES_MAX) };
}

/** Los totales para el resumen, desde cualquiera de las dos formas. */
export function yearCacheTotals(cache: YearCache, timeZone: string = ARGENTINA_TZ): YearTotals {
  return cache.kind === 'totals' ? cache.totals : yearTotals(cache.activities, cache.year, timeZone);
}

/**
 * Qué hacer al abrir el año: 'ok' (usar la caché), 'resume' (lectura cortada: seguir desde el
 * cursor), 'refresh' (año en curso con más de 12 h: leer lo nuevo) o 'read' (de cero).
 */
export function yearCacheAction(cache: YearCache | null, now: number, currentYear: number): 'ok' | 'resume' | 'refresh' | 'read' {
  if (!cache) return 'read';
  if (cache.kind === 'totals') return 'ok';
  if (!cache.done) return 'resume';
  if (cache.year < currentYear) return 'refresh'; // terminó el año desde la última lectura: leer el final y cerrarlo
  return now - cache.savedAt >= SUMMARY_CURRENT_MAX_AGE_MS ? 'refresh' : 'ok';
}

// ---------------------------------------------------------------- medias

export interface MediaCache {
  /** Por id: la media y cuándo se trajo (ms). */
  items: Record<number, { media: SummaryMedia; at: number }>;
}

export function parseMediaCache(raw: unknown, now: number): MediaCache {
  const items: MediaCache['items'] = {};
  if (!isObject(raw) || raw.v !== 1 || !isObject(raw.items)) return { items };
  const valid: { media: SummaryMedia; at: number }[] = [];
  // Tope también al leer: una caché inflada a mano no se procesa entera.
  for (const [key, value] of Object.entries(raw.items).slice(0, SUMMARY_MEDIA_MAX * 2)) {
    if (!/^[1-9]\d*$/.test(key) || !isObject(value) || !isTime(value.at)) continue;
    if (now - value.at >= SUMMARY_MEDIA_MAX_AGE_MS || value.at > now + 60_000) continue;
    const media = parseSummaryMedia(value.media);
    if (media && media.id === Number(key)) valid.push({ media, at: value.at });
  }
  // Si sobran, quedan las más nuevas (igual que al guardar).
  for (const item of valid.sort((a, b) => b.at - a.at).slice(0, SUMMARY_MEDIA_MAX)) items[item.media.id] = item;
  return { items };
}

/** Los ids que hay que pedir (faltan o vencieron). */
export function missingMediaIds(cache: MediaCache, ids: Iterable<number>): number[] {
  return [...new Set(ids)].filter((id) => isSummaryId(id) && !cache.items[id]);
}

export function addToMediaCache(cache: MediaCache, medias: readonly SummaryMedia[], now: number): MediaCache {
  const items = { ...cache.items };
  for (const media of medias) items[media.id] = { media, at: now };
  const sorted = Object.values(items).sort((a, b) => b.at - a.at).slice(0, SUMMARY_MEDIA_MAX);
  return { items: Object.fromEntries(sorted.map((i) => [i.media.id, i])) };
}

export function serializeMediaCache(cache: MediaCache): unknown {
  return { v: 1, items: cache.items };
}
