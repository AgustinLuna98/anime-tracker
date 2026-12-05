import { useSyncExternalStore } from 'react';

const ANIME_HASH = /^#\/anime\/([1-9]\d*)$/;

const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

export function parseAnimeHash(hash: string): number | null {
  const match = ANIME_HASH.exec(hash);
  if (!match) return null;
  const id = Number(match[1]);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export function animeHref(id: number): string {
  return `#/anime/${id}`;
}

export function openAnime(id: number): void {
  if (!Number.isSafeInteger(id) || id <= 0) return;
  const target = animeHref(id);
  if (window.location.hash === target) return;
  window.location.hash = target;
  notify();
}

export function closeAnime(): void {
  if (!parseAnimeHash(window.location.hash)) return;
  window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
  notify();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1) {
    window.addEventListener('hashchange', notify);
    window.addEventListener('popstate', notify);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      window.removeEventListener('hashchange', notify);
      window.removeEventListener('popstate', notify);
    }
  };
}

function getSnapshot(): number | null {
  return parseAnimeHash(window.location.hash);
}

/** Lee `#/anime/{id}` de la URL y sincroniza con el botón Atrás del navegador. */
export function useAnimeHashRoute(): number | null {
  return useSyncExternalStore(subscribe, getSnapshot, () => null);
}
