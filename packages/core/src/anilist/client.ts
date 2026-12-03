export const ANILIST_GRAPHQL_URL = 'https://graphql.anilist.co';

/**
 * Tipo de falla, para decidir qué hacer:
 * - aborted: lo cancelamos nosotros (p. ej. cerraste sesión). No es un error para mostrar.
 * - timeout / network / server: puede que AniList haya recibido el pedido (resultado incierto).
 * - rate-limit / auth: AniList no lo aplicó; frena todo lo que use esa sesión.
 * - graphql: AniList rechazó este pedido en particular (p. ej. un dato inválido).
 */
export type AniListErrorCode = 'aborted' | 'timeout' | 'network' | 'rate-limit' | 'auth' | 'server' | 'graphql';

export interface AniListErrorDetail {
  message: string;
  status?: number;
  /** Para mutaciones con alias: ['e3'] indica cuál falló. */
  path?: (string | number)[];
}

function codeForStatus(status: number): AniListErrorCode {
  if (status === 0) return 'network';
  if (status === 401 || status === 403) return 'auth';
  if (status === 429) return 'rate-limit';
  if (status >= 500) return 'server';
  return 'graphql';
}

export class AniListError extends Error {
  readonly status: number;
  readonly code: AniListErrorCode;
  /** Errores de GraphQL tal como vinieron (con `path` si AniList lo informa). */
  readonly errors: AniListErrorDetail[];
  /** Datos parciales que AniList devolvió junto con los errores. */
  readonly data: unknown;
  constructor(
    message: string,
    status: number,
    code: AniListErrorCode = codeForStatus(status),
    extra: { errors?: AniListErrorDetail[]; data?: unknown } = {},
  ) {
    super(message);
    this.name = 'AniListError';
    this.status = status;
    this.code = code;
    this.errors = extra.errors ?? [];
    this.data = extra.data ?? null;
  }
}

/** La cancelamos nosotros (cierre de sesión, cancelar importación): no hace falta avisar. */
export function isAniListAbort(err: unknown): boolean {
  return err instanceof AniListError && err.code === 'aborted';
}

/** Afecta a toda la sesión o a toda la cuota, no a un pedido en particular. */
export function isSharedAniListFailure(err: unknown): boolean {
  return err instanceof AniListError && err.code !== 'graphql';
}

/*
 * Límite de AniList: 90 pedidos por minuto en teoría, pero hoy está "degradado"
 * a 30 por minuto (https://docs.anilist.co/guide/rate-limiting) y además hay un
 * límite de ráfagas. Si te pasás, te bloquea 1 minuto entero.
 *
 * Por eso:
 *  - un pedido cada 2,1 s (~28 por minuto), contando TODAS las pestañas que
 *    compartan el estado (ver `createStorageRateState`);
 *  - respetamos `Retry-After` y `X-RateLimit-Remaining/Reset`, que AniList
 *    calcula por cuenta y por IP: así también nos coordinamos con la extensión;
 *  - cada intento tiene un plazo y se puede cancelar;
 *  - este cliente es la ÚNICA capa que reintenta (quien lo use no debería
 *    reintentar por su cuenta).
 * A veces la respuesta 429 llega sin cabeceras CORS y el navegador la muestra
 * como un error de red, así que un error de red también se trata como "esperá".
 */
export const MIN_INTERVAL_MS = 2100;
export const REQUEST_TIMEOUT_MS = 20_000;
const MAX_RATE_LIMIT_RETRIES = 4;
const MAX_NETWORK_RETRIES = 2;
const DEFAULT_PAUSE_MS = 61_000;
const MAX_PAUSE_MS = 5 * 60_000;
/** Con tan pocos pedidos restantes, esperamos al reinicio de la cuota. */
const LOW_REMAINING = 1;

export interface RateLimitPause {
  /** Momento (ms) hasta el que estamos esperando. */
  until: number;
  reason: 'rate-limit' | 'network';
}

// ---------------------------------------------------------------- estado compartido

/** Turno y pausa de AniList, compartidos entre todos los contextos que usen el mismo estado. */
export interface RateState {
  /** Momento a partir del cual se puede mandar el próximo pedido. */
  nextSlot: number;
  /** Pausa pedida por AniList (o por un error de red), hasta este momento. */
  pauseUntil: number;
  pauseReason: RateLimitPause['reason'] | null;
}

export interface SharedRateState {
  /** Lee y modifica el estado de forma exclusiva (entre pestañas, si se puede). */
  update<T>(fn: (state: RateState) => T): Promise<T>;
  read(): RateState;
  /** Avisa cuando otro contexto cambia el estado. */
  subscribe?(listener: (state: RateState) => void): () => void;
}

