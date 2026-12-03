import { AniListError, anilistRequest, isSharedAniListFailure, type AniListErrorCode, type RequestOptions } from './client.ts';
import {
  COMPLETED_QUERY,
  LIST_ENTRY_QUERY,
  LIST_PROGRESS_QUERY,
  MEDIA_EPISODES_QUERY,
  MEDIA_QUERY,
  SAVE_ENTRY_MUTATION,
  SEARCH_QUERY,
  VIEWER_QUERY,
  WATCHING_QUERY,
} from './queries.ts';
import type { Media, MediaListEntry, MediaListStatus, Viewer } from './types.ts';

interface Collection<E> {
  MediaListCollection: { lists: { entries: E[] }[] | null } | null;
}

function flatten<E>(data: Collection<E>): E[] {
  return data.MediaListCollection?.lists?.flatMap((list) => list.entries) ?? [];
}

export async function fetchViewer(token: string): Promise<Viewer> {
  const data = await anilistRequest<{ Viewer: Viewer }>(VIEWER_QUERY, {}, token);
  return data.Viewer;
}

export async function fetchWatching(token: string, userId: number): Promise<MediaListEntry[]> {
  return flatten(await anilistRequest<Collection<MediaListEntry>>(WATCHING_QUERY, { userId }, token));
}

export async function fetchCompleted(token: string, userId: number): Promise<MediaListEntry[]> {
  return flatten(await anilistRequest<Collection<MediaListEntry>>(COMPLETED_QUERY, { userId }, token));
}

export interface ListProgress {
  mediaId: number;
  status: MediaListStatus;
  progress: number;
}

export async function fetchListProgress(
  token: string,
  userId: number,
  opts: RequestOptions = {},
): Promise<Map<number, ListProgress>> {
  const entries = flatten(await anilistRequest<Collection<ListProgress>>(LIST_PROGRESS_QUERY, { userId }, token, opts));
  return new Map(entries.map((e) => [e.mediaId, e]));
}

/** La entrada de un anime en tu lista, o null si no está. */
export async function fetchListEntry(
  token: string,
  userId: number,
  mediaId: number,
  opts: RequestOptions = {},
): Promise<ListProgress | null> {
  try {
    const data = await anilistRequest<{ MediaList: ListProgress | null }>(LIST_ENTRY_QUERY, { userId, mediaId }, token, opts);
    return data.MediaList;
  } catch (err) {
    if (err instanceof AniListError && err.status === 404) return null;
    throw err;
  }
}

export async function searchAnime(search: string, token?: string | null, perPage = 6): Promise<Media[]> {
  const data = await anilistRequest<{ Page: { media: Media[] } }>(SEARCH_QUERY, { search, perPage }, token);
  return data.Page.media;
}

export async function fetchMedia(id: number, token?: string | null): Promise<Media> {
  const data = await anilistRequest<{ Media: Media }>(MEDIA_QUERY, { id }, token);
  return data.Media;
}

/** Un anime con sus episodios y relaciones (para ubicar un capítulo en la temporada correcta). */
export async function fetchMediaWithEpisodes(id: number, token?: string | null): Promise<Media> {
  const data = await anilistRequest<{ Media: Media }>(MEDIA_EPISODES_QUERY, { id }, token);
  return data.Media;
}

export interface SaveEntryInput {
  mediaId: number;
  status: MediaListStatus;
  progress: number;
}

export async function saveEntry(token: string, input: SaveEntryInput, opts: RequestOptions = {}): Promise<ListProgress> {
  const data = await anilistRequest<{ SaveMediaListEntry: ListProgress }>(
    SAVE_ENTRY_MUTATION,
    { ...input },
    token,
    opts,
  );
  return data.SaveMediaListEntry;
}

export interface SaveEntriesResult {
  saved: SaveEntryInput[];
  /** Rechazados por AniList uno por uno (p. ej. un dato inválido). */
  failed: { input: SaveEntryInput; error: string }[];
  /** No se mandaron, o no sabemos si se aplicaron, porque se cortó todo el lote. */
  pending: SaveEntryInput[];
  /**
   * Por qué se cortó el lote (sesión, cuota, red, cancelación), o null si terminó.
   * `uncertain`: AniList pudo haber aplicado parte del último pedido; antes de reanudar,
   * leer el progreso y usar `filterPendingSaves`.
   */
  stopped: { reason: AniListErrorCode; message: string; uncertain: boolean } | null;
}

export interface SaveEntriesOptions {
  batchSize?: number;
  signal?: AbortSignal;
}

