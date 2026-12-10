import {
  ARGENTINA_TZ,
  SUMMARY_MAX_REQUESTS,
  addToMediaCache,
  fetchFirstActivityAt,
  fetchLifetimeStats,
  fetchSummaryMedia,
  fetchYearEntries,
  mergeYearActivities,
  missingMediaIds,
  readYearActivities,
  refreshCursor,
  summarizeYear,
  summaryMediaIds,
  summaryYears,
  yearCacheAction,
  yearCacheAfterRead,
  yearCacheTotals,
  type LifetimeStats,
  type SummaryEntry,
  type SummaryMedia,
  type YearCache,
  type YearSummary,
  type YearTotals,
} from '@anime-tracker/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  currentArgentinaYear,
  readFirstActivityCache,
  readMediaCache,
  readYearCache,
  removeYearCache,
  writeFirstActivityCache,
  writeMediaCache,
  writeYearCache,
} from './summary.ts';

export interface SummaryProgress {
  phase: 'activities' | 'media';
  requests: number;
  maxRequests: number;
  ratio: number;
}

export interface UseYearSummaryResult {
  years: number[];
  currentYear: number;
  summary: YearSummary | null;
  lifetime: LifetimeStats | null;
  loading: boolean;
  refreshing: boolean;
  incomplete: boolean;
  progress: SummaryProgress | null;
  error: string | null;
  recalculate: () => void;
  continueReading: () => void;
  retry: () => void;
}

function errorMessage(err: unknown): string {
  if (err instanceof Error && err.message.trim()) return err.message;
  return 'No se pudo cargar el resumen del año.';
}

