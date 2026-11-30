import {
  addToPlanning,
  buildRows,
  buildTasteProfile,
  fetchGenreRows,
  fetchProfile,
  fetchRecommendationsFor,
  fetchSpanishVoices,
  genresToFetch,
  type DubFilter,
  type DubRequestItem,
  type ProfileEntry,
  type RecItem,
  type RecRows,
  type TasteProfile,
} from '@anime-tracker/core';
import { useCallback, useEffect, useRef, useState } from 'react';

const CACHE_TTL_MS = 12 * 60 * 60 * 1000;
const cacheKey = (userId: number) => `anime-tracker.recs.${userId}`;
const FILTERS_KEY = 'anime-tracker.recs.filters';

interface CachedRecs {
  at: number;
  /** updatedAt más reciente de la lista (sin contar pendientes): si cambia, se recalcula. */
  listUpdatedAt: number;
  topGenres: string[];
  rows: RecRows;
}

export type MinScore = 0 | 60 | 70 | 80;
export interface RecFilters {
  minScore: MinScore;
  dub: DubFilter;
}

const DEFAULT_FILTERS: RecFilters = { minScore: 70, dub: 'all' };

export function readFilters(): RecFilters {
  try {
    const raw = JSON.parse(localStorage.getItem(FILTERS_KEY) ?? 'null') as Partial<RecFilters> | null;
    const minScore = [0, 60, 70, 80].includes(raw?.minScore as number) ? (raw!.minScore as MinScore) : DEFAULT_FILTERS.minScore;
    const dub = raw?.dub === 'spanish' || raw?.dub === 'latam' || raw?.dub === 'all' ? raw.dub : DEFAULT_FILTERS.dub;
    return { minScore, dub };
  } catch {
    return DEFAULT_FILTERS;
  }
}

export function saveFilters(filters: RecFilters): void {
  try {
    localStorage.setItem(FILTERS_KEY, JSON.stringify(filters));
  } catch {
    /* sin almacenamiento */
  }
}

function readCache(userId: number): CachedRecs | null {
  try {
    return JSON.parse(localStorage.getItem(cacheKey(userId)) ?? 'null') as CachedRecs | null;
  } catch {
    return null;
  }
}

function writeCache(userId: number, value: CachedRecs): void {
  try {
    localStorage.setItem(cacheKey(userId), JSON.stringify(value));
  } catch {
    /* sin lugar: se recalcula la próxima vez */
  }
}

/** Firma de la lista para saber si cambió: agregar pendientes no la cambia. */
function listSignature(list: ProfileEntry[]): number {
  return list.reduce((max, e) => (e.status === 'PLANNING' ? max : Math.max(max, e.updatedAt)), 0);
}

function mapItems(rows: RecRows, fn: (item: RecItem) => RecItem): RecRows {
  return {
    forYou: rows.forYou.map(fn),
    resume: rows.resume.map(fn),
    byGenre: rows.byGenre.map((r) => ({ genre: r.genre, items: r.items.map(fn) })),
  };
}

export function allItems(rows: RecRows): RecItem[] {
  const seen = new Map<number, RecItem>();
  for (const item of [...rows.forYou, ...rows.resume, ...rows.byGenre.flatMap((r) => r.items)]) {
    if (!seen.has(item.media.id)) seen.set(item.media.id, item);
  }
  return [...seen.values()];
}

export type RecStage = 'profile' | 'genres' | 'favorites' | 'dub' | null;

export interface RecommendationsState {
  rows: RecRows | null;
  topGenres: string[];
  /** Qué está cargando ahora (null = nada). */
  stage: RecStage;
  error: string | null;
  updatedAt: number | null;
  refresh: () => void;
  markPlanned: (mediaId: number) => Promise<void>;
}

export function useRecommendations(token: string, userId: number): RecommendationsState {
  const cached = useRef(readCache(userId));
  const [rows, setRows] = useState<RecRows | null>(cached.current?.rows ?? null);
  const [topGenres, setTopGenres] = useState<string[]>(cached.current?.topGenres ?? []);
  const [stage, setStage] = useState<RecStage>('profile');
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<number | null>(cached.current?.at ?? null);
  const run = useRef(0);

  const load = useCallback(
    async (force: boolean) => {
      const id = ++run.current;
      const alive = () => id === run.current;
      setError(null);
      try {
        setStage('profile');
        const list = await fetchProfile(token, userId);
        if (!alive()) return;
        const signature = listSignature(list);
        const planned = new Set(list.filter((e) => e.status === 'PLANNING').map((e) => e.mediaId));
        const cache = readCache(userId);
        if (!force && cache && cache.listUpdatedAt === signature && Date.now() - cache.at < CACHE_TTL_MS) {
          setRows(mapItems(cache.rows, (item) => ({ ...item, planned: planned.has(item.media.id) })));
          setTopGenres(cache.topGenres);
          setUpdatedAt(cache.at);
          setStage(null);
          return;
        }

        const profile: TasteProfile = buildTasteProfile(list);
        const empty = { profile, list, recommendations: [], genreRows: {} };
        setTopGenres(profile.topGenres);
        // "Para retomar" ya está; el resto sigue mostrando la caché (o esqueletos) hasta que llegue.
        const first = buildRows(empty);
        setRows((prev) => (prev ? { ...prev, resume: first.resume } : first));

        setStage('genres');
        const genreRows = await fetchGenreRows(token, genresToFetch(profile));
        if (!alive()) return;
        setRows(buildRows({ ...empty, genreRows }));

        setStage('favorites');
        const recommendations = await fetchRecommendationsFor(token, profile.favorites);
        if (!alive()) return;
        let built = buildRows({ ...empty, genreRows, recommendations });
        setRows(built);

        setStage('dub');
        const voices = await fetchSpanishVoices(token, allItems(built).map((i) => i.media.id));
        if (!alive()) return;
        built = mapItems(built, (item) => ({ ...item, media: { ...item.media, hasSpanishVoices: voices.has(item.media.id) } }));
        setRows(built);

        const at = Date.now();
        writeCache(userId, { at, listUpdatedAt: signature, topGenres: profile.topGenres, rows: built });
        setUpdatedAt(at);
        setStage(null);
      } catch (err) {
        if (!alive()) return;
        setError((err as Error).message);
        setStage(null);
      }
    },
    [token, userId],
  );

  useEffect(() => {
    void load(false);
    return () => {
      run.current++;
    };
  }, [load]);

  const markPlanned = useCallback(
    async (mediaId: number) => {
      await addToPlanning(token, mediaId);
      const mark = (item: RecItem) => (item.media.id === mediaId ? { ...item, planned: true } : item);
      setRows((current) => (current ? mapItems(current, mark) : current));
      const cache = readCache(userId);
      if (cache) writeCache(userId, { ...cache, rows: mapItems(cache.rows, mark) });
    },
    [token, userId],
  );

  return { rows, topGenres, stage, error, updatedAt, refresh: () => void load(true), markPlanned };
}

/** Lo que la extensión necesita para buscar el doblaje en Crunchyroll. */
export function toDubRequest(item: RecItem): DubRequestItem {
  const { title } = item.media;
  const titles = [title.english, title.romaji, title.userPreferred].filter(
    (t, i, all): t is string => !!t && all.indexOf(t) === i,
  );
  return {
    anilistId: item.media.id,
    titles,
    crunchyrollUrl: crunchyrollLink(item) ?? null,
    seasonIndex: item.seasonIndex,
  };
}

export function crunchyrollLink(item: RecItem): string | undefined {
  return item.media.externalLinks?.find((l) => l.site === 'Crunchyroll')?.url;
}