const emptyState = (): RateState => ({ nextSlot: 0, pauseUntil: 0, pauseReason: null });

/** Estado solo de este contexto (la extensión, los tests). */
export function createMemoryRateState(): SharedRateState {
  const state = emptyState();
  let chain: Promise<unknown> = Promise.resolve();
  return {
    read: () => ({ ...state }),
    update<T>(fn: (s: RateState) => T): Promise<T> {
      const run = chain.then(() => fn(state));
      chain = run.catch(() => undefined);
      return run;
    },
  };
}

interface LocksLike {
  request<T>(name: string, callback: () => Promise<T> | T): Promise<T>;
}
interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}
type StorageEventLike = { key: string | null; newValue: string | null };
interface EventsLike {
  addEventListener(type: 'storage', listener: (e: StorageEventLike) => void): void;
  removeEventListener(type: 'storage', listener: (e: StorageEventLike) => void): void;
}

function parseState(raw: string | null): RateState {
  try {
    const s = JSON.parse(raw ?? 'null') as Partial<RateState> | null;
    const num = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) ? n : 0);
    return {
      nextSlot: num(s?.nextSlot),
      pauseUntil: num(s?.pauseUntil),
      pauseReason: s?.pauseReason === 'rate-limit' || s?.pauseReason === 'network' ? s.pauseReason : null,
    };
  } catch {
    return emptyState();
  }
}

/**
 * Estado compartido por todas las pestañas del mismo origen (localStorage).
 * Con `locks` (navigator.locks) la reserva del turno es exclusiva entre pestañas;
 * con `events` (window) cada pestaña se entera de las pausas que piden las demás.
 */
export function createStorageRateState(
  store: StorageLike,
  opts: { key?: string; locks?: LocksLike | null; events?: EventsLike | null } = {},
): SharedRateState {
  const key = opts.key ?? 'anime-tracker.anilist-rate';
  const local = createMemoryRateState();
  const read = () => {
    try {
      return parseState(store.getItem(key));
    } catch {
      return emptyState();
    }
  };
  const write = (s: RateState) => {
    try {
      store.setItem(key, JSON.stringify(s));
    } catch {
      /* sin almacenamiento: queda solo para esta pestaña */
    }
  };
  const apply = <T>(fn: (s: RateState) => T): T => {
    const s = read();
    const result = fn(s);
    write(s);
    return result;
  };
  const events = opts.events ?? null;
  return {
    read,
    update<T>(fn: (s: RateState) => T): Promise<T> {
      // Dentro de la pestaña, en orden; entre pestañas, con el candado del navegador si existe.
      const locks = opts.locks;
      return local.update(() => (locks ? locks.request(key, () => apply(fn)) : apply(fn))) as Promise<T>;
    },
    subscribe: events
      ? (listener) => {
          const onStorage = (e: StorageEventLike) => {
            if (e.key === key) listener(parseState(e.newValue));
          };
          events.addEventListener('storage', onStorage);
          return () => events.removeEventListener('storage', onStorage);
        }
      : undefined,
  };
}

// ---------------------------------------------------------------- cliente

export interface AniListClientOptions {
  shared?: SharedRateState;
  minIntervalMs?: number;
  timeoutMs?: number;
  /**
   * Se llama cuando una consulta hecha CON token recibe 401 (por HTTP o informado
   * por GraphQL): el token ya no sirve. Quien lo use coteja el token y cierra esa sesión.
   */
  onUnauthorized?: (token: string) => void;
}

export interface RequestOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

interface GraphQLResponse<T> {
  data?: T | null;
  errors?: AniListErrorDetail[];
}

type PauseListener = (pause: RateLimitPause | null) => void;
const pauseListeners = new Set<PauseListener>();

/** Para mostrar en pantalla "AniList pidió una pausa, sigo en 40 s". Devuelve la función para desuscribirse. */
export function onRateLimitPause(listener: PauseListener): () => void {
  pauseListeners.add(listener);
  return () => pauseListeners.delete(listener);
}

function notifyPause(pause: RateLimitPause | null) {
  for (const l of pauseListeners) l(pause);
}

type UnauthorizedListener = (token: string) => void;
const unauthorizedListeners = new Set<UnauthorizedListener>();

/**
 * Avisa cuando una consulta con token recibe 401 (HTTP o GraphQL), sea cual sea la
 * función de core que la hizo. Devuelve la función para desuscribirse.
 */
