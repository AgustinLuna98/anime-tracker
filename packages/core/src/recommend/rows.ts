import type { SourcedRecommendation } from '../anilist/recommend-api.ts';
import type { ProfileEntry, RecMedia } from '../anilist/types.ts';
import { displayTitle, releasedEpisodes } from '../episodes.ts';
import type { TasteProfile } from './profile.ts';

export interface RecItem {
  media: RecMedia;
  /** Para ordenar dentro de la fila (más alto primero). */
  score: number;
  /** Por qué aparece, para mostrar en la tarjeta. */
  reason: string;
  /** Ya está en tus pendientes (PLANNING). */
  planned: boolean;
  /** Número de temporada dentro de la cadena de secuelas (1, 2, …) o null si no se sabe. */
  seasonIndex: number | null;
  /** Solo en "Para retomar": hasta qué episodio viste. */
  progress?: number;
}

export interface RecRows {
  forYou: RecItem[];
  resume: RecItem[];
  byGenre: { genre: string; items: RecItem[] }[];
}

/** Cuántas tarjetas se muestran por fila (las filas guardan más para que los filtros no las vacíen). */
export const ROW_SIZE = 20;
const FOR_YOU_POOL = 60;
const GENRE_POOL = 30;

/** Géneros para buscar candidatos cuando todavía no hay perfil. */
const STARTER_GENRES = ['Action', 'Adventure', 'Comedy', 'Drama', 'Fantasy'];

const ALLOWED_FORMATS = new Set(['TV', 'TV_SHORT', 'ONA', 'MOVIE']);
const SEEN = new Set(['COMPLETED', 'REPEATING']);
const NOT_A_CANDIDATE = new Set(['COMPLETED', 'DROPPED', 'REPEATING', 'CURRENT', 'PAUSED']);

const GENRE_LABELS: Record<string, string> = {
  Action: 'Acción',
  Adventure: 'Aventura',
  Comedy: 'Comedia',
  Drama: 'Drama',
  Fantasy: 'Fantasía',
  Horror: 'Terror',
  Mystery: 'Misterio',
  Psychological: 'Psicológico',
  Romance: 'Romance',
  'Sci-Fi': 'Ciencia ficción',
  'Slice of Life': 'Recuentos de la vida',
  Sports: 'Deportes',
  Supernatural: 'Sobrenatural',
  Thriller: 'Thriller',
  Mecha: 'Mecha',
  Music: 'Música',
  'Mahou Shoujo': 'Mahou Shoujo',
};

export function genreLabel(genre: string): string {
  return GENRE_LABELS[genre] ?? genre;
}

/** Los géneros cuyas filas hay que pedir a AniList. */
export function genresToFetch(profile: TasteProfile): string[] {
  return profile.topGenres.length > 0 ? profile.topGenres : STARTER_GENRES;
}

function prequels(media: RecMedia) {
  return (media.relations?.edges ?? []).filter(
    (e) => e.relationType === 'PREQUEL' && e.node.type !== 'MANGA' && e.node.type !== 'NOVEL' && ALLOWED_FORMATS.has(e.node.format ?? ''),
  );
}

export function isRecommendable(media: RecMedia, list: Map<number, ProfileEntry>): boolean {
  const entry = list.get(media.id);
  if (entry && NOT_A_CANDIDATE.has(entry.status)) return false;
  if (media.isAdult || media.status === 'NOT_YET_RELEASED') return false;
  if (!ALLOWED_FORMATS.has(media.format ?? '')) return false;
  return prequels(media).every((p) => SEEN.has(list.get(p.node.id)?.status ?? ''));
}

/** Número de temporada siguiendo las precuelas que están en tu lista (las películas no cuentan como temporada). */
export function seasonIndex(media: RecMedia, list: Map<number, ProfileEntry>, depth = 0): number | null {
  if (media.format === 'MOVIE' || depth > 20) return null;
  const before = prequels(media);
  if (before.length === 0) return 1;
  if (before.length > 1) return null;
  const prev = list.get(before[0]!.node.id);
  if (!prev) return null;
  const index = seasonIndex(prev.media, list, depth + 1);
  return index === null ? null : index + 1;
}

export function passesScore(media: RecMedia, min: 0 | 60 | 70 | 80): boolean {
  return min === 0 || (media.averageScore !== null && media.averageScore >= min);
}

