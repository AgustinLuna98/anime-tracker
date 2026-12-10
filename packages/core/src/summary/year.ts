import { ARGENTINA_TZ, localDateKey } from '../discover/schedule.ts';

/*
 * Resumen del año (anexo 2026-12-09-radar-y-resumen-design, función 2). Los episodios, las
 * horas y los meses salen de la actividad de la lista de AniList: cada "watched episode" con
 * `progress` "7" (1 episodio) o "1 - 5" (5). Lo marcado de golpe (importaciones, "Ya lo vi") se
 * separa como ráfaga y por defecto no cuenta. Fechas en hora de Argentina. Todo puro.
 */

export interface FuzzyDay {
  year: number | null;
  month: number | null;
  day: number | null;
}

/** Una actividad de lista, compacta (se guarda en caché para el año en curso). */
export interface YearActivity {
  id: number;
  mediaId: number;
  /** "watched episode", "rewatched episode", "completed", "rewatched", "plans to watch"… */
  status: string;
  progress: string | null;
  /** Segundos (época Unix). */
  createdAt: number;
  /** Episodios del anime (para lo que falta al completar). */
  episodes: number | null;
  /** Minutos por episodio; null si AniList no lo sabe. */
  duration: number | null;
  /** Formato de AniList ("TV", "MOVIE", "OVA"…); null si no se sabe. */
  format: string | null;
}

export const BURST_ACTIVITY_EPISODES = 13;
export const BURST_DAY_EPISODES = 40;
export const DEFAULT_EPISODE_MINUTES = 24;

const WATCHED = new Set(['watched episode', 'rewatched episode']);
const COMPLETED = new Set(['completed', 'rewatched']);

/** Más que esto no es un número de episodio (evita sumas absurdas con datos rotos). */
export const MAX_EPISODE_NUMBER = 100_000;

const episodeNumber = (text: string | undefined): number | null => {
  const n = Number(text);
  // AniList numera desde 1: "0" no es un episodio visto.
  return Number.isSafeInteger(n) && n >= 1 && n <= MAX_EPISODE_NUMBER ? n : null;
};

/** Cuántos episodios dice `progress`: "7" → 1, "1 - 5" → 5, "0", vacío o roto → 0. */
export function parseActivityProgress(progress: string | null | undefined): number {
  const text = typeof progress === 'string' ? progress.trim() : '';
  const range = /^(\d{1,6})\s*-\s*(\d{1,6})$/.exec(text);
  if (range) {
    const from = episodeNumber(range[1]);
    const to = episodeNumber(range[2]);
    return from === null || to === null ? 0 : Math.max(0, to - from + 1);
  }
  return /^\d{1,6}$/.test(text) && episodeNumber(text) !== null ? 1 : 0;
}

/** El último episodio que marca `progress` ("1 - 5" → 5, "7" → 7; "0 - 5" o "10 - 5" → null). */
export function activityLastEpisode(progress: string | null | undefined): number | null {
  const text = typeof progress === 'string' ? progress.trim() : '';
  const m = /^(?:(\d{1,6})\s*-\s*)?(\d{1,6})$/.exec(text);
  if (!m) return null;
  const to = episodeNumber(m[2]);
  // Mismo criterio que parseActivityProgress: un rango con un extremo inválido o al revés no cuenta.
  if (m[1] === undefined || to === null) return to;
  const from = episodeNumber(m[1]);
  return from !== null && from <= to ? to : null;
}

/** Segundos Unix razonables (evita RangeError al pasar a fecha). */
const validSeconds = (s: unknown): s is number => typeof s === 'number' && Number.isSafeInteger(s) && s >= 0 && s < 1e11;

export interface CountedActivity {
  id: number;
  mediaId: number;
  createdAt: number;
  /** "2026-03-14" en la zona pedida. */
  day: string;
  year: number;
  month: number;
  episodes: number;
  minutes: number;
  /** Faltaba la duración: se asumieron 24 min. */
  approximate: boolean;
  /** Marcado de golpe: ≥ 13 episodios en una actividad, > 40 en el día o "completed" sin origen (2+ eps). */
  burst: boolean;
  /** Es la actividad que lo completa. */
  completes: boolean;
}

