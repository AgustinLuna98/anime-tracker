import { ARGENTINA_TZ, SUMMARY_FIRST_YEAR, defaultSummaryYear } from '@anime-tracker/core';
import { useSyncExternalStore } from 'react';

const ANIME_HASH = /^#\/anime\/([1-9]\d*)$/;
const SUMMARY_HASH = /^#\/resumen(?:\/(\d{4}))?$/;

const listeners = new Set<() => void>();
let lastHash = typeof window !== 'undefined' ? window.location.hash : '';
/** Recuerda el año de resumen si se abrió una ficha `#/anime/{id}` desde `#/resumen/{año}`. */
let summaryBehindAnime: number | null = null;

function syncRouteMemory() {
  if (typeof window === 'undefined') return;
  const current = window.location.hash;
  if (current === lastHash) return;
  const prevSummary = parseSummaryHash(lastHash);
  const nextAnime = parseAnimeHash(current);
  const nextSummary = parseSummaryHash(current);

  if (prevSummary !== null && nextAnime !== null) {
    summaryBehindAnime = prevSummary;
  } else if (nextSummary !== null || nextAnime === null) {
    summaryBehindAnime = null;
  }
  lastHash = current;
}

function notify() {
  syncRouteMemory();
  for (const listener of listeners) listener();
}

export function parseAnimeHash(hash: string): number | null {
  const match = ANIME_HASH.exec(hash);
  if (!match) return null;
  const id = Number(match[1]);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export function parseSummaryHash(hash: string, now = Date.now()): number | null {
  const match = SUMMARY_HASH.exec(hash);
  if (!match) return null;
  if (!match[1]) return defaultSummaryYear(now, ARGENTINA_TZ);
  const year = Number(match[1]);
  return Number.isSafeInteger(year) && year >= SUMMARY_FIRST_YEAR && year <= 9999 ? year : null;
}

export function animeHref(id: number): string {
  return `#/anime/${id}`;
}

export function summaryHref(year: number): string {
  return `#/resumen/${year}`;
}

export function openAnime(id: number): void {
  if (!Number.isSafeInteger(id) || id <= 0) return;
  const target = animeHref(id);
  if (window.location.hash === target) return;
  const currentSummary = parseSummaryHash(window.location.hash);
  if (currentSummary !== null) summaryBehindAnime = currentSummary;
  window.location.hash = target;
  lastHash = window.location.hash;
  for (const listener of listeners) listener();
}

export function closeAnime(): void {
  if (!parseAnimeHash(window.location.hash)) return;
  const returnYear = summaryBehindAnime;
  summaryBehindAnime = null;
  if (returnYear !== null) {
    window.history.replaceState(
      window.history.state,
      '',
      window.location.pathname + window.location.search + summaryHref(returnYear),
    );
  } else {
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
  }
  lastHash = window.location.hash;
  for (const listener of listeners) listener();
}

export function openSummary(year?: number): void {
  const targetYear = year ?? defaultSummaryYear(Date.now(), ARGENTINA_TZ);
  if (!Number.isSafeInteger(targetYear) || targetYear < SUMMARY_FIRST_YEAR || targetYear > 9999) return;
  summaryBehindAnime = null;
  const target = summaryHref(targetYear);
  if (window.location.hash === target) return;
  window.location.hash = target;
  lastHash = window.location.hash;
  for (const listener of listeners) listener();
}

export function replaceSummaryYear(year: number): void {
  if (!Number.isSafeInteger(year) || year < SUMMARY_FIRST_YEAR || year > 9999) return;
  summaryBehindAnime = null;
  const target = summaryHref(year);
  if (window.location.hash === target) return;
  window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search + target);
  lastHash = window.location.hash;
  for (const listener of listeners) listener();
}

export function closeSummary(): void {
  summaryBehindAnime = null;
  if (!parseSummaryHash(window.location.hash)) {
    for (const listener of listeners) listener();
    return;
  }
  window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
  lastHash = window.location.hash;
  for (const listener of listeners) listener();
}

/** Limpia tanto `#/anime/{id}` como `#/resumen/{año}` (al cerrar o cambiar sesión). */
export function closeHashRoutes(): void {
  summaryBehindAnime = null;
  if (parseAnimeHash(window.location.hash) !== null || parseSummaryHash(window.location.hash) !== null) {
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
  }
  lastHash = window.location.hash;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1) {
    lastHash = window.location.hash;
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

function getAnimeSnapshot(): number | null {
  return parseAnimeHash(window.location.hash);
}

function getSummarySnapshot(): number | null {
  const direct = parseSummaryHash(window.location.hash);
  if (direct !== null) return direct;
  if (parseAnimeHash(window.location.hash) !== null && summaryBehindAnime !== null) {
    return summaryBehindAnime;
  }
  return null;
}

/** Lee `#/anime/{id}` de la URL y sincroniza con el botón Atrás del navegador. */
export function useAnimeHashRoute(): number | null {
  return useSyncExternalStore(subscribe, getAnimeSnapshot, () => null);
}

/** Lee `#/resumen/{año}` de la URL (manteniéndolo activo detrás de `#/anime/{id}` si se abrió desde allí). */
export function useSummaryHashRoute(): number | null {
  return useSyncExternalStore(subscribe, getSummarySnapshot, () => null);
}