export function useYearSummary(
  token: string,
  userId: number,
  year: number,
  includeBursts: boolean,
): UseYearSummaryResult {
  const queryClient = useQueryClient();
  const currentYear = currentArgentinaYear();

  const [totals, setTotals] = useState<YearTotals | null>(() => {
    const cached = readYearCache(userId, year);
    return cached ? yearCacheTotals(cached, ARGENTINA_TZ) : null;
  });
  const [medias, setMedias] = useState<SummaryMedia[]>(() =>
    Object.values(readMediaCache(userId).items).map((item) => item.media),
  );
  const [loading, setLoading] = useState<boolean>(() => readYearCache(userId, year) === null);
  const [refreshing, setRefreshing] = useState(false);
  const [incomplete, setIncomplete] = useState<boolean>(() => {
    const cached = readYearCache(userId, year);
    return cached?.kind === 'activities' && !cached.done;
  });
  const [progress, setProgress] = useState<SummaryProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const runIdRef = useRef(0);
  /** Respaldo en memoria del año activo cuando localStorage falla por QuotaExceededError. */
  const memoryCacheRef = useRef<{ userId: number; year: number; cache: YearCache } | null>(null);

  const firstActivityQuery = useQuery({
    queryKey: ['summary-first-activity', userId],
    staleTime: Infinity,
    initialData: () => {
      const cached = readFirstActivityCache(userId);
      return cached.found ? cached.value : undefined;
    },
    queryFn: async ({ signal }) => {
      const value = await fetchFirstActivityAt(token, userId, { signal });
      if (!signal.aborted) writeFirstActivityCache(userId, value);
      return value;
    },
  });

  const entriesQuery = useQuery({
    queryKey: ['summary-entries', userId],
    staleTime: 10 * 60_000,
    queryFn: ({ signal }) => fetchYearEntries(token, userId, { signal }),
  });

  const lifetimeQuery = useQuery({
    queryKey: ['summary-lifetime', userId],
    staleTime: 10 * 60_000,
    queryFn: ({ signal }) => fetchLifetimeStats(token, userId, { signal }),
  });

  useEffect(() => {
    const runId = ++runIdRef.current;
    const controller = new AbortController();
    const now = Date.now();
    const nowYear = currentArgentinaYear(now);
    const mem = memoryCacheRef.current;
    const memoryCached = mem && mem.userId === userId && mem.year === year ? mem.cache : null;
    if (mem && !memoryCached) memoryCacheRef.current = null;
    const cached = memoryCached ?? readYearCache(userId, year);
    const action = yearCacheAction(cached, now, nowYear);

    const mediaCacheInitial = readMediaCache(userId, now);
    setMedias(Object.values(mediaCacheInitial.items).map((item) => item.media));
    setError(null);

    if (cached) {
      setTotals(yearCacheTotals(cached, ARGENTINA_TZ));
      setIncomplete(cached.kind === 'activities' && !cached.done);
      setLoading(false);
    } else {
      setTotals(null);
      setIncomplete(false);
      setLoading(true);
    }

    const isFreshRead = action !== 'ok';
    setRefreshing(isFreshRead && cached !== null);
    setProgress(
      isFreshRead
        ? { phase: 'activities', requests: 0, maxRequests: SUMMARY_MAX_REQUESTS, ratio: 0 }
        : null,
    );

    const run = async () => {
      try {
        let activeTotals: YearTotals;
        let isIncomplete = false;

        if (action === 'ok' && cached) {
          activeTotals = yearCacheTotals(cached, ARGENTINA_TZ);
        } else {
          const savedActivities = cached?.kind === 'activities' ? cached.activities : [];
          const cursor =
            action === 'resume' && cached?.kind === 'activities'
              ? cached.cursor
              : action === 'refresh' && cached?.kind === 'activities'
                ? refreshCursor(cached.cursor)
                : null;

          const read = await readYearActivities(token, userId, year, {
            cursor,
            now,
            signal: controller.signal,
            timeZone: ARGENTINA_TZ,
            onPage: ({ progress: ratio, requests }) => {
              if (runId !== runIdRef.current || controller.signal.aborted) return;
              setProgress({
                phase: 'activities',
                requests,
                maxRequests: SUMMARY_MAX_REQUESTS,
                ratio,
              });
            },
          });

          if (runId !== runIdRef.current || controller.signal.aborted) return;

          const merged =
            action === 'read' ? read.activities : mergeYearActivities(savedActivities, read.activities);
          const nextCache = yearCacheAfterRead(
            year,
            { activities: merged, cursor: read.cursor, done: read.done },
            Date.now(),
            currentArgentinaYear(),
            ARGENTINA_TZ,
          );
          const persisted = writeYearCache(userId, year, nextCache);
          memoryCacheRef.current = persisted ? null : { userId, year, cache: nextCache };
          activeTotals = yearCacheTotals(nextCache, ARGENTINA_TZ);
          isIncomplete = !read.done;
          setTotals(activeTotals);
          setIncomplete(isIncomplete);
        }

        let entries: SummaryEntry[] = [];
        try {
          entries = await queryClient.ensureQueryData({
            queryKey: ['summary-entries', userId],
            staleTime: 10 * 60_000,
            queryFn: ({ signal }) => fetchYearEntries(token, userId, { signal }),
          });
        } catch {
          // Si falla la lista de completados, igual mostramos actividad y horas.
          entries = queryClient.getQueryData<SummaryEntry[]>(['summary-entries', userId]) ?? [];
        }

        if (runId !== runIdRef.current || controller.signal.aborted) return;

        const currentMediaCache = readMediaCache(userId);
        const neededIds = summaryMediaIds(activeTotals, entries, ARGENTINA_TZ);
        const missing = missingMediaIds(currentMediaCache, neededIds);

        if (missing.length > 0) {
          setProgress({ phase: 'media', requests: 0, maxRequests: Math.ceil(missing.length / 50), ratio: 0.92 });
          const fetched = await fetchSummaryMedia(token, missing, { signal: controller.signal });
          if (runId !== runIdRef.current || controller.signal.aborted) return;
          const updated = addToMediaCache(currentMediaCache, fetched, Date.now());
          writeMediaCache(userId, updated);
          setMedias(Object.values(updated.items).map((item) => item.media));
        }

        if (runId !== runIdRef.current || controller.signal.aborted) return;
        setLoading(false);
        setRefreshing(false);
        setProgress(null);
      } catch (err) {
        if (runId !== runIdRef.current || controller.signal.aborted) return;
        setError(errorMessage(err));
        setLoading(false);
        setRefreshing(false);
        setProgress(null);
      }
    };

    void run();

    return () => {
      controller.abort();
    };
  }, [token, userId, year, reloadNonce, queryClient]);

  const recalculate = useCallback(() => {
    memoryCacheRef.current = null;
    removeYearCache(userId, year);
    void queryClient.invalidateQueries({ queryKey: ['summary-entries', userId] });
    void queryClient.invalidateQueries({ queryKey: ['summary-lifetime', userId] });
    setReloadNonce((n) => n + 1);
  }, [userId, year, queryClient]);

  const continueReading = useCallback(() => {
    setReloadNonce((n) => n + 1);
  }, []);

  const retry = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['summary-entries', userId] });
    void queryClient.invalidateQueries({ queryKey: ['summary-lifetime', userId] });
    setReloadNonce((n) => n + 1);
  }, [userId, queryClient]);

  const years = useMemo(() => {
    const list = summaryYears(firstActivityQuery.data ?? null, Date.now(), ARGENTINA_TZ);
    if (!list.includes(year) && year <= currentYear && year >= 2015) {
      return [...list, year].sort((a, b) => b - a);
    }
    return [...list].sort((a, b) => b - a);
  }, [firstActivityQuery.data, year, currentYear]);

  const entries = entriesQuery.data ?? [];

  const summary = useMemo(() => {
    if (!totals) return null;
    return summarizeYear(totals, entries, medias, { includeBursts, timeZone: ARGENTINA_TZ });
  }, [totals, entries, medias, includeBursts]);

  return {
    years,
    currentYear,
    summary,
    lifetime: lifetimeQuery.data ?? null,
    loading,
    refreshing,
    incomplete,
    progress,
    error,
    recalculate,
    continueReading,
    retry,
  };
}