/** Lo que se ve de una fila: las que pasan los filtros, hasta ROW_SIZE. */
export function filterRow(items: RecItem[], pass: (item: RecItem) => boolean): RecItem[] {
  return items.filter(pass).slice(0, ROW_SIZE);
}

/** El motivo de "Para retomar". */
export function resumeReason(progress: number, episodes: number | null): string {
  return `Vas por el ep ${progress} de ${episodes ?? '?'}`;
}

function affinity(media: RecMedia, profile: TasteProfile): number {
  return Math.min(1, media.genres.reduce((sum, g) => sum + (profile.weights[g] ?? 0), 0));
}

function scoreReason(media: RecMedia): string {
  return media.averageScore !== null ? `★ ${media.averageScore} en AniList` : 'Sin puntaje en AniList';
}

function genreReason(media: RecMedia, profile: TasteProfile): string {
  const liked = media.genres
    .filter((g) => (profile.weights[g] ?? 0) > 0)
    .sort((a, b) => profile.weights[b]! - profile.weights[a]!)
    .slice(0, 2)
    .map(genreLabel);
  if (liked.length === 0) return scoreReason(media);
  return `Te gusta ${liked.join(' y ')}`;
}

export function buildRows(input: {
  profile: TasteProfile;
  list: ProfileEntry[];
  recommendations: SourcedRecommendation[];
  genreRows: Record<string, RecMedia[]>;
}): RecRows {
  const { profile, recommendations, genreRows } = input;
  const list = new Map(input.list.map((e) => [e.mediaId, e]));
  const toItem = (media: RecMedia, score: number, reason: string): RecItem => ({
    media,
    score,
    reason,
    planned: list.get(media.id)?.status === 'PLANNING',
    seasonIndex: seasonIndex(media, list),
  });

  // Para vos: recomendaciones de tus favoritos + filas por género, géneros primero.
  const bestSource = new Map<number, SourcedRecommendation>();
  for (const rec of recommendations) {
    const prev = bestSource.get(rec.media.id);
    if (!prev || rec.rating > prev.rating) bestSource.set(rec.media.id, rec);
  }
  const pool = new Map<number, RecMedia>();
  for (const media of [...recommendations.map((r) => r.media), ...Object.values(genreRows).flat()]) {
    if (!pool.has(media.id) && isRecommendable(media, list)) pool.set(media.id, media);
  }
  const forYou = [...pool.values()]
    .map((media) => {
      const source = bestSource.get(media.id);
      const strength = source ? Math.min(Math.max(source.rating, 0) / 50, 1) : 0;
      const score = 0.6 * affinity(media, profile) + 0.3 * ((media.averageScore ?? 0) / 100) + 0.1 * strength;
      const sourceEntry = source ? list.get(source.sourceId) : undefined;
      const reason = sourceEntry ? `Porque te gustó ${displayTitle(sourceEntry.media)}` : genreReason(media, profile);
      return toItem(media, score, reason);
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, FOR_YOU_POOL);

  // Para retomar: lo que dejaste por la mitad.
  const resume = input.list
    .filter((e) => e.status === 'CURRENT' || e.status === 'PAUSED')
    .flatMap((e) => {
      const available = releasedEpisodes(e.media);
      if (available === null || e.progress >= available) return [];
      const remaining = available - e.progress;
      const score = 0.6 * affinity(e.media, profile) + 0.4 * (1 - Math.min(remaining, 24) / 24);
      const item = toItem(e.media, score, resumeReason(e.progress, e.media.episodes));
      return [{ ...item, progress: e.progress }];
    })
    .sort((a, b) => b.score - a.score);

  // Una fila por género principal, por puntaje de AniList.
  const byGenre = profile.topGenres.map((genre) => {
    const seen = new Set<number>();
    const items = (genreRows[genre] ?? [])
      .filter((m) => !seen.has(m.id) && seen.add(m.id) && isRecommendable(m, list))
      .map((m) => toItem(m, (m.averageScore ?? 0) / 100, scoreReason(m)))
      .sort((a, b) => b.score - a.score)
      .slice(0, GENRE_POOL);
    return { genre, items };
  });

  return { forYou, resume, byGenre };
}
