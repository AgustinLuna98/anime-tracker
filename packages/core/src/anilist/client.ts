export const ANILIST_GRAPHQL_URL = 'https://graphql.anilist.co';

export class AniListError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'AniListError';
    this.status = status;
  }
}

// AniList permite ~90 pedidos por minuto (a veces menos). Serializamos todos
// los pedidos y dejamos un margen entre cada uno para no pasarnos.
const MIN_INTERVAL_MS = 700;
const MAX_RETRIES = 3;

let queue: Promise<unknown> = Promise.resolve();
let lastRequestAt = 0;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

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

      const res = await fetch(ANILIST_GRAPHQL_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ query, variables }),
      });

      if (res.status === 429 && attempt < MAX_RETRIES) {
        const retryAfter = Number(res.headers.get('Retry-After')) || 60;
        await sleep(retryAfter * 1000);
        continue;
      }

      const body = (await res.json().catch(() => null)) as GraphQLResponse<T> | null;
      if (!res.ok || body?.errors?.length) {
        const message = body?.errors?.map((e) => e.message).join('; ') || `HTTP ${res.status}`;
        throw new AniListError(message, res.status);
      }
      if (!body?.data) throw new AniListError('AniList devolvió una respuesta vacía', res.status);
      return body.data;
    }
  };

  const result = queue.then(run, run);
  queue = result.catch(() => undefined);
  return result;
}
