import { CSV_LIMITS, CsvError, parseCsv, type CsvLimits } from './csv.ts';
import { parseEpisodeNumber } from './episodes.ts';
import { normalizeTitle } from './matching.ts';
import type { WatchGroup } from './watch.ts';

export interface NetflixRow {
  title: string;
  date: Date | null;
}

export interface ParsedNetflixTitle {
  show: string;
  /** null cuando es una película o algo sin temporadas. */
  season: number | null;
  episodeTitle: string | null;
}

export type NetflixGroup = WatchGroup;

const SEASON_RE =
  /^(?:season|temporada|part|parte|volume|volumen|vol\.|book|libro|cour|series)\s*(\d+)$/i;
const ORDINAL_SEASON_RE = /^(\d+)(?:st|nd|rd|th|ª|a|º|o)?\s+(?:season|temporada)$/i;
const SINGLE_SEASON_RE = /^(?:limited series|miniserie|serie limitada|miniseries)$/i;

function seasonFromSegment(segment: string): number | null {
  const s = segment.trim();
  const m = SEASON_RE.exec(s) ?? ORDINAL_SEASON_RE.exec(s);
  if (m?.[1]) return Number(m[1]);
  if (SINGLE_SEASON_RE.test(s)) return 1;
  return null;
}

/**
 * Netflix exporta títulos como "Serie: Temporada 1: Nombre del episodio"
 * o "Película" a secas.
 */
export function parseNetflixTitle(raw: string): ParsedNetflixTitle {
  const title = raw.trim();
  const segments = title.split(': ');
  if (segments.length === 1) return { show: title, season: null, episodeTitle: null };

  for (let i = 1; i < segments.length; i++) {
    const season = seasonFromSegment(segments[i]!);
    if (season !== null) {
      const episodeTitle = segments.slice(i + 1).join(': ') || null;
      return { show: segments.slice(0, i).join(': '), season, episodeTitle };
    }
  }

  return { show: segments[0]!, season: 1, episodeTitle: segments.slice(1).join(': ') };
}

type DateOrder = 'dmy' | 'mdy';
const SLASH_DATE_RE = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/;

function detectDateOrder(values: string[], fallback: DateOrder): DateOrder {
  for (const v of values) {
    const m = SLASH_DATE_RE.exec(v.trim());
    if (!m) continue;
    if (Number(m[1]) > 12) return 'dmy';
    if (Number(m[2]) > 12) return 'mdy';
  }
  return fallback;
}

function parseDate(value: string, order: DateOrder): Date | null {
  const v = value.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(v);
  if (iso) {
    // Validamos día y mes a mano: `new Date('2025-02-30')` no siempre da error.
    if (!validDate(Number(iso[1]), Number(iso[2]), Number(iso[3]))) return null;
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const m = SLASH_DATE_RE.exec(v);
  if (!m) return null;
  const a = Number(m[1]);
  const b = Number(m[2]);
  let year = Number(m[3]);
  if (year < 100) year += 2000;
  const [day, month] = order === 'dmy' ? [a, b] : [b, a];
  // Un mes 13 o un 31 de febrero no existen: no los pasamos al mes o al año siguiente.
  if (!validDate(year, month, day)) return null;
  return new Date(year, month - 1, day);
}

/** El día existe en ese mes y año (sin desbordes de `Date`). */
function validDate(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (year < 1900 || year > 2200 || month < 1 || month > 12 || day < 1) return false;
  const d = new Date(year, month - 1, day);
  return d.getFullYear() === year && d.getMonth() === month - 1 && d.getDate() === day;
}

/**
 * Lee el CSV del historial de Netflix. Lanza `CsvError` si pasa los límites o si
 * no parece un historial de Netflix (sin columna Title/Título ni fechas). Un archivo
 * vacío devuelve [].
 */
export function parseNetflixCsv(text: string, limits: CsvLimits = CSV_LIMITS): NetflixRow[] {
  const rows = parseCsv(text, limits);
  if (!rows.length) return [];

  const header = rows[0]!.map((h) => normalizeTitle(h));
  const hasHeader = header.some((h) => ['title', 'titulo', 'date', 'fecha'].includes(h));
  let titleCol = header.findIndex((h) => h === 'title' || h === 'titulo');
  let dateCol = header.findIndex((h) => h === 'date' || h === 'fecha');
  if (titleCol < 0) titleCol = 0;
  if (dateCol < 0) dateCol = 1;

  const data = hasHeader ? rows.slice(1) : rows;
  const spanish = header.includes('titulo') || header.includes('fecha');
  const order = detectDateOrder(
    data.map((r) => r[dateCol] ?? ''),
    spanish ? 'dmy' : 'mdy',
  );

  const parsed = data
    .map((r) => ({
      title: (r[titleCol] ?? '').trim(),
      date: parseDate(r[dateCol] ?? '', order),
    }))
    .filter((r) => r.title.length > 0);

  // Sin encabezado, aceptamos el archivo solo si la mayoría de las filas trae una fecha válida.
  if (!hasHeader) {
    const dated = parsed.filter((r) => r.date !== null).length;
    if (parsed.length === 0 || dated < parsed.length / 2) throw new CsvError('not-netflix', limits);
  }
  return parsed;
}

export function groupNetflixHistory(rows: NetflixRow[]): NetflixGroup[] {
  interface Acc {
    group: NetflixGroup;
    titles: Set<string>;
    maxNumber: number;
  }
  const groups = new Map<string, Acc>();

  for (const row of rows) {
    const parsed = parseNetflixTitle(row.title);
    const key = `${normalizeTitle(parsed.show)}|${parsed.season ?? 'single'}`;
    let acc = groups.get(key);
    if (!acc) {
      acc = {
        group: {
          key,
          show: parsed.show,
          season: parsed.season,
          episodeTitles: [],
          watched: 0,
          lastWatched: null,
        },
        titles: new Set(),
        maxNumber: 0,
      };
      groups.set(key, acc);
    }
    if (parsed.episodeTitle) {
      acc.titles.add(parsed.episodeTitle);
      acc.maxNumber = Math.max(acc.maxNumber, parseEpisodeNumber(parsed.episodeTitle) ?? 0);
    }
    if (row.date && (!acc.group.lastWatched || row.date > acc.group.lastWatched)) {
      acc.group.lastWatched = row.date;
    }
  }

  return [...groups.values()]
    .map(({ group, titles, maxNumber }) => ({
      ...group,
      episodeTitles: [...titles],
      watched: group.season === null ? 1 : Math.max(titles.size, maxNumber),
    }))
    .sort((a, b) => (b.lastWatched?.getTime() ?? 0) - (a.lastWatched?.getTime() ?? 0));
}

/**
 * El reproductor de Netflix muestra la temporada y el episodio como
 * "T1:E5" (español), "S1:E5" (inglés) o "Ep. 5" en series de una temporada.
 */
export function parseNetflixEpisodeLabel(label: string): { season: number; episode: number } | null {
  const text = label.replace(/\s+/g, ' ').trim();
  const full = /(?:^|\b)[A-Za-z]{1,4}\.?\s*(\d+)\s*[:·.-]?\s*(?:E|Ep|Ep\.|Episodio|Episode|Cap\.?)\s*(\d+)/i.exec(text);
  if (full?.[1] && full[2]) return { season: Number(full[1]), episode: Number(full[2]) };
  const single = /(?:^|\b)(?:E|Ep\.?|Episodio|Episode|Cap\.?|Capítulo)\s*(\d+)/i.exec(text);
  if (single?.[1]) return { season: 1, episode: Number(single[1]) };
  return null;
}
