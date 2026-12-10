import { anilistRequest, type RequestOptions } from '../anilist/client.ts';
import { fetchListProgress } from '../anilist/api.ts';
import { isComplexityError } from '../anilist/recommend-api.ts';
import {
  RADAR_PARTIAL_MAX_AGE_MS,
  findSequelAlerts,
  mergeRadarItems,
  type RadarItem,
  type RadarPartial,
  type RadarSourceMedia,
} from './radar.ts';

/*
 * Consultas del radar (anexo §1.2). A: toda la lista (qué ya tenés). B: lo terminado con sus
 * relaciones, de a `perChunk`. Todo por la cola de AniList; como mucho 6 pedidos por escaneo.
 */

/** Consulta B: terminados y en rewatch, con las relaciones directas. */
export const RADAR_COMPLETED_QUERY = /* GraphQL */ `
  query RadarCompleted($userId: Int, $chunk: Int, $perChunk: Int) {
    MediaListCollection(userId: $userId, type: ANIME, status_in: [COMPLETED, REPEATING], chunk: $chunk, perChunk: $perChunk) {
      hasNextChunk
      lists {
        entries {
          mediaId
          media {
            id
            title { english romaji }
            relations {
              edges {
                relationType
                node {
                  id
                  type
                  format
                  status
                  isAdult
                  startDate { year month day }
                  nextAiringEpisode { episode airingAt }
                  title { english romaji }
                  coverImage { large color }
                }
              }
            }
          }
        }
      }
    }
  }
`;

export const RADAR_MAX_REQUESTS = 6;
export const RADAR_PER_CHUNK = 100;
/** Si AniList dice que es muy complejo, se baja a estos tamaños (cada uno divide al anterior). */
const PER_CHUNK_STEPS = [100, 50, 25];

export interface RadarChunk {
  sources: RadarSourceMedia[];
  hasNextChunk: boolean;
}

interface RawCompleted {
  MediaListCollection: {
    hasNextChunk: boolean | null;
    lists: ({ entries: { mediaId: number; media: RadarSourceMedia | null }[] | null } | null)[] | null;
  } | null;
}

/** Una tanda de la consulta B (chunk empieza en 1). Las listas personalizadas repiten entradas: se sacan. */
export async function fetchRadarChunk(
  token: string,
  userId: number,
  chunk: number,
  perChunk: number,
  opts: RequestOptions = {},
): Promise<RadarChunk> {
  const data = await anilistRequest<RawCompleted>(RADAR_COMPLETED_QUERY, { userId, chunk, perChunk }, token, opts);
  const collection = data.MediaListCollection;
  const byId = new Map<number, RadarSourceMedia>();
  for (const list of collection?.lists ?? []) {
    for (const entry of list?.entries ?? []) {
      if (entry.media && !byId.has(entry.media.id)) byId.set(entry.media.id, entry.media);
    }
  }
  return { sources: [...byId.values()], hasNextChunk: collection?.hasNextChunk === true };
}

const validPerChunk = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 1 && n <= 500;
const validOffset = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;

export interface RadarScanOptions extends RequestOptions {
  /** Ids de toda tu lista si ya los tenés (caché de menos de 12 h): ahorra la consulta A. */
  owned?: Iterable<number> | null;
  /** El escaneo a medias de la apertura anterior. */
  partial?: RadarPartial | null;
  maxRequests?: number;
  perChunk?: number;
  now?: number;
}

export type RadarScanResult =
  | { done: true; items: RadarItem[]; requests: number }
  | { done: false; partial: RadarPartial; requests: number };

/**
 * Escanea el radar con un tope de pedidos. Si la lista no entra, devuelve lo recorrido como
 * `partial` para seguir en la próxima apertura (con la consulta A de nuevo, por si agregaste algo).
 */
export async function scanRadar(token: string, userId: number, opts: RadarScanOptions = {}): Promise<RadarScanResult> {
  const { owned: knownOwned, partial: previous, maxRequests = RADAR_MAX_REQUESTS, now = Date.now(), ...request } = opts;
  // Opciones raras (NaN, 0, 1.5) no rompen el tope: se usa el de siempre.
  const budget = Number.isSafeInteger(maxRequests) && maxRequests > 0 ? Math.max(2, maxRequests) : RADAR_MAX_REQUESTS;
  let requests = 0;

  let ownedIds: Set<number>;
  if (knownOwned) {
    ownedIds = new Set(knownOwned);
  } else {
    requests++;
    ownedIds = new Set((await fetchListProgress(token, userId, request)).keys());
  }
  const ownedList = () => [...ownedIds].map((mediaId) => ({ mediaId }));

  const resume =
    previous && now - previous.startedAt < RADAR_PARTIAL_MAX_AGE_MS && validOffset(previous.offset) && validPerChunk(previous.perChunk)
      ? previous
      : null;
  let offset = resume?.offset ?? 0;
  let perChunk = resume?.perChunk ?? (validPerChunk(opts.perChunk) ? opts.perChunk : RADAR_PER_CHUNK);
  let items = (resume?.items ?? []).filter((i) => !ownedIds.has(i.id));
  const startedAt = resume?.startedAt ?? now;

  while (requests < budget) {
    let chunk: RadarChunk;
    try {
      requests++;
      chunk = await fetchRadarChunk(token, userId, Math.floor(offset / perChunk) + 1, perChunk, request);
    } catch (err) {
      const smaller = PER_CHUNK_STEPS.find((n) => n < perChunk && offset % n === 0);
      if (!isComplexityError(err) || !smaller) throw err;
      perChunk = smaller;
      continue;
    }
    // Lo terminado de esta tanda también es tuyo (por si la lista A vino de una caché vieja).
    for (const source of chunk.sources) ownedIds.add(source.id);
    const found = findSequelAlerts(ownedList(), chunk.sources);
    items = mergeRadarItems(items, found).filter((i) => !ownedIds.has(i.id));
    offset += perChunk;
    if (!chunk.hasNextChunk) return { done: true, items, requests };
  }
  return { done: false, partial: { offset, perChunk, items, startedAt }, requests };
}