const ALIAS = /^e(\d+)$/;

function asAniListError(err: unknown): AniListError {
  return err instanceof AniListError ? err : new AniListError((err as Error)?.message || 'Error desconocido', 0, 'network');
}

/** Resultado incierto: la respuesta se perdió pero el pedido pudo haber llegado. */
const maybeApplied = (code: AniListErrorCode) => code === 'timeout' || code === 'network' || code === 'server';

/**
 * Guarda varias entradas usando pocos pedidos: junta hasta `batchSize` mutaciones
 * por pedido (con alias).
 * - Si AniList rechaza entradas puntuales, solo esas quedan en `failed`; las demás
 *   del lote se guardan o se reintentan de a una.
 * - Si la falla es compartida (sesión vencida, cuota, red, cancelación) NO se
 *   reintenta entrada por entrada: se corta todo y lo que falta queda en `pending`.
 */
export async function saveEntries(
  token: string,
  inputs: SaveEntryInput[],
  onProgress?: (done: number, total: number) => void,
  options: number | SaveEntriesOptions = {},
): Promise<SaveEntriesResult> {
  const { batchSize = 10, signal } = typeof options === 'number' ? { batchSize: options } : options;
  const result: SaveEntriesResult = { saved: [], failed: [], pending: [], stopped: null };
  const stop = (err: AniListError, rest: SaveEntryInput[]) => {
    result.pending.push(...rest);
    result.stopped = { reason: err.code, message: err.message, uncertain: maybeApplied(err.code) };
  };

  let done = 0;
  for (let i = 0; i < inputs.length; i += batchSize) {
    const batch = inputs.slice(i, i + batchSize);
    const vars: Record<string, unknown> = {};
    const params: string[] = [];
    const fields: string[] = [];
    batch.forEach((input, n) => {
      vars[`m${n}`] = input.mediaId;
      vars[`s${n}`] = input.status;
      vars[`p${n}`] = input.progress;
      params.push(`$m${n}: Int, $s${n}: MediaListStatus, $p${n}: Int`);
      fields.push(`e${n}: SaveMediaListEntry(mediaId: $m${n}, status: $s${n}, progress: $p${n}) { id }`);
    });
    try {
      await anilistRequest(`mutation SaveEntries(${params.join(', ')}) { ${fields.join(' ')} }`, vars, token, { signal });
      result.saved.push(...batch);
    } catch (raw) {
      const err = asAniListError(raw);
      if (isSharedAniListFailure(err)) {
        stop(err, inputs.slice(i));
        break;
      }
      // Errores por entrada: con `path` sabemos cuál falló y `data` dice cuáles se aplicaron.
      const failedAliases = new Map<number, string>();
      for (const e of err.errors) {
        const n = typeof e.path?.[0] === 'string' ? ALIAS.exec(e.path[0])?.[1] : undefined;
        if (n !== undefined) failedAliases.set(Number(n), e.message);
      }
      const data = (err.data ?? {}) as Record<string, unknown>;
      const retry: SaveEntryInput[] = [];
      batch.forEach((input, n) => {
        const failedMessage = failedAliases.get(n);
        if (failedMessage !== undefined) result.failed.push({ input, error: failedMessage });
        else if (data[`e${n}`]) result.saved.push(input);
        else retry.push(input);
      });
      let cut = false;
      for (let k = 0; k < retry.length; k++) {
        const input = retry[k]!;
        try {
          await saveEntry(token, input, { signal });
          result.saved.push(input);
        } catch (rawSingle) {
          const single = asAniListError(rawSingle);
          if (isSharedAniListFailure(single)) {
            stop(single, [...retry.slice(k), ...inputs.slice(i + batchSize)]);
            cut = true;
            break;
          }
          result.failed.push({ input, error: single.message });
        }
      }
      if (cut) break;
    }
    done += batch.length;
    onProgress?.(done, inputs.length);
  }
  return result;
}

/**
 * Antes de reanudar un guardado que se cortó: deja solo lo que todavía falta en
 * AniList. Saca lo que ya se aplicó y lo que editaste después (nunca baja un
 * progreso ni pisa un "Completado").
 */
export function filterPendingSaves(pending: SaveEntryInput[], existing: Map<number, ListProgress>): SaveEntryInput[] {
  return pending.filter((input) => {
    const current = existing.get(input.mediaId);
    if (!current) return true;
    if (current.status === 'COMPLETED') return false;
    return current.progress < input.progress;
  });
}
