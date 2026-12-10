import { ARGENTINA_TZ, localDateKey } from '../discover/schedule.ts';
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
  if (!date?.year) return 'Sin fecha';
  const month = date.month && date.month >= 1 && date.month <= 12 ? date.month : null;
  if (!month) return String(date.year);
  if (!date.day) return `${LONG_MONTHS[month - 1]} ${date.year}`;
  return `${date.day} ${SHORT_MONTHS[month - 1]} ${date.year}`;
}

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
  if (at <= now) return `Ep ${next.episode} ya salió`;
  const days = dayNumber(at, timeZone) - dayNumber(now, timeZone);
  if (days <= 0) return `Ep ${next.episode} sale hoy`;
  if (days === 1) return `Ep ${next.episode} sale mañana`;
  return `Ep ${next.episode} sale en ${days} días`;
}

/** La línea de fecha de la tarjeta. */
export function radarDateText(item: RadarItem, now: number, timeZone: string = ARGENTINA_TZ): string {
  if (item.status === 'en-emision' && item.nextAiringEpisode) return nextEpisodeText(item.nextAiringEpisode, now, timeZone);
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

/** Lo que muestra la campanita para un aviso `secuela`. */
export function describeRadarNotice(
  notice: RadarNotice,
  now: number = notice.at,
  timeZone: string = ARGENTINA_TZ,
): RadarNoticeText {
  const [before, after] = HEADLINE[notice.etapa];
  const { item } = notice;
  return {
    animeId: item.id,
    href: `#/anime/${item.id}`,
    cover: item.cover,
    color: item.color,
    before,
    title: item.title,
    after,
    subtitle: radarRelationText(item),
    date: radarDateText(item, now, timeZone),
    etapa: notice.etapa,
    at: notice.at,
  };
}
