import {
  crunchyrollEpisodeInfo,
  crunchyrollSeasonStart,
  parseHistoryPage,
  type CrPanel,
  type CrunchyrollEpisodeInfo,
  type CrunchyrollHistoryItem,
} from '@anime-tracker/core';

/*
 * Crunchyroll no tiene API pública. En vez de imitar su login, escuchamos los
 * pedidos que hace su propia web (con tu sesión) y reusamos el token que manda.
 * Por eso hace falta tener crunchyroll.com abierto y con sesión iniciada.
 *
 * Revisión M4: solo se escuchan las rutas de la API que usamos, solo pedidos
 * hechos por una pestaña de crunchyroll.com (no los nuestros ni los de otras
 * extensiones), y el token se descarta al vencer, al desconectar o si
 * Crunchyroll lo rechaza. Si el navegador no deja ver la cabecera, la función
 * queda "no disponible" (sin pedir más permisos).
 */

const CR_ORIGIN = 'https://www.crunchyroll.com';
const CR_HOSTS = [
  'https://www.crunchyroll.com/content/*',
  'https://www.crunchyroll.com/accounts/*',
  'https://beta-api.crunchyroll.com/content/*',
  'https://beta-api.crunchyroll.com/accounts/*',
];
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
  if (!auth) {
    try {
      const data = (await browser.storage.session.get('crAuth')) as { crAuth?: CrAuth | null };
      auth = data.crAuth ?? null;
    } catch {
      /* sin storage.session */
    }
  }
}

/** Borra el token de Crunchyroll (al vencer, al desconectar o si lo rechaza). */
export async function clearCrunchyrollAuth(): Promise<void> {
  auth = null;
  clearTimeout(expiryTimer);
  try {
    await browser.storage.session.remove('crAuth');
  } catch {
    /* sin storage.session */
  }
}

export interface CapturedRequest {
  url: string;
  tabId?: number;
  initiator?: string;
  originUrl?: string;
  requestHeaders?: { name: string; value?: string }[];
}

/** Lee el token de un pedido de la web de Crunchyroll. Devuelve true si lo tomó. */
export function captureFromRequest(details: CapturedRequest): boolean {
  // Solo pedidos de una pestaña (los nuestros, desde el fondo, tienen tabId -1) hechos por crunchyroll.com.
  if (details.tabId === undefined || details.tabId < 0) return false;
  // Segunda revisión M4: sin un iniciador identificable (o de otro origen) no se toma nada.
  const from = details.initiator ?? (details.originUrl ? new URL(details.originUrl).origin : undefined);
  if (from !== CR_ORIGIN) return false;
  const header = details.requestHeaders?.find((h) => h.name.toLowerCase() === 'authorization')?.value;
  if (!header?.startsWith('Bearer ') || header.length > 8192) return false;
  const token = header.slice(7);
  const fromPath = UUID_IN_PATH.exec(new URL(details.url).pathname)?.[1] ?? null;
  // Si cambió el token puede ser otra cuenta: no arrastramos el id anterior.
  const accountId = fromPath ?? (auth?.token === token ? auth.accountId : null);
  auth = { token, capturedAt: Date.now(), accountId };
  void persist();
  scheduleExpiry(auth);
  for (const resolve of waiters) resolve();
  waiters.clear();
  return true;
}

let expiryTimer: ReturnType<typeof setTimeout> | undefined;

/** Borra el token apenas vence (no solo cuando alguien lo consulta). */
function scheduleExpiry(captured: CrAuth): void {
  clearTimeout(expiryTimer);
  const wait = Math.max(0, captured.capturedAt + TOKEN_MAX_AGE_MS - Date.now());
  expiryTimer = setTimeout(() => {
    if (auth === captured || auth?.token === captured.token) void clearCrunchyrollAuth();
  }, wait);
}

/** Al arrancar (o despertar) el proceso de fondo: un token guardado vencido se borra; uno vigente se programa. */
export async function cleanupExpiredCrunchyrollAuth(): Promise<void> {
  await restore();
  if (!auth) return;
  if (isFresh(auth)) scheduleExpiry(auth);
  else await clearCrunchyrollAuth();
}