/**
 * Cuenta los episodios de cada actividad. Al completar se suma lo que faltaba desde el último
 * episodio marcado. Si no hay ninguno antes en las actividades dadas (la empezó el año anterior,
 * "Ya lo vi" o una importación), se cuenta la serie entera pero siempre como ráfaga, aunque sea
 * corta: así no infla el mes. Salvo las obras de 1 episodio (o películas sin total): verlas de una
 * sentada es lo normal y cuentan como 1 episodio visto (anexo §2.1, SUM-1).
 */
export function countActivities(
  activities: readonly YearActivity[],
  timeZone: string = ARGENTINA_TZ,
): CountedActivity[] {
  const sorted = activities.filter((a) => validSeconds(a.createdAt)).sort((a, b) => a.createdAt - b.createdAt || a.id - b.id);
  const lastEpisode = new Map<number, number>();
  const counted: CountedActivity[] = [];
  for (const a of sorted) {
    let episodes = 0;
    /** "completed" sin episodios marcados antes: no se sabe cuántos vio ahora → ráfaga siempre. */
    let withoutOrigin = false;
    const completes = COMPLETED.has(a.status);
    if (WATCHED.has(a.status)) {
      episodes = parseActivityProgress(a.progress);
      const last = activityLastEpisode(a.progress);
      if (last !== null) lastEpisode.set(a.mediaId, last);
    } else if (completes) {
      const total = a.episodes ?? (a.format === 'MOVIE' ? 1 : 0);
      const last = lastEpisode.get(a.mediaId);
      withoutOrigin = last === undefined && total >= 2;
      episodes = Math.max(0, total - (last ?? 0));
      lastEpisode.delete(a.mediaId);
    } else {
      continue;
    }
    const key = localDateKey(a.createdAt * 1000, timeZone);
    const [year, month] = key.split('-').map(Number) as [number, number];
    counted.push({
      id: a.id,
      mediaId: a.mediaId,
      createdAt: a.createdAt,
      day: key,
      year,
      month,
      episodes,
      minutes: episodes * (a.duration ?? DEFAULT_EPISODE_MINUTES),
      approximate: episodes > 0 && a.duration == null,
      burst: episodes >= BURST_ACTIVITY_EPISODES || (withoutOrigin && episodes > 0),
      completes,
    });
  }
  const perDay = new Map<string, number>();
  for (const c of counted) perDay.set(c.day, (perDay.get(c.day) ?? 0) + c.episodes);
  for (const c of counted) if ((perDay.get(c.day) ?? 0) > BURST_DAY_EPISODES) c.burst = true;
  return counted;
}

/** Totales del año por anime y mes (lo que se guarda para siempre de los años pasados). */
export interface YearTotalsRow {
  mediaId: number;
  month: number;
  episodes: number;
  minutes: number;
  approximate: boolean;
  burst: boolean;
}

export interface YearTotals {
  year: number;
  rows: YearTotalsRow[];
  /** Cuándo lo completó según la actividad (ms), por anime: para entradas sin `completedAt`. */
  completedAt: Record<number, number>;
  /** Actividades de lista leídas en el año (0 = AniList no tiene actividad de este año). */
  activities: number;
}

export function yearTotals(
  activities: readonly YearActivity[],
  year: number,
  timeZone: string = ARGENTINA_TZ,
): YearTotals {
  const inYear = activities.filter((a) => validSeconds(a.createdAt) && localDateKey(a.createdAt * 1000, timeZone).startsWith(`${year}-`));
  const rows = new Map<string, YearTotalsRow>();
  const completedAt: Record<number, number> = {};
  for (const c of countActivities(inYear, timeZone)) {
    if (c.completes) completedAt[c.mediaId] = c.createdAt * 1000;
    if (c.episodes === 0) continue;
    const key = `${c.mediaId}:${c.month}:${c.burst ? 1 : 0}`;
    const row = rows.get(key) ?? { mediaId: c.mediaId, month: c.month, episodes: 0, minutes: 0, approximate: false, burst: c.burst };
    row.episodes += c.episodes;
    row.minutes += c.minutes;
    row.approximate ||= c.approximate;
    rows.set(key, row);
  }
  return {
    year,
    rows: [...rows.values()].sort((a, b) => a.month - b.month || a.mediaId - b.mediaId || Number(a.burst) - Number(b.burst)),
    completedAt,
    activities: inYear.length,
  };
}

// ---------------------------------------------------------------- resumen

