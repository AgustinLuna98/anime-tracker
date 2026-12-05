import {
  displayTitle,
  type CrDubInfo,
  type CrDubResult,
  type DubRequestItem,
  type ExternalLink,
  type MediaDetail,
  type MediaListStatus,
  type MediaSeason,
} from '@anime-tracker/core';
import { ASIA_ONLY_STREAM_NOTE, arPlatformMeta, hasKnownProviderDomains, providerLink } from './providerLink.ts';

export const SEARCH_DEBOUNCE_MS = 400;
export const SEARCH_STALE_MS = 10 * 60 * 1000;
export const DISCOVER_HOME_STALE_MS = 30 * 60 * 1000;
/** Spec §3: caché de fichas de 24 h en React Query. */
export const DETAIL_STALE_MS = 24 * 60 * 60 * 1000;
export const CR_CONFIRM_STALE_MS = 30 * 60 * 1000;

const FORMAT_LABELS = new Map<string, string>([
  ['TV', 'TV'],
  ['TV_SHORT', 'Corto'],
  ['MOVIE', 'Película'],
  ['OVA', 'OVA'],
  ['ONA', 'ONA'],
  ['SPECIAL', 'Especial'],
  ['MUSIC', 'Música'],
  ['MANGA', 'Manga'],
  ['NOVEL', 'Novela'],
  ['ONE_SHOT', 'One-shot'],
]);

const STATUS_LABELS = new Map<string, string>([
  ['RELEASING', 'En emisión'],
  ['FINISHED', 'Terminado'],
  ['NOT_YET_RELEASED', 'Próximamente'],
  ['CANCELLED', 'Cancelado'],
  ['HIATUS', 'En pausa'],
]);

const SEASON_LABELS = new Map<MediaSeason, string>([
  ['WINTER', 'Invierno'],
  ['SPRING', 'Primavera'],
  ['SUMMER', 'Verano'],
  ['FALL', 'Otoño'],
]);

export function formatLabel(format: string | null | undefined): string | null {
  if (!format) return null;
  return FORMAT_LABELS.get(format) ?? null;
}

export function statusLabel(status: string | null | undefined): string | null {
  if (!status) return null;
  return STATUS_LABELS.get(status) ?? null;
}

export function seasonLabel(season: MediaSeason | null | undefined, year: number | null | undefined): string | null {
  const s = season ? SEASON_LABELS.get(season) ?? null : null;
  if (s && year) return `${s} ${year}`;
  if (year) return String(year);
  return s;
}

export interface ListStatusChip {
  label: string;
  tone: 'accent' | 'warning' | 'success' | 'muted';
}

export function listStatusChip(status: MediaListStatus | null | undefined): ListStatusChip | null {
  switch (status) {
    case 'CURRENT':
      return { label: 'Siguiendo', tone: 'accent' };
    case 'REPEATING':
      return { label: 'Repitiendo', tone: 'accent' };
    case 'COMPLETED':
      return { label: 'Completado', tone: 'success' };
    case 'PLANNING':
      return { label: 'Pendiente', tone: 'muted' };
    case 'PAUSED':
      return { label: 'En pausa', tone: 'warning' };
    case 'DROPPED':
      return { label: 'Abandonado', tone: 'muted' };
    default:
      return null;
  }
}

export const LIST_CHIP_TONE: Record<ListStatusChip['tone'], string> = {
  accent: 'border-accent/40 bg-bg text-accent',
  warning: 'border-warning/40 bg-bg text-warning',
  success: 'border-success/40 bg-bg text-success',
  muted: 'border-line bg-bg text-muted',
};