/** Hay que llamarlo al arrancar el service worker (en el primer tick). */
export function startCrunchyrollTokenCapture(): void {
  void cleanupExpiredCrunchyrollAuth();
  const listener = (details: CapturedRequest) => {
    captureFromRequest(details);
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

export class CrunchyrollError extends Error {
  /** unavailable: no hay sesión de Crunchyroll o el navegador no deja leerla. */
  readonly code: 'unavailable' | 'unknown-format' | 'error';
  constructor(message: string, code: CrunchyrollError['code'] = 'error') {
    super(message);
    this.code = code;
  }
}

function isFresh(a: CrAuth | null): a is CrAuth {
  return a !== null && Date.now() - a.capturedAt < TOKEN_MAX_AGE_MS;
}

/** Hay un token de Crunchyroll reciente (p. ej. porque crunchyroll.com está abierto en otra pestaña). */
export async function hasFreshCrToken(): Promise<boolean> {
  await restore();
  if (isFresh(auth)) return true;
  if (auth) await clearCrunchyrollAuth(); // vencido: no se guarda más de lo necesario
  return false;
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
        'unavailable',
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
    if (!(err instanceof UnauthorizedError)) throw err;
  }
  try {
    return await fn(await ensureAuth(true));
  } catch (err) {
    // Rechazo definitivo: el token no sirve, se borra.
    if (err instanceof UnauthorizedError) {
      await clearCrunchyrollAuth();
      throw new CrunchyrollError('Crunchyroll rechazó la sesión. Volvé a iniciar sesión en crunchyroll.com.', 'unavailable');
    }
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
export const MAX_HISTORY_PAGES = 50;

export interface HistoryRead {
  items: CrunchyrollHistoryItem[];
  /** complete: se leyó todo; partial: se cortó (seguir desde `nextPage`); empty: no hay historial. */
  status: 'complete' | 'partial' | 'empty';
  pagesRead: number;
  nextPage: number | null;
}

/**
 * Tu historial de Crunchyroll, página por página, desde `startPage` (revisión M7):
 * - un error HTTP después de la primera página devuelve lo leído como "partial";
 * - llegar al tope de páginas con páginas llenas también es "partial";
 * - una respuesta con formato desconocido nunca cuenta como historial vacío.
 */
export function fetchCrunchyrollHistory(startPage = 1): Promise<HistoryRead> {
  return withAuth(async (a) => {
    const id = await accountId(a);
    const urls = [
      (page: number) =>
        `https://www.crunchyroll.com/content/v2/${id}/watch-history?page_size=${PAGE_SIZE}&page=${page}&locale=en-US`,
      (page: number) =>
        `https://www.crunchyroll.com/content/v1/watch-history/${id}?page_size=${PAGE_SIZE}&page=${page}&locale=en-US`,
    ];
    let lastStatus = 0;
    let unknownFormat = false;
    for (const build of urls) {
      const all: CrunchyrollHistoryItem[] = [];
      let pagesRead = 0;
      for (let page = startPage; page < startPage + MAX_HISTORY_PAGES; page++) {
        const { status, body } = await getJson(build(page), a);
        const items = status === 200 ? parseHistoryPage(body) : null;
        if (items === null) {
          if (pagesRead > 0) return { items: all, status: 'partial', pagesRead, nextPage: page };
          lastStatus = status;
          if (status === 200) unknownFormat = true;
          break; // probamos la otra versión de la API
        }
        pagesRead++;
        all.push(...items);
        if (items.length < PAGE_SIZE) {
          const done = all.length === 0 && startPage === 1 ? 'empty' : 'complete';
          return { items: all, status: done, pagesRead, nextPage: null };
        }
      }
      if (pagesRead === MAX_HISTORY_PAGES) {
        return { items: all, status: 'partial', pagesRead, nextPage: startPage + MAX_HISTORY_PAGES };
      }
    }
    if (unknownFormat) {
      throw new CrunchyrollError('Crunchyroll devolvió el historial en un formato que no conozco.', 'unknown-format');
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
      if (!isFresh(current)) {
        if (current) await clearCrunchyrollAuth(); // vencido: no se guarda más de lo necesario
        return null;
      }
      return await getJson(url, current);
    }
    try {
      return await getJson(url, await ensureAuth());
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) throw err;
      return await getJson(url, await ensureAuth(true));
    }
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      await clearCrunchyrollAuth(); // rechazo definitivo: el token no sirve
      return null;
    }
    if (err instanceof CrunchyrollError) return null;
    throw err;
  }
}
