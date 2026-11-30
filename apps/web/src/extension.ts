import { reviveWatchGroups, type WatchGroup } from '@anime-tracker/core';
import { useEffect, useState } from 'react';

const FROM_APP = 'anime-tracker-app';
const FROM_EXT = 'anime-tracker-ext';

export const EXTENSION_ZIP = `${import.meta.env.BASE_URL}anime-tracker-extension.zip`;

/** Detecta si la extensión está instalada (ella anuncia su versión al cargar la página). */
export function useExtension(): { installed: boolean; version: string | null } {
  const [version, setVersion] = useState<string | null>(null);
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.source === window && e.data?.source === FROM_EXT && e.data.type === 'hello') setVersion(String(e.data.version));
    };
    window.addEventListener('message', onMessage);
    window.postMessage({ source: FROM_APP, type: 'ping' }, window.location.origin);
    return () => window.removeEventListener('message', onMessage);
  }, []);
  return { installed: version !== null, version };
}

export interface CrunchyrollHistory {
  groups: WatchGroup[];
  total: number;
}

/** Le pide a la extensión tu historial de Crunchyroll, ya agrupado por serie y temporada. */
export function requestCrunchyrollHistory(timeoutMs = 180_000): Promise<CrunchyrollHistory> {
  const requestId = Math.random().toString(36).slice(2);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      window.removeEventListener('message', onMessage);
      reject(new Error('La extensión no respondió. ¿Está instalada y activada?'));
    }, timeoutMs);
    function onMessage(e: MessageEvent) {
      const data = e.data as { source?: string; type?: string; requestId?: string; ok?: boolean; error?: string; groups?: unknown[]; total?: number };
      if (e.source !== window || data?.source !== FROM_EXT || data.type !== 'crunchyroll-history-result') return;
      if (data.requestId !== requestId) return;
      clearTimeout(timer);
      window.removeEventListener('message', onMessage);
      if (data.ok) resolve({ groups: reviveWatchGroups(data.groups ?? []), total: data.total ?? 0 });
      else reject(new Error(data.error ?? 'Error desconocido'));
    }
    window.addEventListener('message', onMessage);
    window.postMessage({ source: FROM_APP, type: 'crunchyroll-history', requestId }, window.location.origin);
  });
}
