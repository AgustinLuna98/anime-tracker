import type { TrackEvent } from './messages.ts';

export interface StoredAuth {
  token: string;
  expiresAt: number;
  viewer: { id: number; name: string; avatar: string | null };
}

export interface Mapping {
  mediaId: number;
  title: string;
  episodes: number | null;
  siteUrl: string | null;
  cover: string | null;
  /** Solo en "no es anime": lo dijiste vos (si no, es que no lo encontramos y se puede elegir a mano). */
  dismissed?: boolean;
}

/** Una serie que no encontramos en AniList y todavía podés elegir a mano. */
export interface Unmatched {
  key: string;
  source: 'crunchyroll' | 'netflix';
  show: string;
  season: number | null;
  /** El último episodio que viste mientras tanto (para marcarlo al elegir). */
  maxEpisode: number | null;
  /** Los episodios que quedan registrados al elegir (fuente:id). */
  doneKeys: string[];
  at: number;
}

interface LocalShape {
  auth?: StoredAuth;
  mappings?: Record<string, Mapping>;
  events?: TrackEvent[];
  unmatched?: Record<string, Unmatched>;
  /** Episodios ya registrados (fuente:id), para no guardar dos veces. */
  done?: string[];
}

async function get<K extends keyof LocalShape>(key: K): Promise<LocalShape[K]> {
  const data = (await browser.storage.local.get(key)) as LocalShape;
  return data[key];
}

async function set<K extends keyof LocalShape>(key: K, value: LocalShape[K]): Promise<void> {
  await browser.storage.local.set({ [key]: value });
}

export async function getAuth(): Promise<StoredAuth | null> {
  const auth = await get('auth');
  if (!auth || auth.expiresAt <= Date.now()) return null;
  return auth;
}

export const setAuth = (auth: StoredAuth | undefined) =>
  auth ? set('auth', auth) : browser.storage.local.remove('auth');

export async function getMapping(key: string): Promise<Mapping | null> {
  return (await get('mappings'))?.[key] ?? null;
}

export async function setMapping(key: string, mapping: Mapping): Promise<void> {
  const all = (await get('mappings')) ?? {};
  all[key] = mapping;
  await set('mappings', all);
}

export async function getEvents(): Promise<TrackEvent[]> {
  return (await get('events')) ?? [];
}

export async function addEvent(event: TrackEvent): Promise<void> {
  const events = [event, ...(await getEvents())].slice(0, 30);
  await set('events', events);
}

export async function isDone(id: string): Promise<boolean> {
  return ((await get('done')) ?? []).includes(id);
}

export async function markDone(id: string): Promise<void> {
  const done = [id, ...((await get('done')) ?? []).filter((d) => d !== id)].slice(0, 500);
  await set('done', done);
}

export async function getUnmatched(): Promise<Unmatched[]> {
  return Object.values((await get('unmatched')) ?? {}).sort((a, b) => b.at - a.at);
}

export async function getUnmatchedByKey(key: string): Promise<Unmatched | null> {
  return (await get('unmatched'))?.[key] ?? null;
}

export async function putUnmatched(item: Unmatched): Promise<void> {
  const all = (await get('unmatched')) ?? {};
  all[item.key] = item;
  // Las 20 más recientes alcanzan.
  const kept = Object.values(all).sort((a, b) => b.at - a.at).slice(0, 20);
  await set('unmatched', Object.fromEntries(kept.map((u) => [u.key, u])));
}

export async function removeUnmatched(key: string): Promise<void> {
  const all = (await get('unmatched')) ?? {};
  delete all[key];
  await set('unmatched', all);
}

export const clearMappings = () => browser.storage.local.remove(['mappings', 'unmatched']);