export interface SummaryMedia {
  id: number;
  title: { english: string | null; romaji: string | null };
  cover: string | null;
  color: string | null;
  genres: string[];
  /** Estudios principales. */
  studios: string[];
  duration: number | null;
}

export interface SummaryEntry {
  mediaId: number;
  status: string;
  /** Sobre 100; 0 = sin nota. */
  score: number;
  completedAt: FuzzyDay | null;
}

export interface SummaryAnime {
  mediaId: number;
  /** En inglés; si falta, romaji. */
  title: string;
  cover: string | null;
  color: string | null;
}

export interface SummaryShare {
  name: string;
  minutes: number;
  /** De 0 a 1, sobre los minutos del año. */
  share: number;
}

export interface YearSummary {
  year: number;
  /** false → "AniList no tiene actividad de este año". */
  hasActivity: boolean;
  includeBursts: boolean;
  episodes: number;
  minutes: number;
  hours: number;
  /** Alguna duración faltaba (24 min): las horas dicen "aprox.". */
  approximate: boolean;
  months: { month: number; episodes: number; minutes: number }[];
  /** Mes con más episodios (1-12), o null. */
  topMonth: number | null;
  genres: SummaryShare[];
  studios: SummaryShare[];
  completed: (SummaryAnime & { date: FuzzyDay })[];
  /** Top 5 por nota propia; vacío si no hay notas ("Ponele nota en Mi lista…"). */
  topScores: (SummaryAnime & { score: number })[];
  /** Lo marcado de golpe: aparte, salvo que se incluya. */
  bursts: { episodes: number; minutes: number };
}

export interface SummaryOptions {
  /** Interruptor "Incluirlos" (por defecto no, decisión de Agustín). */
  includeBursts?: boolean;
  timeZone?: string;
}

export const SUMMARY_TOP = 5;

export function summaryTitle(media: Pick<SummaryMedia, 'title'> | undefined, mediaId: number): string {
  return media?.title.english?.trim() || media?.title.romaji?.trim() || `Anime ${mediaId}`;
}

function anime(mediaId: number, medias: ReadonlyMap<number, SummaryMedia>): SummaryAnime {
  const m = medias.get(mediaId);
  return { mediaId, title: summaryTitle(m, mediaId), cover: m?.cover ?? null, color: m?.color ?? null };
}

function dayOf(ms: number, timeZone: string): FuzzyDay {
  const [year, month, day] = localDateKey(ms, timeZone).split('-').map(Number) as [number, number, number];
  return { year, month, day };
}

function dayKey(d: FuzzyDay): number {
  return (d.year ?? 9999) * 10_000 + (d.month ?? 13) * 100 + (d.day ?? 32);
}

function shares(byName: Map<string, number>, total: number): SummaryShare[] {
  return [...byName.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, SUMMARY_TOP)
    .map(([name, minutes]) => ({ name, minutes, share: total > 0 ? minutes / total : 0 }));
}

/** Los animes terminados en el año: `completedAt` del año o, si falta, la actividad "completed". */
function completedInYear(
  totals: YearTotals,
  entries: readonly SummaryEntry[],
  timeZone: string,
): { entry: SummaryEntry; date: FuzzyDay }[] {
  const out: { entry: SummaryEntry; date: FuzzyDay }[] = [];
  for (const entry of entries) {
    if (entry.completedAt?.year) {
      if (entry.completedAt.year === totals.year) out.push({ entry, date: entry.completedAt });
      continue;
    }
    const at = totals.completedAt[entry.mediaId];
    if (at !== undefined && (entry.status === 'COMPLETED' || entry.status === 'REPEATING')) {
      out.push({ entry, date: dayOf(at, timeZone) });
    }
  }
  return out.sort((a, b) => dayKey(a.date) - dayKey(b.date) || a.entry.mediaId - b.entry.mediaId);
}

/** Ids de los animes que hacen falta para el resumen (géneros, estudios, portadas). */
export function summaryMediaIds(
  totals: YearTotals,
  entries: readonly SummaryEntry[],
  timeZone: string = ARGENTINA_TZ,
): number[] {
  const ids = new Set(totals.rows.map((r) => r.mediaId));
  for (const { entry } of completedInYear(totals, entries, timeZone)) ids.add(entry.mediaId);
  return [...ids].sort((a, b) => a - b);
}

