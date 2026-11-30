export const ANILIST_GRAPHQL_URL = 'https://graphql.anilist.co';

export class AniListError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'AniListError';
    this.status = status;
  }
}

/*
 * Límite de AniList: 90 pedidos por minuto en teoría, pero hoy está "degradado"
 * a 30 por minuto (https://docs.anilist.co/guide/rate-limiting) y además hay un
 * límite de ráfagas. Si te pasás, te bloquea 1 minuto entero.
 *
 * Por eso: un pedido cada 2,1 s (~28 por minuto) y, si igual nos frenan,
 * esperamos y reintentamos en vez de fallar. Ojo: a veces la respuesta 429 llega
 * sin cabeceras CORS y el navegador la muestra como un error de red, así que
 * los errores de red también se tratan como "esperá un minuto".
 */
export const MIN_INTERVAL_MS = 2100;
const MAX_RETRIES = 4;
const DEFAULT_PAUSE_MS = 61_000;

let queue: Promise<unknown> = Promise.resolve();
let lastRequestAt = 0;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export interface RateLimitPause {
  /** Momento (ms) hasta el que estamos esperando. */
  until: number;
  reason: 'rate-limit' | 'network';
}

type PauseListener = (pause: RateLimitPause | null) => void;
const pauseListeners = new Set<PauseListener>();

/** Para mostrar en pantalla "AniList pidió una pausa, sigo en 40 s". Devuelve la función para desuscribirse. */
export function onRateLimitPause(listener: PauseListener): () => void {
  pauseListeners.add(listener);
  return () => pauseListeners.delete(listener);
}

async function pause(ms: number, reason: RateLimitPause['reason']) {
  const info = { until: Date.now() + ms, reason };
  for (const l of pauseListeners) l(info);
  await sleep(ms);
  for (const l of pauseListeners) l(null);
}

/** Solo para tests: vuelve la cola y el reloj interno a cero. */
export function resetAniListClientForTests(): void {
  queue = Promise.resolve();
  lastRequestAt = 0;
  pauseListeners.clear();
}

interface GraphQLResponse<T> {
  data?: T | null;
  errors?: { message: string; status?: number }[];
}

export function anilistRequest<T>(
  query: string,
  variables: Record<string, unknown> = {},
  token?: string | null,
): Promise<T> {
  const run = async (): Promise<T> => {
    for (let attempt = 0; ; attempt++) {
      const wait = lastRequestAt + MIN_INTERVAL_MS - Date.now();
      if (wait > 0) await sleep(wait);
      lastRequestAt = Date.now();

      let res: Response;
      try {
        res = await fetch(ANILIST_GRAPHQL_URL, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ query, variables }),
        });
      } catch {
        if (attempt < MAX_RETRIES) {
          await pause(DEFAULT_PAUSE_MS, 'network');
          lastRequestAt = Date.now();
          continue;
        }
        throw new AniListError('No se pudo conectar con AniList (¿sin internet o demasiadas consultas?).', 0);
      }

      if (res.status === 429) {
        if (attempt < MAX_RETRIES) {
          const retryAfter = Number(res.headers.get('Retry-After'));
          await pause(retryAfter > 0 ? retryAfter * 1000 + 1000 : DEFAULT_PAUSE_MS, 'rate-limit');
          lastRequestAt = Date.now();
          continue;
        }
        throw new AniListError('AniList está limitando las consultas. Probá de nuevo en unos minutos.', 429);
      }

      const body = (await res.json().catch(() => null)) as GraphQLResponse<T> | null;
      if (!res.ok || body?.errors?.length) {
        const message = body?.errors?.map((e) => e.message).join('; ') || `HTTP ${res.status}`;
        throw new AniListError(message, body?.errors?.[0]?.status ?? res.status);
      }
      if (!body?.data) throw new AniListError('AniList devolvió una respuesta vacía', res.status);
      return body.data;
    }
  };

  const result = queue.then(run, run);
  queue = result.catch(() => undefined);
  return result;
}