const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Valida un hex CSS (#rgb o #rrggbb) y lo normaliza siempre a #rrggbb. */
export function safeHexColor(color: string | null | undefined): string | null {
  const trimmed = color?.trim() ?? '';
  if (!HEX_COLOR.test(trimmed)) return null;
  if (trimmed.length === 4) {
    const r = trimmed[1]!;
    const g = trimmed[2]!;
    const b = trimmed[3]!;
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return trimmed.toLowerCase();
}

/** Convierte un color hex válido a `rgba(r, g, b, alpha)` (con respaldo si no es válido). */
export function hexToRgba(color: string | null | undefined, alpha: number, fallback = '#7c5cff'): string {
  const hex = safeHexColor(color) ?? safeHexColor(fallback) ?? '#7c5cff';
  const r = Number.parseInt(hex.slice(1, 3), 16);
  const g = Number.parseInt(hex.slice(3, 5), 16);
  const b = Number.parseInt(hex.slice(5, 7), 16);
  const a = Math.max(0, Math.min(1, alpha));
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

export interface WatchPlatformItem {
  id: string;
  label: string;
  url: string | null;
  confirmedInAccount: boolean;
  dubNote: string | null;
}

export function streamingPlatformsAr(links: ExternalLink[] | null | undefined): WatchPlatformItem[] {
  if (!links?.length) return [];
  const byId = new Map<string, { rank: number; item: WatchPlatformItem }>();
  for (const link of links) {
    if (link.isDisabled || link.type !== 'STREAMING') continue;
    const siteKey = link.site.trim().toLowerCase();
    const meta = arPlatformMeta(siteKey);
    if (!meta || !hasKnownProviderDomains(siteKey)) continue;
    if (meta.id === 'youtube' && link.notes && ASIA_ONLY_STREAM_NOTE.test(link.notes)) continue;
    const safeUrl = providerLink(link.url, siteKey);
    if (!safeUrl) continue;
    if (!byId.has(meta.id)) {
      byId.set(meta.id, {
        rank: meta.rank,
        item: {
          id: meta.id,
          label: meta.label,
          url: safeUrl.href,
          confirmedInAccount: false,
          dubNote: null,
        },
      });
    }
  }
  return [...byId.values()]
    .sort((a, b) => a.rank - b.rank)
    .map((entry) => entry.item);
}

function crDubNote(info: CrDubInfo): string | null {
  const suffix = info.level === 'series' ? ' (serie)' : '';
  if (info.latam) return `Doblaje latino${suffix}`;
  if (info.spain) return `Doblaje España${suffix}`;
  return null;
}

/**
 * Respaldo de "Dónde verlo" sin TMDB (fase 4): links STREAMING de AniList filtrados
 * para Argentina + confirmación de Crunchyroll de la extensión (si está disponible).
 */
export function buildFallbackWatchPlatforms(
  links: ExternalLink[] | null | undefined,
  crunchyroll: CrDubResult | null | undefined,
  fallbackTitle?: string,
): WatchPlatformItem[] {
  const items = streamingPlatformsAr(links);
  const crConfirmed = crunchyroll && crunchyroll !== 'unknown' && crunchyroll.onCrunchyroll ? crunchyroll : null;
  if (!crConfirmed) return items;

  const dubNote = crDubNote(crConfirmed);
  const existing = items.find((i) => i.id === 'crunchyroll');
  if (existing) {
    return items.map((i) => (i.id === 'crunchyroll' ? { ...i, confirmedInAccount: true, dubNote } : i));
  }
  const searchUrl = fallbackTitle
    ? `https://www.crunchyroll.com/search?q=${encodeURIComponent(fallbackTitle)}`
    : 'https://www.crunchyroll.com/';
  return [
    {
      id: 'crunchyroll',
      label: 'Crunchyroll',
      url: searchUrl,
      confirmedInAccount: true,
      dubNote,
    },
    ...items,
  ];
}

/** Construye el pedido liviano de verificación en Crunchyroll para la ficha. */
export function detailToDubRequest(detail: MediaDetail, seasonIndex: number | null = null): DubRequestItem {
  const { title } = detail;
  const titles = [title.english, title.romaji, title.userPreferred].filter(
    (t, i, all): t is string => !!t && all.indexOf(t) === i,
  );
  let crUrl: string | null = null;
  for (const link of detail.externalLinks) {
    if (link.isDisabled || link.site.trim().toLowerCase() !== 'crunchyroll') continue;
    const safe = providerLink(link.url, 'crunchyroll');
    if (safe) {
      crUrl = safe.href;
      break;
    }
  }
  return {
    anilistId: detail.id,
    titles: titles.length > 0 ? titles : [displayTitle(detail)],
    crunchyrollUrl: crUrl,
    seasonIndex,
    episodes: detail.episodes,
  };
}
