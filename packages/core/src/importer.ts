import type { ListProgress, SaveEntryInput } from './anilist/api.ts';
import type { Media, MediaListStatus } from './anilist/types.ts';
import { AniListError, isAniListAbort } from './anilist/client.ts';
import { CSV_LIMITS, CsvError } from './csv.ts';
import { AUTO_SELECT_SCORE, MIN_MATCH_SCORE, rankCandidates } from './matching.ts';
import { adjacentSeason } from './placement.ts';
import type { WatchGroup } from './watch.ts';

export interface ImportCandidate {
  key: string;
  show: string;
  season: number | null;
  watched: number;
  lastWatched: Date | null;
  media: Media | null;
  score: number;
  /** Qué tan bien coincide el nombre de la serie, antes de bajar el puntaje por la temporada. */
  titleScore?: number;
  /** false si no encontramos la temporada exacta y usamos la última que existe. */
  seasonExact: boolean;
  alternatives: Media[];
  selected: boolean;
  /** Si la búsqueda falló (p. ej. AniList limitó las consultas). Se puede reintentar. */
  error?: string;
}

export interface ImportDeps {
  search(query: string): Promise<Media[]>;
  fetchById(id: number): Promise<Media>;
}

/**
 * AniList guarda cada temporada como un anime aparte, unidos por relaciones SEQUEL.
 * Para "Temporada 3" partimos de la primera y seguimos la cadena dos veces (un
 * especial o una película en el medio se saltean). No avanza a una temporada que
 * todavía no se estrenó.
 */
export async function findSeason(
  base: Media,
  season: number,
  fetchById: (id: number) => Promise<Media>,
): Promise<{ media: Media; exact: boolean }> {
  let current = base;
  for (let i = 1; i < season; i++) {
    const next = await adjacentSeason(current, 'SEQUEL', fetchById);
    // B-SEC-2: una temporada anunciada (NOT_YET_RELEASED) no se elige: queda la anterior, sin certeza.
    if (!next || next.status === 'NOT_YET_RELEASED') return { media: current, exact: false };
    current = next;
  }
  return { media: current, exact: true };
}

export interface BuildImportOptions {
  /** Para cancelar la búsqueda (p. ej. "Cancelar" o cerrar sesión). */
  signal?: AbortSignal;
  /** Máximo de títulos a buscar (por defecto `CSV_LIMITS.maxGroups`). */
  maxGroups?: number;
}

/**
 * Busca cada serie en AniList. Lanza `CsvError('too-many-titles')` si son demasiadas
 * (avisar antes cuántos títulos se van a consultar: `groups.length`) y
 * `AniListError` con code 'aborted' si se cancela.
 */
export async function buildImportCandidates(
  groups: WatchGroup[],
  deps: ImportDeps,
  onProgress?: (done: number, total: number) => void,
  options: BuildImportOptions = {},
): Promise<ImportCandidate[]> {
  const maxGroups = options.maxGroups ?? CSV_LIMITS.maxGroups;
  if (groups.length > maxGroups) throw new CsvError('too-many-titles', { ...CSV_LIMITS, maxGroups });
  const checkCancel = () => {
    if (options.signal?.aborted) throw new AniListError('Se canceló la búsqueda.', 0, 'aborted');
  };
  const searchCache = new Map<string, Promise<Media[]>>();
  const mediaCache = new Map<number, Promise<Media>>();
  const search = (q: string) => {
    let p = searchCache.get(q);
    if (!p) {
      p = deps.search(q);
      searchCache.set(q, p);
    }
    return p;
  };
  const fetchById = (id: number) => {
    let p = mediaCache.get(id);
    if (!p) {
      p = deps.fetchById(id);
      mediaCache.set(id, p);
      p.catch(() => mediaCache.delete(id));
    }
    return p;
  };

  const result: ImportCandidate[] = [];
  let done = 0;
  for (const group of groups) {
    checkCancel();
    const isMovie = group.season === null;
    const base = {
      key: group.key,
      show: group.show,
      season: group.season,
      watched: group.watched,
      lastWatched: group.lastWatched,
    };
    try {
      const results = await search(group.show);
      const ranked = rankCandidates(group.show, results, isMovie);
      const best = ranked[0];

      let media: Media | null = null;
      let score = 0;
      let seasonExact = true;
      if (best && best.score >= MIN_MATCH_SCORE) {
        score = best.score;
        media = best.media;
        if (!isMovie && group.season && group.season > 1) {
          const found = await findSeason(best.media, group.season, fetchById);
          media = found.media;
          seasonExact = found.exact;
          if (!found.exact) score = Math.min(score, AUTO_SELECT_SCORE - 0.01);
        }
      }

      result.push({
        ...base,
        media,
        score,
        titleScore: best?.score ?? 0,
        seasonExact,
        alternatives: ranked.map((r) => r.media).filter((m) => m.id !== media?.id),
        selected: media !== null && score >= AUTO_SELECT_SCORE,
      });
    } catch (err) {
      // Cancelado o sesión inválida: no tiene sentido seguir buscando.
      if (isAniListAbort(err) || (err instanceof AniListError && err.code === 'auth')) throw err;
      checkCancel();
      // No lo damos por "no es anime": lo marcamos para reintentar.
      searchCache.delete(group.show);
      result.push({
        ...base,
        media: null,
        score: 0,
        seasonExact: true,
        alternatives: [],
        selected: false,
        error: (err as Error).message || 'Error al buscar en AniList',
      });
    }
    onProgress?.(++done, groups.length);
  }
  return result;
}

/** Más de esto sin ver una serie sin terminar la marca como "En pausa". */
export const PAUSED_AFTER_DAYS = 180;

export interface PlannedSave extends SaveEntryInput {
  media: Media;
}

/**
 * Convierte las coincidencias elegidas en guardados para AniList. Junta
 * duplicados, no pasa del total de episodios y nunca baja un progreso que
 * ya tenías.
 */
export function planImport(
  candidates: ImportCandidate[],
  existing: Map<number, ListProgress>,
  now: Date = new Date(),
): PlannedSave[] {
  const byMedia = new Map<number, { media: Media; watched: number; lastWatched: Date | null }>();
  for (const c of candidates) {
    if (!c.selected || !c.media) continue;
    const prev = byMedia.get(c.media.id);
    const lastWatched =
      prev?.lastWatched && c.lastWatched
        ? (prev.lastWatched > c.lastWatched ? prev.lastWatched : c.lastWatched)
        : (prev?.lastWatched ?? c.lastWatched);
    byMedia.set(c.media.id, {
      media: c.media,
      watched: Math.max(prev?.watched ?? 0, c.watched),
      lastWatched,
    });
  }

  const plans: PlannedSave[] = [];
  for (const { media, watched, lastWatched } of byMedia.values()) {
    const total = media.episodes;
    const progress = Math.max(0, total ? Math.min(watched, total) : watched);
    const complete = total !== null && progress >= total;

    const current = existing.get(media.id);
    if (current && (current.status === 'COMPLETED' || current.progress >= progress)) continue;

    let status: MediaListStatus = 'CURRENT';
    if (complete) status = 'COMPLETED';
    else if (lastWatched) {
      const days = (now.getTime() - lastWatched.getTime()) / 86_400_000;
      if (days > PAUSED_AFTER_DAYS) status = 'PAUSED';
    }
    plans.push({ mediaId: media.id, status, progress, media });
  }
  return plans;
}
