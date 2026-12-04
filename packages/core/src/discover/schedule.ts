import type { AiringItem } from './types.ts';

/*
 * Calendario y avisos (spec §1 y §2). AniList da `airingAt` en segundos (época Unix),
 * que es la emisión en Japón. Todo lo de fechas se calcula para una zona horaria
 * (por defecto Argentina), sin bibliotecas.
 */

export const ARGENTINA_TZ = 'America/Argentina/Buenos_Aires';

interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  weekday: number; // 1 = lunes … 7 = domingo
}

const WEEKDAYS: ReadonlyMap<string, number> = new Map([
  ['Mon', 1],
  ['Tue', 2],
  ['Wed', 3],
  ['Thu', 4],
  ['Fri', 5],
  ['Sat', 6],
  ['Sun', 7],
]);
const formatters = new Map<string, Intl.DateTimeFormat>();

function zonedParts(ms: number, timeZone: string): ZonedParts {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      weekday: 'short',
    });
    formatters.set(timeZone, f);
  }
  const p = new Map(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return {
    year: Number(p.get('year')),
    month: Number(p.get('month')),
    day: Number(p.get('day')),
    hour: Number(p.get('hour')) % 24,
    minute: Number(p.get('minute')),
    weekday: WEEKDAYS.get(p.get('weekday') ?? '') ?? 1,
  };
}

/** Diferencia (ms) entre la hora local de la zona y UTC en ese instante. */
function offsetMs(ms: number, timeZone: string): number {
  const p = zonedParts(ms, timeZone);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Math.floor(ms / 60_000) * 60_000;
}

/** Instante (ms) de la medianoche local de ese día en la zona (respeta cambios de horario). */
export function zonedMidnight(year: number, month: number, day: number, timeZone: string): number {
  const guess = Date.UTC(year, month - 1, day);
  const first = guess - offsetMs(guess, timeZone);
  return guess - offsetMs(first, timeZone);
}

/** "2026-12-07": la fecha local de un instante en la zona. */
export function localDateKey(ms: number, timeZone: string = ARGENTINA_TZ): string {
  const p = zonedParts(ms, timeZone);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

/**
 * La semana (lunes 00:00 → lunes siguiente 00:00, hora local) que contiene `date`,
 * corrida `offsetWeeks` semanas (−1 = anterior, 1 = siguiente). En segundos, como pide
 * AniList (`airingAt_greater` / `airingAt_lesser`).
 */
export function weekRange(
  date: Date = new Date(),
  timeZone: string = ARGENTINA_TZ,
  offsetWeeks = 0,
): { start: number; end: number; days: string[] } {
  const p = zonedParts(date.getTime(), timeZone);
  // Lunes de esa semana (como fecha civil, sin horas).
  const monday = new Date(Date.UTC(p.year, p.month - 1, p.day - (p.weekday - 1) + offsetWeeks * 7));
  const civil = (d: number) => new Date(Date.UTC(monday.getUTCFullYear(), monday.getUTCMonth(), monday.getUTCDate() + d));
  const midnight = (d: Date) => zonedMidnight(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), timeZone);
  const days = Array.from({ length: 7 }, (_, i) => civil(i).toISOString().slice(0, 10));
  return { start: Math.floor(midnight(civil(0)) / 1000), end: Math.floor(midnight(civil(7)) / 1000), days };
}

export interface ScheduleDay {
  /** "2026-12-07" en la zona pedida. */
  date: string;
  /** 1 = lunes … 7 = domingo. */
  weekday: number;
  items: (AiringItem & { localTime: string })[];
}

/**
 * Agrupa episodios por día local (con su hora "13:30"), ordenados por hora. Un episodio
 * que en Japón sale el martes a la 01:00 cae el lunes en Argentina. Con `days` se
 * devuelven todos esos días aunque no tengan episodios (para dibujar la semana).
 */
