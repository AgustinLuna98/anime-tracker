import type { RecItem, RecRows } from '@anime-tracker/core';

export const RECS_CACHE_PREFIX = 'anime-tracker.recs.';
export const recsCacheKey = (userId: number) => `${RECS_CACHE_PREFIX}${userId}`;

type PlannedListener = (mediaId: number) => void;
const listenersByUser = new Map<number, Set<PlannedListener>>();

function markInRows(rows: RecRows, mediaId: number): RecRows {
  const mark = (item: RecItem) => (item.media.id === mediaId ? { ...item, planned: true } : item);
  return {
    forYou: rows.forYou.map(mark),
    resume: rows.resume.map(mark),
    byGenre: rows.byGenre.map((r) => ({ genre: r.genre, items: r.items.map(mark) })),
  };
}

/** Suscribe una instancia montada de Recomendaciones a cambios de "Pendientes" hechos desde el Radar. */
export function subscribeRecsPlanned(userId: number, listener: PlannedListener): () => void {
  let set = listenersByUser.get(userId);
  if (!set) {
    set = new Set();
    listenersByUser.set(userId, set);
  }
  set.add(listener);
  return () => {
    set?.delete(listener);
    if (set?.size === 0) listenersByUser.delete(userId);
  };
}

/**
 * Marca un anime como `planned: true` en la caché de Recomendaciones y notifica
 * a cualquier vista de Recomendaciones montada en pantalla.
 */
export function markPlannedInRecs(userId: number, mediaId: number): void {
  try {
    const key = recsCacheKey(userId);
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw) as { rows?: RecRows } | null;
      if (parsed && parsed.rows && Array.isArray(parsed.rows.forYou) && Array.isArray(parsed.rows.resume) && Array.isArray(parsed.rows.byGenre)) {
        localStorage.setItem(key, JSON.stringify({ ...parsed, rows: markInRows(parsed.rows, mediaId) }));
      }
    }
  } catch {
    /* sin almacenamiento o JSON inválido: igual notificamos en memoria */
  }

  const listeners = listenersByUser.get(userId);
  if (!listeners) return;
  for (const listener of listeners) listener(mediaId);
}
