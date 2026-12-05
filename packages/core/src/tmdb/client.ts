/*
 * Cliente de TMDB (spec 2026-12-03-mejoras-design §4.1). El token (API Read Access
 * Token v4) lo pega el usuario en Ajustes y llega por parámetro: nunca se lee del
 * entorno ni se guarda acá. Solo se manda a api.themoviedb.org, con
 * `Authorization: Bearer`, sin cookies ni referer.
 *
 * Límites: TMDB aguanta mucho más que AniList, igual los pedidos salen de a uno, con
 * un mínimo de 100 ms entre sí. Un 429 pausa todo lo que sigue durante `Retry-After`
 * (10 s si no viene, 60 s como mucho) y no se reintenta solo.
 */

export const TMDB_API_BASE = 'https://api.themoviedb.org/3';
export const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p/';

export type TmdbErrorCode =
  | 'no-token'
  | 'auth'
  | 'not-found'
  | 'rate-limit'
  | 'network'
  | 'timeout'
  | 'server'
  | 'bad-response'
  | 'aborted';

export class TmdbError extends Error {
  readonly code: TmdbErrorCode;
  readonly status: number;
  constructor(message: string, code: TmdbErrorCode, status = 0) {
    super(message);
    this.name = 'TmdbError';
    this.code = code;
    this.status = status;
  }
}

/** El token tiene forma de JWT (letras, números, `.`, `_`, `-`): nada que pueda romper la cabecera. */
export function isValidTmdbToken(token: unknown): token is string {
  return typeof token === 'string' && token.length >= 20 && token.length <= 2048 && /^[A-Za-z0-9._-]+$/.test(token);
}

export type TmdbParams = Record<string, string | number | boolean | null | undefined>;

export interface TmdbClientOptions {
  fetch?: typeof fetch;
  /** Espera mínima entre pedidos (ms). */
  minIntervalMs?: number;
  timeoutMs?: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

export interface TmdbClient {
  get<T>(path: string, params: TmdbParams, token: string, opts?: { signal?: AbortSignal }): Promise<T>;
  /** Hasta cuándo (ms) está en pausa por un 429; 0 si no lo está. */
  pausedUntil(): number;
}

const PATH = /^\/[a-z0-9_/]+$/;
const DEFAULT_RETRY_AFTER_MS = 10_000;
const MAX_RETRY_AFTER_MS = 60_000;

export function createTmdbClient(options: TmdbClientOptions = {}): TmdbClient {
  const doFetch = options.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  const minInterval = options.minIntervalMs ?? 100;
  const timeoutMs = options.timeoutMs ?? 10_000;
  const now = options.now ?? (() => Date.now());
  const customSleep = options.sleep;
  let queue: Promise<unknown> = Promise.resolve();
  let lastAt = 0;
  let pausedUntil = 0;

  async function waitBeforeRequest(ms: number, signal?: AbortSignal): Promise<void> {
    if (ms <= 0) return;
    if (signal?.aborted) throw new TmdbError('Se canceló la consulta a TMDB.', 'aborted');
    if (customSleep) {
      if (!signal) {
        await customSleep(ms);
        return;
      }
      await new Promise<void>((resolve, reject) => {
        const onAbort = () => reject(new TmdbError('Se canceló la consulta a TMDB.', 'aborted'));
        signal.addEventListener('abort', onAbort, { once: true });
        customSleep(ms).then(
          () => {
            signal.removeEventListener('abort', onAbort);
            resolve();
          },
          (err) => {
            signal.removeEventListener('abort', onAbort);
            reject(err);
          },
        );
      });
      return;
    }
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        signal?.removeEventListener('abort', onAbort);
        resolve();
      }, ms);
      const onAbort = () => {
        clearTimeout(timer);
        reject(new TmdbError('Se canceló la consulta a TMDB.', 'aborted'));
      };
      signal?.addEventListener('abort', onAbort, { once: true });
    });
  }

  async function run<T>(path: string, params: TmdbParams, token: string, signal?: AbortSignal): Promise<T> {
    if (signal?.aborted) throw new TmdbError('Se canceló la consulta a TMDB.', 'aborted');
    const wait = Math.max(lastAt + minInterval, pausedUntil) - now();
    if (wait > 0) await waitBeforeRequest(wait, signal);
    if (signal?.aborted) throw new TmdbError('Se canceló la consulta a TMDB.', 'aborted');
    lastAt = now();

    const url = new URL(TMDB_API_BASE + path);
    for (const [k, v] of Object.entries(params)) if (v !== null && v !== undefined && v !== '') url.searchParams.set(k, String(v));

    const controller = new AbortController();
    const onAbort = () => controller.abort();
    signal?.addEventListener('abort', onAbort);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    let res: Response;
    try {
      res = await doFetch(url.toString(), {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: controller.signal,
      });
    } catch {
      if (signal?.aborted) throw new TmdbError('Se canceló la consulta a TMDB.', 'aborted');
      if (timedOut) throw new TmdbError('TMDB tardó demasiado en responder.', 'timeout');
      throw new TmdbError('No se pudo conectar con TMDB.', 'network');
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }

    if (res.status === 401) throw new TmdbError('El token de TMDB no es válido.', 'auth', 401);
    if (res.status === 404) throw new TmdbError('TMDB no tiene ese dato.', 'not-found', 404);
    if (res.status === 429) {
      const header = Number(res.headers.get('Retry-After'));
      const ms = Number.isFinite(header) && header > 0 ? Math.min(header * 1000, MAX_RETRY_AFTER_MS) : DEFAULT_RETRY_AFTER_MS;
      pausedUntil = now() + ms;
      throw new TmdbError('TMDB está limitando las consultas.', 'rate-limit', 429);
    }
    if (res.status >= 500) throw new TmdbError(`TMDB respondió con un error (${res.status}).`, 'server', res.status);
    if (!res.ok) throw new TmdbError(`TMDB rechazó la consulta (${res.status}).`, 'bad-response', res.status);
    try {
      return (await res.json()) as T;
    } catch {
      throw new TmdbError('TMDB devolvió una respuesta que no se entiende.', 'bad-response', res.status);
    }
  }

  return {
    get<T>(path: string, params: TmdbParams, token: string, opts: { signal?: AbortSignal } = {}): Promise<T> {
      if (!PATH.test(path)) return Promise.reject(new TmdbError('Ruta de TMDB inválida.', 'bad-response'));
      if (!isValidTmdbToken(token)) return Promise.reject(new TmdbError('Falta el token de TMDB.', 'no-token'));
      const result = queue.then(() => run<T>(path, params, token, opts.signal));
      queue = result.catch(() => undefined);
      return result;
    },
    pausedUntil: () => pausedUntil,
  };
}

// Perezoso: sin efectos al importar, así la extensión no arrastra el cliente de TMDB.
let defaultClient: ReturnType<typeof createTmdbClient> | null = null;
const client = () => (defaultClient ??= createTmdbClient());

/** Para la app (p. ej. otro fetch) y para tests. */
export function configureTmdbClient(options: TmdbClientOptions): void {
  defaultClient = createTmdbClient(options);
}

export function resetTmdbClientForTests(): void {
  defaultClient = null;
}

export function tmdbRequest<T>(path: string, params: TmdbParams, token: string, opts: { signal?: AbortSignal } = {}): Promise<T> {
  return client().get<T>(path, params, token, opts);
}

export function tmdbPausedUntil(): number {
  return client().pausedUntil();
}
