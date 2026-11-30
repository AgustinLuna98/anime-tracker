import { AniListError, anilistRequest } from './client.ts';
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

export async function fetchListProgress(token: string, userId: number): Promise<Map<number, ListProgress>> {
  const entries = flatten(await anilistRequest<Collection<ListProgress>>(LIST_PROGRESS_QUERY, { userId }, token));
  return new Map(entries.map((e) => [e.mediaId, e]));
}

/** La entrada de un anime en tu lista, o null si no está. */
export async function fetchListEntry(token: string, userId: number, mediaId: number): Promise<ListProgress | null> {
  try {
    const data = await anilistRequest<{ MediaList: ListProgress | null }>(LIST_ENTRY_QUERY, { userId, mediaId }, token);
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

export async function saveEntry(token: string, input: SaveEntryInput): Promise<ListProgress> {
  const data = await anilistRequest<{ SaveMediaListEntry: ListProgress }>(
    SAVE_ENTRY_MUTATION,
    { ...input },
    token,
  );
  return data.SaveMediaListEntry;
}

export interface SaveEntriesResult {
  saved: SaveEntryInput[];
  failed: { input: SaveEntryInput; error: string }[];
}

/**
 * Guarda varias entradas usando pocos pedidos: junta hasta `batchSize`
 * mutaciones por pedido (con alias). Si un lote falla, reintenta esos de a
 * uno para saber cuál fue.
 */
export async function saveEntries(
  token: string,
  inputs: SaveEntryInput[],
  onProgress?: (done: number, total: number) => void,
  batchSize = 10,
): Promise<SaveEntriesResult> {
  const result: SaveEntriesResult = { saved: [], failed: [] };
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
      await anilistRequest(`mutation SaveEntries(${params.join(', ')}) { ${fields.join(' ')} }`, vars, token);
      result.saved.push(...batch);
    } catch {
      for (const input of batch) {
        try {
          await saveEntry(token, input);
          result.saved.push(input);
        } catch (err) {
          result.failed.push({ input, error: (err as Error).message });
        }
      }
    }
    done += batch.length;
    onProgress?.(done, inputs.length);
  }
  return result;
}