export function groupScheduleByDay(
  items: AiringItem[],
  timeZone: string = ARGENTINA_TZ,
  days: string[] = [],
): ScheduleDay[] {
  const byDay = new Map<string, ScheduleDay>();
  for (const d of days) {
    const [y, m, dd] = d.split('-').map(Number) as [number, number, number];
    byDay.set(d, { date: d, weekday: zonedParts(zonedMidnight(y, m, dd, timeZone) + 12 * 3600_000, timeZone).weekday, items: [] });
  }
  const sorted = [...items].sort((a, b) => a.airingAt - b.airingAt || a.media.id - b.media.id);
  for (const item of sorted) {
    const ms = item.airingAt * 1000;
    const p = zonedParts(ms, timeZone);
    const date = localDateKey(ms, timeZone);
    let day = byDay.get(date);
    if (!day) {
      day = { date, weekday: p.weekday, items: [] };
      byDay.set(date, day);
    }
    day.items.push({ ...item, localTime: `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}` });
  }
  return [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** Formatos que no son episodios de serie (videoclips, etc.): fuera de "Toda la temporada". */
const NOISE_FORMATS = new Set(['MUSIC']);

/** Para "Toda la temporada": sin contenido adulto ni videoclips. */
export function isMainstreamAiring(item: AiringItem): boolean {
  return !item.media.isAdult && !NOISE_FORMATS.has(item.media.format ?? '');
}

// ---------------------------------------------------------------- avisos

export const NOTIFY_MAX_AGE_DAYS = 3;
export const NOTIFY_BURST_LIMIT = 3;
export const NOTIFIED_KEEP_DAYS = 30;

export interface NotifiedEntry {
  /** `airingSchedule.id` */
  id: number;
  /** Cuándo se avisó (ms). */
  at: number;
}

export type AiredNotification =
  | { kind: 'episodes'; items: AiringItem[] }
  | { kind: 'summary'; episodes: number; animes: number; items: AiringItem[] };

export interface NewAiredResult {
  /** Qué mostrar (null = nada nuevo). */
  notification: AiredNotification | null;
  /** Ids a anotar como avisados (incluye los demasiado viejos, para no avisarlos nunca). */
  markNotified: number[];
}

/**
 * Decide qué avisar (spec §1): episodios ya emitidos que no se avisaron, nunca de más de
 * `maxAgeDays` días, y si son más de `burstLimit`, un solo resumen ("Salieron 8 episodios
 * de 5 animes") en vez de una ráfaga.
 */
export function newAiredEpisodes(
  items: AiringItem[],
  opts: { now: number; notified: Iterable<number>; maxAgeDays?: number; burstLimit?: number },
): NewAiredResult {
  const notified = new Set(opts.notified);
  const nowSec = Math.floor(opts.now / 1000);
  const oldest = nowSec - (opts.maxAgeDays ?? NOTIFY_MAX_AGE_DAYS) * 86_400;
  const unseen = new Map<number, AiringItem>();
  for (const it of items) if (!notified.has(it.id) && it.airingAt <= nowSec && !unseen.has(it.id)) unseen.set(it.id, it);
  const fresh = [...unseen.values()].filter((it) => it.airingAt >= oldest).sort((a, b) => a.airingAt - b.airingAt);
  const markNotified = [...unseen.keys()];
  if (fresh.length === 0) return { notification: null, markNotified };
  if (fresh.length > (opts.burstLimit ?? NOTIFY_BURST_LIMIT)) {
    const animes = new Set(fresh.map((it) => it.media.id)).size;
    return { notification: { kind: 'summary', episodes: fresh.length, animes, items: fresh }, markNotified };
  }
  return { notification: { kind: 'episodes', items: fresh }, markNotified };
}

/** Agrega los avisados y descarta los de más de `keepDays` días. */
export function updateNotified(
  previous: NotifiedEntry[],
  ids: number[],
  now: number,
  keepDays: number = NOTIFIED_KEEP_DAYS,
): NotifiedEntry[] {
  const limit = now - keepDays * 86_400_000;
  const byId = new Map(previous.filter((e) => e.at >= limit).map((e) => [e.id, e]));
  for (const id of ids) if (!byId.has(id)) byId.set(id, { id, at: now });
  return [...byId.values()];
}
