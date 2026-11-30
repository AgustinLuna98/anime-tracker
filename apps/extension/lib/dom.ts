import { parseEpisodeNumber, parseNetflixEpisodeLabel } from '@anime-tracker/core';

export interface NetflixInfo {
  show: string;
  season: number | null;
  episode: number | null;
}

/**
 * El reproductor de Netflix muestra el título solo cuando aparecen los
 * controles: <div data-uia="video-title"><h4>Serie</h4><span>T1:E5</span><span>Nombre</span></div>.
 * En películas aparece solo el nombre.
 */
export function readNetflixTitle(doc: Document = document): NetflixInfo | null {
  const el = doc.querySelector('[data-uia="video-title"]');
  if (!el) return null;
  const show = el.querySelector('h4')?.textContent?.trim() || null;
  const spans = [...el.querySelectorAll('span')].map((s) => s.textContent?.trim() ?? '').filter(Boolean);
  if (!show) {
    const text = el.textContent?.trim();
    return text && !spans.length ? { show: text, season: null, episode: null } : null;
  }
  if (!spans.length) return { show, season: null, episode: null };
  for (const span of spans) {
    const label = parseNetflixEpisodeLabel(span);
    if (label) return { show, season: label.season, episode: label.episode };
  }
  return null; // Tiene etiquetas pero no las entendimos: mejor no adivinar.
}

/** Lo que se ve en la página de Crunchyroll, por si su API no responde. */
export function readCrunchyrollPage(
  doc: Document = document,
): { seriesTitle: string; episodeNumber: number | null; episodeTitle: string | null } | null {
  const series =
    doc.querySelector('a[href*="/series/"] h4')?.textContent ?? doc.querySelector('a[href*="/series/"]')?.textContent ?? null;
  if (!series?.trim()) return null;
  const heading = doc.querySelector('h1')?.textContent?.trim() ?? '';
  const number = /^\s*(?:E|Ep\.?)\s*(\d+)/i.exec(heading)?.[1];
  // "E8 - Nombre del capítulo": lo que va después del guion es el nombre.
  const title = /^\s*(?:E|Ep\.?|Episode)\s*\d+(?:\.\d+)?\s*[-–—]\s*(.+)$/i.exec(heading)?.[1]?.trim() || null;
  return {
    seriesTitle: series.trim(),
    episodeNumber: number ? Number(number) : parseEpisodeNumber(heading),
    episodeTitle: title,
  };
}
