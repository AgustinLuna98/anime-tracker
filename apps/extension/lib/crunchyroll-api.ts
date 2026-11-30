import {
  crunchyrollEpisodeInfo,
  crunchyrollSeasonStart,
  extractHistoryItems,
  type CrPanel,
  type CrunchyrollEpisodeInfo,
  type CrunchyrollHistoryItem,
} from '@anime-tracker/core';

/*
 * Crunchyroll no tiene API pública. En vez de imitar su login, escuchamos los
 * pedidos que hace su propia web (con tu sesión) y reusamos el token que manda.
 * Por eso hace falta tener crunchyroll.com abierto y con sesión iniciada.
 */

const CR_HOSTS = ['https://www.crunchyroll.com/*', 'https://beta-api.crunchyroll.com/*'];
const TOKEN_MAX_AGE_MS = 4 * 60 * 1000;
const UUID_IN_PATH = /\/content\/v\d\/(?:watch-history\/)?([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\b/i;

interface CrAuth {
  token: string;
  capturedAt: number;
  accountId: string | null;
}

let auth: CrAuth | null = null;
const waiters = new Set<() => void>();

async function persist() {
  try {
    await browser.storage.session.set({ crAuth: auth });
  } catch {
    // storage.session no existe en algunos navegadores: queda solo en memoria.
  }
}

async function restore() {
  if (auth) return;
  try {
    const data = (await browser.storage.session.get('crAuth')) as { crAuth?: CrAuth | null };
    auth = data.crAuth ?? null;
  } catch {
    /* sin storage.session */
  }
}

/** Hay que llamarlo al arrancar el service worker (en el primer tick). */
export function startCrunchyrollTokenCapture(): void {
  const listener = (details: { url: string; requestHeaders?: { name: string; value?: string }[] }) => {
    const header = details.requestHeaders?.find((h) => h.name.toLowerCase() === 'authorization')?.value;
    if (!header?.startsWith('Bearer ')) return undefined;
    const accountId = UUID_IN_PATH.exec(new URL(details.url).pathname)?.[1] ?? auth?.accountId ?? null;
    auth = { token: header.slice(7), capturedAt: Date.now(), accountId };
    void persist();
    for (const resolve of waiters) resolve();
    waiters.clear();
    return undefined;
  };
  try {
    browser.webRequest.onBeforeSendHeaders.addListener(listener, { urls: CR_HOSTS }, ['requestHeaders', 'extraHeaders']);
  } catch {
    // Firefox no conoce 'extraHeaders'.
    browser.webRequest.onBeforeSendHeaders.addListener(listener, { urls: CR_HOSTS }, ['requestHeaders']);
  }
}

function waitForToken(timeoutMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      resolve(true);
    };
    const timer = setTimeout(() => {
      waiters.delete(done);
      resolve(false);
    }, timeoutMs);
    waiters.add(done);
  });
}

export class CrunchyrollError extends Error {}

function isFresh(a: CrAuth | null): a is CrAuth {
  return a !== null && Date.now() - a.capturedAt < TOKEN_MAX_AGE_MS;
}

/** Hay un token de Crunchyroll reciente (p. ej. porque crunchyroll.com está abierto en otra pestaña). */
export async function hasFreshCrToken(): Promise<boolean> {
  await restore();
  return isFresh(auth);
}

let opening: Promise<CrAuth> | null = null;

/** Consigue un token reciente. Si no hay, abre crunchyroll.com en segundo plano para que la web pida uno. */
async function ensureAuth(forceFresh = false): Promise<CrAuth> {
  await restore();
  if (!forceFresh && isFresh(auth)) return auth;
  // Si ya hay una pestaña abriéndose, esperar esa en vez de abrir otra.
  opening ??= openForToken().finally(() => {
    opening = null;
  });
  return opening;
}

async function openForToken(): Promise<CrAuth> {
  const tab = await browser.tabs.create({ url: 'https://www.crunchyroll.com/history', active: false });
  try {
    const ok = await waitForToken(30_000);
    if (!ok || !auth) {
      throw new CrunchyrollError(
        'No pude conectarme a Crunchyroll. Abrí crunchyroll.com en este navegador, iniciá sesión y probá de nuevo.',
      );
    }
    return auth;
  } finally {
    if (tab.id !== undefined) await browser.tabs.remove(tab.id).catch(() => undefined);
  }
}

async function crFetch(url: string, token: string): Promise<{ status: number; body: unknown }> {
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
  const body = await res.json().catch(() => null);
  return { status: res.status, body };
}

