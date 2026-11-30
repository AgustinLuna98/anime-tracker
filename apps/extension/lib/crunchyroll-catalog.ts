import {
  crDubFrom,
  crunchyrollSeriesId,
  parseCrAudioLocales,
  parseCrSearch,
  parseCrSeasons,
  similarity,
  type CrDubInfo,
  type CrDubResult,
  type DubRequestItem,
} from '@anime-tracker/core';
import { crGet, hasFreshCrToken } from './crunchyroll-api.ts';

/*
 * Doblaje de Crunchyroll para la pestaña Recomendaciones. Usa la misma API
 * interna que la importación; los resultados se guardan 7 días.
 */

export const DUB_CACHE_MS = 7 * 24 * 60 * 60 * 1000;
const MATCH_THRESHOLD = 0.85;
const CONCURRENCY = 4;
const MAX_SEARCHES = 2;
const API = 'https://www.crunchyroll.com/content/v2';
const NOT_ON_CRUNCHYROLL: CrDubInfo = { onCrunchyroll: false, latam: false, spain: false, level: 'series' };

interface CachedDub {
  at: number;
  result: CrDubInfo;
}

/** Hay que dejar de consultar: no hay token o Crunchyroll pidió una pausa. */
class StopAll extends Error {}
type Get = (url: string) => Promise<{ status: number; body: unknown }>;

const cacheKey = (id: number) => `dub:${id}`;

/** Los ítems crudos de una búsqueda (`{ data: [{ items }] }` o `{ items }`), o null si no es una lista. */
function rawSearchItems(body: unknown): unknown[] | null {
  if (typeof body !== 'object' || body === null) return null;
  const o = body as Record<string, unknown>;
  const top = Array.isArray(o.data) ? o.data : Array.isArray(o.items) ? o.items : null;
  if (!top) return null;
  const groups = top.filter((g): g is { items: unknown[] } => typeof g === 'object' && g !== null && Array.isArray((g as { items?: unknown }).items));
  return groups.length > 0 ? groups.flatMap((g) => g.items) : top;
}

async function findSeries(item: DubRequestItem, get: Get): Promise<{ id: string; audioLocales: string[] } | null | 'unknown'> {
  for (const title of item.titles.slice(0, MAX_SEARCHES)) {
    const q = encodeURIComponent(title);
    const res = await get(`${API}/discover/search?q=${q}&type=series&n=5&locale=en-US`);
    const raw = res.status === 200 ? rawSearchItems(res.body) : null;
    if (!raw) return 'unknown';
    const found = parseCrSearch(res.body);
    // Hay resultados pero no los entendemos: no sabemos, no es "no está".
    if (raw.length > 0 && found.length === 0) return 'unknown';
    let best: { id: string; audioLocales: string[]; score: number } | null = null;
    for (const series of found) {
      const score = Math.max(...item.titles.map((t) => similarity(t, series.title)));
      if (score >= MATCH_THRESHOLD && (!best || score > best.score)) best = { ...series, score };
    }
    if (best) return best;
  }
  return null;
}

async function resolveOne(item: DubRequestItem, get: Get): Promise<CrDubResult> {
  let seriesId = item.crunchyrollUrl ? crunchyrollSeriesId(item.crunchyrollUrl) : null;
  let searchLocales: string[] = [];
  if (!seriesId) {
    const found = await findSeries(item, get);
    if (found === 'unknown') return 'unknown';
    if (!found) return NOT_ON_CRUNCHYROLL;
    seriesId = found.id;
    searchLocales = found.audioLocales;
  }

  if (item.seasonIndex !== null) {
    const res = await get(`${API}/cms/series/${seriesId}/seasons?locale=en-US`);
    const season = res.status === 200 ? parseCrSeasons(res.body).find((s) => s.seasonNumber === item.seasonIndex) : undefined;
    // Solo es seguro si los episodios coinciden (o alguno no se sabe): AniList y Crunchyroll parten distinto las temporadas.
    const sameSize = season && (season.episodes === null || item.episodes === null || season.episodes === item.episodes);
    if (season && sameSize) return crDubFrom(season.audioLocales, 'season');
  }
  if (searchLocales.length > 0) return crDubFrom(searchLocales, 'series');

  const res = await get(`${API}/cms/series/${seriesId}?locale=en-US`);
  const locales = res.status === 200 ? parseCrAudioLocales(res.body) : null;
  // Toda serie tiene al menos un idioma de audio: una lista vacía es que no entendimos la respuesta.
  return locales && locales.length > 0 ? crDubFrom(locales, 'series') : 'unknown';
}

/**
 * Doblaje de cada anime según Crunchyroll. Los que no se pudieron consultar
 * (sin token, o se acabó el tiempo) quedan fuera del resultado.
 */
export async function resolveDubInfo(
  items: DubRequestItem[],
  opts: { allowOpenTab: boolean; budgetMs?: number },
): Promise<Record<number, CrDubResult>> {
  const results: Record<number, CrDubResult> = {};
  const cached = (await browser.storage.local.get(items.map((i) => cacheKey(i.anilistId)))) as Record<string, CachedDub | undefined>;
  const queue: DubRequestItem[] = [];
  for (const item of items) {
    const hit = cached[cacheKey(item.anilistId)];
    if (hit && Date.now() - hit.at < DUB_CACHE_MS) results[item.anilistId] = hit.result;
    else queue.push(item);
  }
  if (queue.length === 0) return results;
  if (!opts.allowOpenTab && !(await hasFreshCrToken())) return results;

  const deadline = Date.now() + (opts.budgetMs ?? (opts.allowOpenTab ? 170_000 : 6_000));
  let stopped = false;
  const get: Get = async (url) => {
    const res = await crGet(url, { allowOpenTab: opts.allowOpenTab });
    if (!res || res.status === 429) throw new StopAll();
    return res;
  };
  const worker = async () => {
    while (!stopped && Date.now() < deadline) {
      const item = queue.shift();
      if (!item) return;
      try {
        const result = await resolveOne(item, get);
        results[item.anilistId] = result;
        if (result !== 'unknown') await browser.storage.local.set({ [cacheKey(item.anilistId)]: { at: Date.now(), result } });
      } catch (err) {
        if (err instanceof StopAll) {
          stopped = true;
          return;
        }
        results[item.anilistId] = 'unknown';
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker));
  return results;
}
