import { ARGENTINA_TZ, localDateKey } from '../discover/schedule.ts';
import { anilistImage } from '../discover/api.ts';
import { isAnimeId, radarColor, radarFuzzyDate, radarNextEpisode } from './radar.ts';
import type { FuzzyDate, RadarItem, RadarNotice, RadarStage, RadarStatus } from './radar.ts';

/*
 * Textos de la tarjeta del radar y de la campanita (anexo §1.4 y §1.5).
 */

const SHORT_MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const LONG_MONTHS = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

/** Chip de formato: Temporada (TV, TV_SHORT, ONA), Película u OVA. */
export function radarFormatLabel(format: string): string {
  if (format === 'MOVIE') return 'Película';
  if (format === 'OVA') return 'OVA';
  return 'Temporada';
}

export function radarStatusLabel(status: RadarStatus): string {
  return status === 'anunciada' ? 'Anunciada' : status === 'en-emision' ? 'En emisión' : 'Te falta';
}

/** "Secuela de X", "Historia paralela de X" o "Spin-off de X". */
export function radarRelationText(item: Pick<RadarItem, 'relation' | 'source'>): string {
  const lead = item.relation === 'SEQUEL' ? 'Secuela' : item.relation === 'SIDE_STORY' ? 'Historia paralela' : 'Spin-off';
  return `${lead} de ${item.source.title}`;
}

/** Con la precisión que haya: "16 ene 2027", "Abril 2027", "2027" o "Sin fecha". */
export function formatFuzzyDate(date: FuzzyDate | null | undefined): string {
  // Partes rotas (año "abc", mes 13, día 1.5) se tratan como faltantes.
  const clean = radarFuzzyDate(date);
  if (!clean?.year) return 'Sin fecha';
  if (!clean.month) return String(clean.year);
  if (!clean.day) return `${LONG_MONTHS[clean.month - 1]} ${clean.year}`;
  return `${clean.day} ${SHORT_MONTHS[clean.month - 1]} ${clean.year}`;
}

/** El mayor valor (ms) que acepta Date. */
const MAX_DATE_MS = 8.64e15;

function dayNumber(ms: number, timeZone: string): number {
  const [y, m, d] = localDateKey(ms, timeZone).split('-').map(Number);
  return Date.UTC(y!, m! - 1, d!) / 86_400_000;
}

/** "Ep 3 sale hoy", "Ep 3 sale mañana", "Ep 3 sale en 2 días" (días de calendario en Argentina). */
export function nextEpisodeText(
  next: { episode: number; airingAt: number },
  now: number,
  timeZone: string = ARGENTINA_TZ,
): string {
  const at = next.airingAt * 1000;
  // Hora rota o fuera del rango de Date (±8,64e15 ms): no se inventa un día (y localDateKey no
  // tira RangeError).
  if (!(Math.abs(at) <= MAX_DATE_MS) || !(Math.abs(now) <= MAX_DATE_MS)) return `Ep ${next.episode} sin fecha`;
  if (at <= now) return `Ep ${next.episode} ya salió`;
  const days = dayNumber(at, timeZone) - dayNumber(now, timeZone);
  if (days <= 0) return `Ep ${next.episode} sale hoy`;
  if (days === 1) return `Ep ${next.episode} sale mañana`;
  return `Ep ${next.episode} sale en ${days} días`;
}

/** La línea de fecha de la tarjeta. */
export function radarDateText(item: RadarItem, now: number, timeZone: string = ARGENTINA_TZ): string {
  const next = item.status === 'en-emision' ? radarNextEpisode(item.nextAiringEpisode) : null;
  if (next) return nextEpisodeText(next, now, timeZone);
  return formatFuzzyDate(item.startDate);
}

export interface RadarNoticeText {
  animeId: number;
  /** Para la ficha: `#/anime/{id}`. */
  href: string;
  cover: string | null;
  color: string | null;
  /** El título va aparte para mostrarlo en cursiva: `${before}${title}${after}`. */
  before: string;
  title: string;
  after: string;
  /** "Secuela de Frieren". */
  subtitle: string;
  date: string;
  etapa: RadarStage;
  at: number;
}

const HEADLINE: Record<RadarStage, [string, string]> = {
  anunciada: ['Anunciaron ', ''],
  'con-fecha': ['', ' ya tiene fecha'],
  'en-emision': ['Empezó ', ''],
};

/** Lo que muestra la campanita para un aviso `secuela`. null si el id no es un anime válido. */
export function describeRadarNotice(
  notice: RadarNotice,
  now: number = notice.at,
  timeZone: string = ARGENTINA_TZ,
): RadarNoticeText | null {
  const { item } = notice;
  if (!isAnimeId(item.id)) return null;
  const [before, after] = HEADLINE[notice.etapa];
  return {
    animeId: item.id,
    href: `#/anime/${item.id}`,
    cover: anilistImage(item.cover),
    color: radarColor(item.color),
    before,
    title: item.title,
    after,
    subtitle: radarRelationText(item),
    date: radarDateText(item, now, timeZone),
    etapa: notice.etapa,
    at: notice.at,
  };
}
