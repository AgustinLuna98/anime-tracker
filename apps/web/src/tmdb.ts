import {
  isValidTmdbImageUrl,
  isValidTmdbToken,
  parseTmdbCache,
  serializeTmdbCache,
  TMDB_CACHE_KEY,
  TMDB_TOKEN_STORAGE_KEY,
  type ExternalLink,
  type TmdbCache,
} from '@anime-tracker/core';
import { useSyncExternalStore } from 'react';
import { ASIA_ONLY_STREAM_NOTE, hasKnownProviderDomains, providerLink } from './providerLink.ts';

export const TMDB_TOKEN_INVALID_KEY = 'anime-tracker.tmdb-token-invalid';

export interface TmdbConfigSnapshot {
  token: string | null;
  connected: boolean;
  invalid: boolean;
}

const listeners = new Set<() => void>();

function readRawToken(): string | null {
  try {
    const raw = localStorage.getItem(TMDB_TOKEN_STORAGE_KEY)?.trim() ?? '';
    return isValidTmdbToken(raw) ? raw : null;
  } catch {
    return null;
  }
}

function readInvalidFlag(): boolean {
  try {
    return localStorage.getItem(TMDB_TOKEN_INVALID_KEY) === '1';
  } catch {
    return false;
  }
}

let cachedSnapshot: TmdbConfigSnapshot = { token: null, connected: false, invalid: false };

function refreshSnapshot(): TmdbConfigSnapshot {
  const token = readRawToken();
  const connected = token !== null;
  const invalid = connected && readInvalidFlag();
  if (
    cachedSnapshot.token !== token ||
    cachedSnapshot.connected !== connected ||
    cachedSnapshot.invalid !== invalid
  ) {
    cachedSnapshot = { token, connected, invalid };
  }
  return cachedSnapshot;
}

function notify() {
  refreshSnapshot();
  for (const listener of listeners) listener();
}

function onStorage(event: StorageEvent) {
  if (
    event.key === TMDB_TOKEN_STORAGE_KEY ||
    event.key === TMDB_TOKEN_INVALID_KEY ||
    event.key === null
  ) {
    notify();
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1) {
    window.addEventListener('storage', onStorage);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      window.removeEventListener('storage', onStorage);
    }
  };
}

export function getTmdbToken(): string | null {
  return refreshSnapshot().token;
}

export function isTmdbTokenInvalid(): boolean {
  return refreshSnapshot().invalid;
}

/** Guarda el token solo en localStorage (nunca en código ni en build). No borra el caché de emparejamientos. */
export function saveTmdbToken(raw: string): boolean {
  const trimmed = raw.trim();
  if (!isValidTmdbToken(trimmed)) return false;
  try {
    localStorage.setItem(TMDB_TOKEN_STORAGE_KEY, trimmed);
    localStorage.removeItem(TMDB_TOKEN_INVALID_KEY);
  } catch {
    return false;
  }
  notify();
  return true;
}

/** Quita el token guardado sin borrar los emparejamientos de TMDB (spec §4.4). */
export function clearTmdbToken(): void {
  try {
    localStorage.removeItem(TMDB_TOKEN_STORAGE_KEY);
    localStorage.removeItem(TMDB_TOKEN_INVALID_KEY);
  } catch {
    /* sin almacenamiento disponible */
  }
  notify();
}

export function markTmdbTokenInvalid(invalid: boolean): void {
  try {
    if (invalid) localStorage.setItem(TMDB_TOKEN_INVALID_KEY, '1');
    else localStorage.removeItem(TMDB_TOKEN_INVALID_KEY);
  } catch {
    /* sin almacenamiento disponible */
  }
  notify();
}

export function useTmdbConfig(): TmdbConfigSnapshot {
  return useSyncExternalStore(subscribe, refreshSnapshot, () => cachedSnapshot);
}

export function readTmdbCache(): TmdbCache {
  try {
    return parseTmdbCache(localStorage.getItem(TMDB_CACHE_KEY));
  } catch {
    return new Map();
  }
}

export function writeTmdbCache(cache: TmdbCache): void {
  try {
    localStorage.setItem(TMDB_CACHE_KEY, serializeTmdbCache(cache));
  } catch {
    /* sin espacio o almacenamiento bloqueado */
  }
}

/**
 * Filtra los links STREAMING de AniList antes de pasarlos al core de TMDB:
 * exige siempre un proveedor registrado en PROVIDER_DOMAINS con dominio oficial verificado,
 * descarta íconos externos y excluye YouTube solo-Asia.
 */
export function filterSafeAnilistLinks(links: ExternalLink[] | null | undefined): ExternalLink[] {
  if (!links?.length) return [];
  const out: ExternalLink[] = [];
  for (const link of links) {
    if (link.isDisabled || link.type !== 'STREAMING') continue;
    const siteKey = link.site.trim().toLowerCase();
    if (!hasKnownProviderDomains(siteKey)) continue;
    if (siteKey === 'youtube' && link.notes && ASIA_ONLY_STREAM_NOTE.test(link.notes)) continue;
    const safeUrl = providerLink(link.url, siteKey);
    if (!safeUrl) continue;
    out.push({ ...link, url: safeUrl.href, icon: null });
  }
  return out;
}

/**
 * Valida la URL de un chip de "Dónde verlo": solo permite páginas de TMDB/JustWatch
 * o dominios oficiales de proveedores registrados. Nunca acepta URLs arbitrarias.
 */
export function safeWatchChipUrl(url: string | null | undefined, platformName: string): string | null {
  if (!url) return null;
  const tmdb = providerLink(url, 'tmdb');
  if (tmdb) return tmdb.href;
  const justwatch = providerLink(url, 'justwatch');
  if (justwatch) return justwatch.href;
  const siteKey = platformName.trim().toLowerCase();
  if (!hasKnownProviderDomains(siteKey)) return null;
  return providerLink(url, siteKey)?.href ?? null;
}

/** Solo imágenes alojadas en `https://image.tmdb.org/t/p/<size>/<archivo>`, sin traversal ni query. */
export function safeTmdbImageUrl(url: string | null | undefined): string | null {
  return isValidTmdbImageUrl(url) ? url : null;
}
