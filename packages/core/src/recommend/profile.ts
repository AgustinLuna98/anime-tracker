import type { ProfileEntry } from '../anilist/types.ts';

export interface TasteProfile {
  /** Peso de cada género (suma 1, o vacío si no hay nada visto). */
  weights: Record<string, number>;
  /** Hasta 5 géneros con más peso, cada uno con al menos 5 %. */
  topGenres: string[];
  /** Hasta 10 animes con más peso, para pedir sus recomendaciones. */
  favorites: number[];
}

const UNKNOWN_EPISODES = 12;
const IN_PROGRESS_FACTOR = 0.8;
const NEUTRAL_SCORE = 70;
const MIN_TOP_SHARE = 0.05;
const MAX_TOP_GENRES = 5;
const MAX_FAVORITES = 10;

/** Cuánto dice una entrada de tus gustos: completado 1, a medias según cuánto viste. */
export function entryWeight(entry: ProfileEntry): number {
  let weight: number;
  if (entry.status === 'COMPLETED') weight = 1;
  else if (entry.status === 'CURRENT' || entry.status === 'PAUSED') {
    const total = entry.media.episodes || UNKNOWN_EPISODES;
    weight = Math.min(entry.progress / total, 1) * IN_PROGRESS_FACTOR;
  } else return 0;
  return entry.score > 0 ? weight * (entry.score / NEUTRAL_SCORE) : weight;
}

export function buildTasteProfile(entries: ProfileEntry[]): TasteProfile {
  const raw: Record<string, number> = {};
  const weighted: { id: number; weight: number; updatedAt: number }[] = [];
  for (const entry of entries) {
    const weight = entryWeight(entry);
    if (weight <= 0) continue;
    weighted.push({ id: entry.mediaId, weight, updatedAt: entry.updatedAt });
    for (const genre of entry.media.genres) raw[genre] = (raw[genre] ?? 0) + weight;
  }

  const total = Object.values(raw).reduce((a, b) => a + b, 0);
  const weights: Record<string, number> = {};
  if (total > 0) for (const [genre, w] of Object.entries(raw)) weights[genre] = w / total;

  const topGenres = Object.entries(weights)
    .filter(([, w]) => w >= MIN_TOP_SHARE)
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_TOP_GENRES)
    .map(([genre]) => genre);

  const favorites = weighted
    .sort((a, b) => b.weight - a.weight || b.updatedAt - a.updatedAt)
    .slice(0, MAX_FAVORITES)
    .map((f) => f.id);

  return { weights, topGenres, favorites };
}