async function withAuth<T>(fn: (a: CrAuth) => Promise<T>): Promise<T> {
  try {
    return await fn(await ensureAuth());
  } catch (err) {
    if (err instanceof UnauthorizedError) return fn(await ensureAuth(true));
    throw err;
  }
}

class UnauthorizedError extends Error {}

async function getJson(url: string, a: CrAuth): Promise<{ status: number; body: unknown }> {
  const result = await crFetch(url, a.token);
  if (result.status === 401) throw new UnauthorizedError();
  return result;
}

async function accountId(a: CrAuth): Promise<string> {
  if (a.accountId) return a.accountId;
  const { status, body } = await getJson('https://www.crunchyroll.com/accounts/v1/me', a);
  const id = (body as { account_id?: string } | null)?.account_id;
  if (status !== 200 || !id) throw new CrunchyrollError(`Crunchyroll no devolvió tu cuenta (HTTP ${status}).`);
  a.accountId = id;
  await persist();
  return id;
}

const PAGE_SIZE = 100;
const MAX_PAGES = 50;

/** Todo tu historial de Crunchyroll, página por página. */
export function fetchCrunchyrollHistory(): Promise<CrunchyrollHistoryItem[]> {
  return withAuth(async (a) => {
    const id = await accountId(a);
    const urls = [
      (page: number) =>
        `https://www.crunchyroll.com/content/v2/${id}/watch-history?page_size=${PAGE_SIZE}&page=${page}&locale=en-US`,
      (page: number) =>
        `https://www.crunchyroll.com/content/v1/watch-history/${id}?page_size=${PAGE_SIZE}&page=${page}&locale=en-US`,
    ];
    let lastStatus = 0;
    for (const build of urls) {
      const all: CrunchyrollHistoryItem[] = [];
      let worked = false;
      for (let page = 1; page <= MAX_PAGES; page++) {
        const { status, body } = await getJson(build(page), a);
        lastStatus = status;
        if (status !== 200) break;
        worked = true;
        const items = extractHistoryItems(body);
        all.push(...items);
        if (items.length < PAGE_SIZE) break;
      }
      if (worked) return all;
    }
    throw new CrunchyrollError(`Crunchyroll no devolvió el historial (HTTP ${lastStatus}).`);
  });
}

/** Datos de un episodio por su id (el de la URL /watch/ID/...). */
export function fetchCrunchyrollEpisode(episodeId: string): Promise<CrunchyrollEpisodeInfo | null> {
  return withAuth(async (a) => {
    const { status, body } = await getJson(
      `https://www.crunchyroll.com/content/v2/cms/objects/${encodeURIComponent(episodeId)}?locale=en-US`,
      a,
    );
    if (status !== 200) return null;
    const panel = (body as { data?: CrPanel[] } | null)?.data?.[0];
    return crunchyrollEpisodeInfo(panel);
  });
}

const seasonStarts = new Map<string, number | null>();

/** Número del primer episodio de una temporada de Crunchyroll (se guarda mientras viva el service worker). */
export async function fetchCrunchyrollSeasonStart(seasonId: string): Promise<number | null> {
  if (seasonStarts.has(seasonId)) return seasonStarts.get(seasonId) ?? null;
  const start = await withAuth(async (a) => {
    const { status, body } = await getJson(
      `https://www.crunchyroll.com/content/v2/cms/seasons/${encodeURIComponent(seasonId)}/episodes?locale=en-US`,
      a,
    );
    return status === 200 ? crunchyrollSeasonStart(body) : null;
  });
  seasonStarts.set(seasonId, start);
  return start;
}

/**
 * GET a la API de Crunchyroll con tu sesión. Devuelve null si no hay token:
 * sin `allowOpenTab` nunca abre pestañas (solo usa un token reciente).
 */
export async function crGet(url: string, opts: { allowOpenTab: boolean }): Promise<{ status: number; body: unknown } | null> {
  await restore();
  try {
    if (!opts.allowOpenTab) {
      // Sin permiso: solo el token que ya hay. No pasa por ensureAuth, que es la que abre pestañas.
      const current = auth;
      if (!isFresh(current)) return null;
      return await getJson(url, current);
    }
    try {
      return await getJson(url, await ensureAuth());
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) throw err;
      return await getJson(url, await ensureAuth(true));
    }
  } catch (err) {
    if (err instanceof UnauthorizedError || err instanceof CrunchyrollError) return null;
    throw err;
  }
}
