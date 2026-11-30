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
}

interface LocalShape {
  auth?: StoredAuth;
  mappings?: Record<string, Mapping>;
  events?: TrackEvent[];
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

export const clearMappings = () => browser.storage.local.remove('mappings');
