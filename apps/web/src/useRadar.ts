import { isRadarScanDue, type RadarCache } from '@anime-tracker/core';
import { useIsFetching, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { radarQueryKey, readRadarCache, runRadarScan } from './radar.ts';
import { useRateLimitPause } from './useRateLimitPause.ts';

/** Tiempo de espera después de que termine Siguiendo/Novedades para dar prioridad a lo visible. */
export const RADAR_BG_DELAY_MS = 1500;

/** Lee y observa el estado reactivo de la caché del radar en React Query. */
export function useRadarCache(userId: number): RadarCache {
  const query = useQuery<RadarCache>({
    queryKey: radarQueryKey(userId),
    queryFn: () => readRadarCache(userId),
    initialData: () => readRadarCache(userId),
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
  return query.data;
}

/**
 * Escaneo automático del radar al abrir la app (spec §1.2):
 * corre en segundo plano si pasaron ≥ 24 h, nunca se escaneó o quedó un escaneo a medias,
 * esperando a que terminen Siguiendo y Novedades para no competir por la cola de AniList.
 */
export function useRadarBackgroundScan(
  userId: number,
  token: string,
  opts: { delayMs?: number; enabled?: boolean } = {},
): void {
  const { delayMs = RADAR_BG_DELAY_MS, enabled = true } = opts;
  const queryClient = useQueryClient();
  const { seconds } = useRateLimitPause();
  const watchingFetching = useIsFetching({ queryKey: ['watching', userId] });
  const novedadesFetching = useIsFetching({ queryKey: ['novedades', userId] });
  const attemptedForUser = useRef<number | null>(null);
  const unmountController = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    unmountController.current = controller;
    return () => {
      controller.abort();
      if (unmountController.current === controller) unmountController.current = null;
    };
  }, [userId, token]);

  useEffect(() => {
    if (!enabled) return;
    if (attemptedForUser.current === userId) return;
    if (watchingFetching > 0 || novedadesFetching > 0 || seconds > 0) return;

    const current = queryClient.getQueryData<RadarCache>(radarQueryKey(userId)) ?? readRadarCache(userId);
    if (!isRadarScanDue(current, Date.now())) {
      attemptedForUser.current = userId;
      return;
    }

    const timer = setTimeout(() => {
      const controller = unmountController.current;
      if (!controller || controller.signal.aborted) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      attemptedForUser.current = userId;
      void runRadarScan(userId, token, queryClient, { signal: controller.signal }).catch(() => {
        /* silencioso en segundo plano: la sección Vuelven ofrece "Revisar ahora" */
      });
    }, delayMs);

    return () => {
      clearTimeout(timer);
    };
  }, [enabled, userId, token, watchingFetching, novedadesFetching, seconds, delayMs, queryClient]);
}