export function onAniListUnauthorized(listener: UnauthorizedListener): () => void {
  unauthorizedListeners.add(listener);
  return () => unauthorizedListeners.delete(listener);
}

const aborted = (message = 'Se canceló la consulta a AniList.') => new AniListError(message, 0, 'aborted');

/** Espera cancelable. */
function sleep(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.reject(aborted());
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(aborted());
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

function retryAfterMs(res: Response, now: number): number | null {
  const retryAfter = Number(res.headers.get('Retry-After'));
  if (Number.isFinite(retryAfter) && retryAfter > 0) return retryAfter * 1000 + 1000;
  const reset = Number(res.headers.get('X-RateLimit-Reset'));
  if (Number.isFinite(reset) && reset > 0) {
    const ms = reset * 1000 - now + 1000;
    if (ms > 0) return ms;
  }
  return null;
}

export interface AniListClient {
  request<T>(query: string, variables?: Record<string, unknown>, token?: string | null, opts?: RequestOptions): Promise<T>;
  /** Cancela todo lo pendiente y en curso de ese token (o todo si no se indica). */
  abort(token?: string | null): void;
  /** Deja de escuchar el estado compartido. */
  dispose(): void;
}

export function createAniListClient(options: AniListClientOptions = {}): AniListClient {
  const shared = options.shared ?? createMemoryRateState();
  const minInterval = options.minIntervalMs ?? MIN_INTERVAL_MS;
  const defaultTimeout = options.timeoutMs ?? REQUEST_TIMEOUT_MS;
  const notifyUnauthorized = (token: string) => {
    for (const l of [options.onUnauthorized, ...unauthorizedListeners]) {
      try {
        l?.(token);
      } catch {
        /* un listener que falla no debe cambiar el error de la consulta */
      }
    }
  };
  const active = new Set<{ token: string | null; ctl: AbortController }>();
  let queue: Promise<unknown> = Promise.resolve();

  // Otra pestaña pidió una pausa: también lo mostramos acá.
  let externalTimer: ReturnType<typeof setTimeout> | null = null;
  const unsubscribe = shared.subscribe?.((s) => {
    if (s.pauseUntil <= Date.now() || !s.pauseReason) return;
    notifyPause({ until: s.pauseUntil, reason: s.pauseReason });
    if (externalTimer) clearTimeout(externalTimer);
    externalTimer = setTimeout(() => notifyPause(null), s.pauseUntil - Date.now());
  });

  const setPause = (ms: number, reason: RateLimitPause['reason']) =>
    shared.update((s) => {
      const until = Date.now() + Math.min(ms, MAX_PAUSE_MS);
      if (until > s.pauseUntil) {
        s.pauseUntil = until;
        s.pauseReason = reason;
      }
      return s.pauseUntil;
    });

  /** Reserva el próximo turno (respetando la pausa) y espera hasta él. */
  async function waitTurn(signal: AbortSignal): Promise<void> {
    const { at, pause } = await shared.update((s) => {
      const now = Date.now();
      const paused = s.pauseUntil > now ? s.pauseUntil : 0;
      const slot = Math.max(now, s.nextSlot, paused);
      s.nextSlot = slot + minInterval;
      const reason = s.pauseReason;
      return { at: slot, pause: paused && reason ? { until: paused, reason } : null };
    });
    if (pause) notifyPause(pause);
    try {
      await sleep(at - Date.now(), signal);
    } finally {
      if (pause) notifyPause(null);
    }
  }

  function request<T>(
    query: string,
    variables: Record<string, unknown> = {},
    token?: string | null,
    opts: RequestOptions = {},
  ): Promise<T> {
    const entry = { token: token ?? null, ctl: new AbortController() };
    active.add(entry);
    const { signal } = entry.ctl;
    const onCallerAbort = () => entry.ctl.abort();
    if (opts.signal?.aborted) entry.ctl.abort();
    else opts.signal?.addEventListener('abort', onCallerAbort, { once: true });
    const timeoutMs = opts.timeoutMs ?? defaultTimeout;
    // Una escritura cuya respuesta se pierde pudo haberse aplicado: no se reenvía a ciegas.
    const isMutation = /^\s*mutation\b/.test(query);

    const run = async (): Promise<T> => {
      let rateRetries = 0;
      let networkRetries = 0;
      for (;;) {
        if (signal.aborted) throw aborted();
        await waitTurn(signal);
        // Otra pestaña pudo recibir un 429 mientras esperábamos el turno: se revisa justo antes de enviar.
        if (shared.read().pauseUntil > Date.now()) continue;

        const attempt = new AbortController();
        const forward = () => attempt.abort();
        signal.addEventListener('abort', forward, { once: true });
        let timedOut = false;
        const timer = setTimeout(() => {
          timedOut = true;
          attempt.abort();
        }, timeoutMs);
        try {
          let res: Response;
          let body: GraphQLResponse<T> | null;
          try {
            res = await fetch(ANILIST_GRAPHQL_URL, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json',
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
              },
              body: JSON.stringify({ query, variables }),
              signal: attempt.signal,
            });
            body = res.status === 429 ? null : ((await res.json().catch(() => null)) as GraphQLResponse<T> | null);
          } catch {
            if (signal.aborted) throw aborted();
            if (timedOut) {
              // No reintentamos: si era una mutación, AniList pudo haberla aplicado.
              throw new AniListError('AniList tardó demasiado en responder.', 0, 'timeout');
            }
            if (isMutation) {
              throw new AniListError(
                'Se perdió la conexión con AniList mientras se guardaba: no sé si se aplicó.',
                0,
                'network',
              );
            }
            if (networkRetries++ < MAX_NETWORK_RETRIES) {
              await setPause(DEFAULT_PAUSE_MS, 'network');
              continue;
            }
            throw new AniListError('No se pudo conectar con AniList (¿sin internet o demasiadas consultas?).', 0, 'network');
          }

          if (res.status === 429) {
            const wait = retryAfterMs(res, Date.now()) ?? DEFAULT_PAUSE_MS;
            await setPause(wait, 'rate-limit');
            if (rateRetries++ < MAX_RATE_LIMIT_RETRIES) continue;
            throw new AniListError('AniList está limitando las consultas. Probá de nuevo en unos minutos.', 429, 'rate-limit');
          }

          // Quedan pocos pedidos en la cuota (de cualquier pestaña o de la extensión): esperamos al reinicio.
          const remaining = Number(res.headers.get('X-RateLimit-Remaining') ?? NaN);
          if (Number.isFinite(remaining) && remaining <= LOW_REMAINING) {
            const wait = retryAfterMs(res, Date.now());
            if (wait !== null) await setPause(wait, 'rate-limit');
          }

          if (!res.ok || body?.errors?.length) {
            const errors = body?.errors ?? [];
            const message = errors.map((e) => e.message).join('; ') || `HTTP ${res.status}`;
            const status = errors[0]?.status ?? res.status;
            if (token && (res.status === 401 || errors.some((e) => e.status === 401))) notifyUnauthorized(token);
            throw new AniListError(message, status, codeForStatus(status === 200 ? res.status : status), {
              errors,
              data: body?.data ?? null,
            });
          }
          if (!body?.data) throw new AniListError('AniList devolvió una respuesta vacía', res.status, 'server');
          return body.data;
        } finally {
          clearTimeout(timer);
          signal.removeEventListener('abort', forward);
        }
      }
    };

    const queued = queue.then(run, run);
    queue = queued.catch(() => undefined);
    // Al cancelar se rechaza enseguida, aunque el pedido siga esperando su lugar en la cola.
    const cancelled = new Promise<never>((_, reject) => {
      if (signal.aborted) reject(aborted());
      else signal.addEventListener('abort', () => reject(aborted()), { once: true });
    });
    cancelled.catch(() => undefined);
    return Promise.race([queued, cancelled]).finally(() => {
      active.delete(entry);
      opts.signal?.removeEventListener('abort', onCallerAbort);
    });
  }

  return {
    request,
    abort(token) {
      for (const entry of [...active]) {
        if (token === undefined || token === null || entry.token === token) entry.ctl.abort();
      }
    },
    dispose() {
      unsubscribe?.();
      if (externalTimer) clearTimeout(externalTimer);
    },
  };
}

let client = createAniListClient();

/** Configura el cliente que usan todas las funciones de core (p. ej. estado compartido entre pestañas). */
export function configureAniListClient(options: AniListClientOptions): void {
  client.abort();
  client.dispose();
  client = createAniListClient(options);
}

/** Cancela las consultas pendientes y en curso de esa sesión (o todas). Llamarlo al cerrar sesión. */
export function abortAniListRequests(token?: string | null): void {
  client.abort(token);
}

/** Solo para tests: cliente nuevo, sin cola ni pausas. */
export function resetAniListClientForTests(): void {
  client.abort();
  client.dispose();
  client = createAniListClient();
  pauseListeners.clear();
  unauthorizedListeners.clear();
}

export function anilistRequest<T>(
  query: string,
  variables: Record<string, unknown> = {},
  token?: string | null,
  opts: RequestOptions = {},
): Promise<T> {
  return client.request<T>(query, variables, token, opts);
}