/** El resumen a partir de los totales (años pasados guardados o el año en curso). */
export function summarizeYear(
  totals: YearTotals,
  entries: readonly SummaryEntry[],
  medias: Iterable<SummaryMedia>,
  opts: SummaryOptions = {},
): YearSummary {
  const includeBursts = opts.includeBursts ?? false;
  const timeZone = opts.timeZone ?? ARGENTINA_TZ;
  const byId = new Map<number, SummaryMedia>();
  for (const m of medias) byId.set(m.id, m);

  const months = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, episodes: 0, minutes: 0 }));
  const perAnime = new Map<number, number>();
  const bursts = { episodes: 0, minutes: 0 };
  let approximate = false;
  for (const row of totals.rows) {
    if (row.burst) {
      bursts.episodes += row.episodes;
      bursts.minutes += row.minutes;
      if (!includeBursts) continue;
    }
    const month = months[row.month - 1];
    if (!month) continue;
    month.episodes += row.episodes;
    month.minutes += row.minutes;
    perAnime.set(row.mediaId, (perAnime.get(row.mediaId) ?? 0) + row.minutes);
    approximate ||= row.approximate;
  }
  const episodes = months.reduce((s, m) => s + m.episodes, 0);
  const minutes = months.reduce((s, m) => s + m.minutes, 0);
  const top = months.reduce((best, m) => (m.episodes > best.episodes ? m : best), months[0]!);

  const genres = new Map<string, number>();
  const studios = new Map<string, number>();
  for (const [mediaId, mins] of perAnime) {
    const m = byId.get(mediaId);
    for (const g of new Set(m?.genres ?? [])) genres.set(g, (genres.get(g) ?? 0) + mins);
    for (const s of new Set(m?.studios ?? [])) studios.set(s, (studios.get(s) ?? 0) + mins);
  }

  const completed = completedInYear(totals, entries, timeZone);
  const topScores = completed
    .filter(({ entry }) => entry.score > 0)
    .map(({ entry }) => ({ ...anime(entry.mediaId, byId), score: entry.score }))
    .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title))
    .slice(0, SUMMARY_TOP);

  return {
    year: totals.year,
    hasActivity: totals.activities > 0,
    includeBursts,
    episodes,
    minutes,
    hours: Math.round(minutes / 60),
    approximate,
    months,
    topMonth: top.episodes > 0 ? top.month : null,
    genres: shares(genres, minutes),
    studios: shares(studios, minutes),
    completed: completed.map(({ entry, date }) => ({ ...anime(entry.mediaId, byId), date })),
    topScores,
    bursts,
  };
}

/** `buildYearSummary(actividades, entradas, medias, año, zonaHoraria)` del anexo. */
export function buildYearSummary(
  activities: readonly YearActivity[],
  entries: readonly SummaryEntry[],
  medias: Iterable<SummaryMedia>,
  year: number,
  timeZone: string = ARGENTINA_TZ,
  opts: Omit<SummaryOptions, 'timeZone'> = {},
): YearSummary {
  return summarizeYear(yearTotals(activities, year, timeZone), entries, medias, { ...opts, timeZone });
}

// ---------------------------------------------------------------- selector de año

function localYmd(ms: number, timeZone: string): [number, number, number] {
  return localDateKey(ms, timeZone).split('-').map(Number) as [number, number, number];
}

/** Año que abre por defecto: el en curso, salvo del 1 al 15 de enero (el anterior). */
export function defaultSummaryYear(now: number, timeZone: string = ARGENTINA_TZ): number {
  const [year, month, day] = localYmd(now, timeZone);
  return month === 1 && day <= 15 ? year - 1 : year;
}

/** AniList no tiene actividad de antes de esto: un dato roto no llena el selector de años. */
export const SUMMARY_FIRST_YEAR = 2015;

/** Los años del selector: desde el de la primera actividad hasta el actual. */
export function summaryYears(firstActivityAt: number | null, now: number, timeZone: string = ARGENTINA_TZ): number[] {
  const [current] = localYmd(now, timeZone);
  const first = validSeconds(firstActivityAt)
    ? Math.min(current, Math.max(SUMMARY_FIRST_YEAR, localYmd(firstActivityAt * 1000, timeZone)[0]))
    : current;
  return Array.from({ length: current - first + 1 }, (_, i) => first + i);
}
