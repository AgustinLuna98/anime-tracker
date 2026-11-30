import {
  buildImportCandidates,
  displayTitle,
  fetchListEntry,
  fetchMedia,
  normalizeTitle,
  saveEntry,
  searchAnime,
} from '@anime-tracker/core';
import type { TrackEvent, TrackResult, WatchedPayload } from './messages.ts';
import { fetchCrunchyrollEpisode } from './crunchyroll-api.ts';
import { addEvent, getAuth, getMapping, isDone, markDone, setMapping, type Mapping } from './storage.ts';

const NOT_ANIME = -1;

interface Resolved {
  doneKey: string;
  mappingKey: string;
  show: string;
  season: number | null;
  episode: number | null;
}

async function resolve(payload: WatchedPayload): Promise<Resolved | null> {
  if (payload.source === 'netflix') {
    return {
      doneKey: `netflix:${payload.videoId}`,
      mappingKey: `netflix:${normalizeTitle(payload.show)}|${payload.season ?? 'single'}`,
      show: payload.show,
      season: payload.season,
      episode: payload.season === null ? 1 : payload.episode,
    };
  }
  const info = await fetchCrunchyrollEpisode(payload.episodeId).catch(() => null);
  if (info) {
    const season = info.kind === 'movie' ? null : (info.seasonNumber ?? 1);
    return {
      doneKey: `crunchyroll:${payload.episodeId}`,
      mappingKey: `cr:${info.seriesId ?? normalizeTitle(info.seriesTitle)}|${season ?? 'single'}`,
      show: info.seriesTitle,
      season,
      episode: info.episodeNumber,
    };
  }
  if (!payload.fallback) return null;
  return {
    doneKey: `crunchyroll:${payload.episodeId}`,
    mappingKey: `cr:${normalizeTitle(payload.fallback.seriesTitle)}|1`,
    show: payload.fallback.seriesTitle,
    season: 1,
    episode: payload.fallback.episodeNumber,
  };
}

async function findMapping(r: Resolved, token: string): Promise<Mapping | null> {
  const saved = await getMapping(r.mappingKey);
  if (saved) return saved.mediaId === NOT_ANIME ? null : saved;
  const [candidate] = await buildImportCandidates(
    [{ key: r.mappingKey, show: r.show, season: r.season, episodeTitles: [], watched: 0, lastWatched: null }],
    { search: (q) => searchAnime(q, token), fetchById: (id) => fetchMedia(id, token) },
  );
  if (!candidate?.media || !candidate.selected) {
    // Recordamos que no es anime (o no lo encontramos) para no buscarlo en cada episodio.
    await setMapping(r.mappingKey, { mediaId: NOT_ANIME, title: r.show, episodes: null, siteUrl: null, cover: null });
    return null;
  }
  const mapping: Mapping = {
    mediaId: candidate.media.id,
    title: displayTitle(candidate.media),
    episodes: candidate.media.episodes,
    siteUrl: candidate.media.siteUrl,
    cover: candidate.media.coverImage.large,
  };
  await setMapping(r.mappingKey, mapping);
  return mapping;
}

export async function handleWatched(payload: WatchedPayload): Promise<TrackResult> {
  const auth = await getAuth();
  if (!auth) {
    return { ok: false, message: 'Abrí tu app de Anime Tracker una vez para conectar la extensión con AniList.' };
  }

  const r = await resolve(payload);
  if (!r) return { ok: false, message: 'No pude leer qué episodio estás viendo.' };
  if (await isDone(r.doneKey)) return { ok: true, message: 'Este episodio ya estaba registrado.' };

  const event: TrackEvent = { at: Date.now(), source: payload.source, show: r.show, episode: r.episode, result: 'error', message: '' };
  const finish = async (result: TrackEvent['result'], message: string, ok: boolean): Promise<TrackResult> => {
    await addEvent({ ...event, result, message });
    if (ok) await markDone(r.doneKey);
    return { ok, message };
  };

  try {
    const known = await getMapping(r.mappingKey);
    if (known?.mediaId === NOT_ANIME) return { ok: false, message: '', silent: true };
    const mapping = await findMapping(r, auth.token);
    if (!mapping) {
      return finish('needs-review', `No encontré "${r.show}" en AniList con seguridad. Agregalo a mano desde la app.`, false);
    }
    Object.assign(event, { mediaTitle: mapping.title, mediaUrl: mapping.siteUrl, cover: mapping.cover });

    if (r.episode === null) return finish('needs-review', 'No pude leer el número de episodio.', false);
    if (mapping.episodes !== null && r.episode > mapping.episodes) {
      return finish(
        'needs-review',
        `${mapping.title} tiene ${mapping.episodes} episodios y este figura como el ${r.episode}. Revisalo en la app.`,
        false,
      );
    }

    const entry = await fetchListEntry(auth.token, auth.viewer.id, mapping.mediaId);
    if (entry && (entry.status === 'COMPLETED' || entry.progress >= r.episode)) {
      return finish('already', `${mapping.title}: ya tenías el ep ${r.episode} marcado.`, true);
    }

    const complete = mapping.episodes !== null && r.episode >= mapping.episodes;
    await saveEntry(auth.token, { mediaId: mapping.mediaId, progress: r.episode, status: complete ? 'COMPLETED' : 'CURRENT' });
    return finish(
      'saved',
      complete ? `¡Terminaste ${mapping.title}!` : `${mapping.title}: ep ${r.episode} marcado como visto.`,
      true,
    );
  } catch (err) {
    return finish('error', `Error al guardar: ${(err as Error).message}`, false);
  }
}
