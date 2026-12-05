import {
  AUTO_SELECT_SCORE,
  AniListError,
  buildImportCandidates,
  displayTitle,
  isAniListAbort,
  onRateLimitPause,
  overflowToSequel,
  fetchListEntry,
  fetchMedia,
  fetchMediaWithEpisodes,
  normalizeTitle,
  placeEpisode,
  saveEntry,
  searchAnime,
  type EpisodeHint,
  type Media,
} from '@anime-tracker/core';
import type { AnimeChoice, TrackEvent, TrackResult, WatchedPayload } from './messages.ts';
import { fetchCrunchyrollEpisode, fetchCrunchyrollSeasonStart } from './crunchyroll-api.ts';
import { onAniListError, stillActive } from './session.ts';
import {
  addEvent,
  getAuth,
  getMapping,
  getRetries,
  getUnmatchedByKey,
  isDone,
  markDone,
  putRetry,
  putUnmatched,
  removeRetry,
  removeUnmatched,
  setMapping,
  withLock,
  type Mapping,
  type PendingRetry,
  type StoredAuth,
} from './storage.ts';

const NOT_ANIME = -1;
/**
 * Versión de la búsqueda de temporadas de Crunchyroll. Una serie que una versión
 * anterior no pudo asociar (sin que dijeras "no es anime") se vuelve a buscar una vez.
 */
const SEASON_MATCHER = 2;

/*
 * Revisión M3: todo lo que se guarda va a la cuenta de AniList conectada (auth.viewer.id).
 * Revisión M11: los episodios de una misma cuenta se procesan de a uno (leer progreso y
 * guardar quedan juntos), así dos pestañas no hacen retroceder el progreso.
 * Revisión A3: antes de guardar se confirma que la sesión siga siendo la misma; si se
 * cerró en el medio, no sale ninguna mutación con la credencial anterior.
 * Revisión M8: si la búsqueda falló por un problema temporal de AniList, NO se guarda
 * como "no encontrado": se reintenta más tarde (con espera creciente).
 */

/** Una sesión que se cerró en el medio: se corta sin avisar ni registrar. */
class SessionChanged extends Error {}

/**
 * B-SEC-1: AniList no respondió (429, red, servidor) y sin esos datos no es seguro
 * marcar. El episodio queda pendiente y se reintenta más tarde.
 */
class AniListUnavailable extends Error {}

/** Reintentos de un episodio pendiente: espera antes de cada uno; después del último, se avisa y se deja. */
const PENDING_STEPS_MS = [2 * 60_000, 10 * 60_000, 30 * 60_000, 2 * 3600_000, 6 * 3600_000];

/** Hasta cuándo AniList pidió una pausa (429): antes no se reintenta. */
let anilistPauseUntil = 0;
onRateLimitPause((pause) => {
  anilistPauseUntil = pause?.until ?? 0;
});

const TRANSIENT_CODES = new Set(['rate-limit', 'network', 'timeout', 'server']);
const isTransient = (err: unknown) =>
  err instanceof AniListUnavailable || (err instanceof AniListError && TRANSIENT_CODES.has(err.code));

/** Búsquedas que fallaron por un problema temporal: no reintentar antes de `at`. */
const searchRetry = new Map<string, { at: number; failures: number }>();
const RETRY_STEPS_MS = [60_000, 5 * 60_000, 15 * 60_000, 60 * 60_000];

/** Solo para tests. */
export function resetTrackerForTests(): void {
  searchRetry.clear();
  episodeCache.clear();
  anilistPauseUntil = 0;
}

interface Resolved {
  doneKey: string;
  mappingKey: string;
  show: string;
  season: number | null;
  episode: number | null;
  /** Para ubicar el capítulo en la temporada correcta de AniList (solo Crunchyroll). */
  hint: EpisodeHint | null;
}

/** Si la temporada de Crunchyroll sigue la numeración de la anterior (13, 14...), el número desde 1. */
async function seasonRelative(seasonId: string | null, n: number | null): Promise<{ number: number | null; absolute: number | null }> {
  if (!seasonId || n === null) return { number: n, absolute: null };
  const start = await fetchCrunchyrollSeasonStart(seasonId).catch(() => null);
  if (start === null || start <= 1 || n < start) return { number: n, absolute: null };
  return { number: n - (start - 1), absolute: n };
}

async function resolve(payload: WatchedPayload): Promise<Resolved | null> {
  if (payload.source === 'netflix') {
    return {
      doneKey: `netflix:${payload.videoId}`,
      mappingKey: `netflix:${normalizeTitle(payload.show)}|${payload.season ?? 'single'}`,
      show: payload.show,
      season: payload.season,
      episode: payload.season === null ? 1 : payload.episode,
      hint: null,
    };
  }
  const info = await fetchCrunchyrollEpisode(payload.episodeId).catch(() => null);
  if (info) {
    const season = info.kind === 'movie' ? null : (info.seasonNumber ?? 1);
    const { number, absolute } = info.kind === 'movie' ? { number: 1, absolute: null } : await seasonRelative(info.seasonId, info.episodeNumber);
    return {
      doneKey: `crunchyroll:${payload.episodeId}`,
      mappingKey: `cr:${info.seriesId ?? normalizeTitle(info.seriesTitle)}|${season ?? 'single'}`,
      show: info.seriesTitle,
      season,
      episode: number,
      hint:
        info.kind === 'movie'
          ? null
          : {
              title: info.episodeTitle,
              number,
              absolute,
              seasonTitle: info.seasonTitle,
              seriesTitle: info.seriesTitle,
              airDate: info.airDate ?? null,
            },
    };
  }
  if (!payload.fallback) return null;
  return {
    doneKey: `crunchyroll:${payload.episodeId}`,
    mappingKey: `cr:${normalizeTitle(payload.fallback.seriesTitle)}|1`,
    show: payload.fallback.seriesTitle,
    season: 1,
    episode: payload.fallback.episodeNumber,
    hint: {
      title: payload.fallback.episodeTitle ?? null,
      number: payload.fallback.episodeNumber,
      seasonTitle: null,
      seriesTitle: payload.fallback.seriesTitle,
    },
  };
}

/** El resultado de buscar la serie: la asociación, "no está" (para elegir a mano) o "falló, reintentar". */
type Found = { kind: 'mapping'; mapping: Mapping } | { kind: 'not-found' } | { kind: 'retry-later'; message: string };

async function findMapping(r: Resolved, auth: StoredAuth, recheck = false): Promise<Found> {
  const viewerId = auth.viewer.id;
  const saved = recheck ? null : await getMapping(viewerId, r.mappingKey);
  if (saved) return saved.mediaId === NOT_ANIME ? { kind: 'not-found' } : { kind: 'mapping', mapping: saved };

  const retryKey = `${viewerId}:${r.mappingKey}`;
  const retry = searchRetry.get(retryKey);
  if (retry && retry.at > Date.now()) {
    return { kind: 'retry-later', message: `AniList no respondió hace un rato; vuelvo a buscar "${r.show}" en unos minutos.` };
  }

  const [candidate] = await buildImportCandidates(
    [{ key: r.mappingKey, show: r.show, season: r.season, episodeTitles: [], watched: 0, lastWatched: null }],
    { search: (q) => searchAnime(q, auth.token), fetchById: (id) => fetchMedia(id, auth.token) },
  );
  if (!(await stillActive(auth))) throw new SessionChanged();
  if (candidate?.error) {
    // Error temporal (cuota, red): no es "no es anime". Se reintenta con espera creciente.
    const failures = (retry?.failures ?? 0) + 1;
    searchRetry.set(retryKey, { at: Date.now() + RETRY_STEPS_MS[Math.min(failures, RETRY_STEPS_MS.length) - 1]!, failures });
    return { kind: 'retry-later', message: `No pude buscar "${r.show}" en AniList (${candidate.error}). Lo reintento más adelante.` };
  }
  searchRetry.delete(retryKey);
  // Crunchyroll numera las temporadas a su manera (Black Clover Season 2 es su temporada 6):
  // si la serie coincide bien pero AniList tiene menos temporadas, se asocia la última
  // conocida y placeEpisode decide dónde va cada episodio (o pregunta si no es seguro).
  const seriesOnly =
    r.hint !== null && !!candidate?.media && !candidate.seasonExact && (candidate.titleScore ?? 0) >= AUTO_SELECT_SCORE;
  if (!candidate?.media || (!candidate.selected && !seriesOnly)) {
    // Coincidencia incierta o sin resultados: no lo buscamos en cada episodio y queda para que elijas vos.
    await setMapping(viewerId, r.mappingKey, {
      mediaId: NOT_ANIME,
      title: r.show,
      episodes: null,
      siteUrl: null,
      cover: null,
      ...(r.hint ? { checked: SEASON_MATCHER } : {}),
    });
    return { kind: 'not-found' };
  }
  // Revisión (bloqueante 1): la temporada de esa asociación es una suposición; se marca solo con evidencia.
  const mapping: Mapping = { ...toMapping(candidate.media), ...(candidate.selected ? {} : { tentative: true }) };
  await setMapping(viewerId, r.mappingKey, mapping);
  return { kind: 'mapping', mapping };
}

/** Animes con su lista de episodios, para no pedirlos en cada capítulo. */
const episodeCache = new Map<number, { at: number; media: Promise<Media> }>();
const EPISODE_CACHE_MS = 6 * 60 * 60 * 1000;

function cachedMediaWithEpisodes(id: number, token: string): Promise<Media> {
  const hit = episodeCache.get(id);
  if (hit && Date.now() - hit.at < EPISODE_CACHE_MS) return hit.media;
  const media = fetchMediaWithEpisodes(id, token);
  episodeCache.set(id, { at: Date.now(), media });
  media.catch(() => episodeCache.delete(id));
  return media;
}

const toMapping = (m: Media): Mapping => ({
  mediaId: m.id,
  title: displayTitle(m),
  episodes: m.episodes,
  siteUrl: m.siteUrl,
  cover: m.coverImage.large,
});

type Placed = { kind: 'placed'; mapping: Mapping; episode: number | null } | { kind: 'unsure' };

/**
 * La temporada de AniList y el número que le corresponden al capítulo. Crunchyroll
 * a veces corta las temporadas distinto: lo ubicamos por el nombre del capítulo, la
 * numeración corrida, la fecha de emisión o el número (pasando a la secuela si se pasa
 * del total). Si no es seguro, "unsure": se pregunta en vez de marcar otro episodio,
 * salvo que la asociación la hayas elegido vos.
 */
async function place(r: Resolved, mapping: Mapping, token: string): Promise<Placed> {
  if (!r.hint) return { kind: 'placed', mapping, episode: r.episode };
  const fetchById = (id: number) => cachedMediaWithEpisodes(id, token);
  try {
    if (mapping.manual) return await placeManual(r, mapping, fetchById);
    const anchor = await fetchById(mapping.mediaId);
    const placed = await placeEpisode(anchor, r.hint, fetchById, { requireEvidence: mapping.tentative === true });
    if (placed) return { kind: 'placed', mapping: toMapping(placed.media), episode: placed.episode };
    const hasNumber = r.hint.number !== null && r.hint.number >= 1;
    return hasNumber ? { kind: 'unsure' } : { kind: 'placed', mapping, episode: r.episode };
  } catch (err) {
    if (isAniListAbort(err) || (err instanceof AniListError && err.code === 'auth')) throw err;
    // B-SEC-1: sin la cadena de AniList no se sabe en qué temporada va: queda pendiente.
    throw new AniListUnavailable((err as Error)?.message || 'AniList no respondió.');
  }
}

/**
 * Revisión (bloqueante 2): la temporada que elegiste vos manda; las pistas de Crunchyroll
 * no la cambian. Única excepción: un número que pasa el total va a la secuela inmediata
 * ya emitida (Crunchyroll sigue la temporada 1 con el 13 cuando AniList lo tiene en la 2).
 * B-SEC-1: sin AniList solo se marca si el número entra en el total conocido.
 */
async function placeManual(r: Resolved, mapping: Mapping, fetchById: (id: number) => Promise<Media>): Promise<Placed> {
  const n = r.episode;
  if (n === null || n < 1 || (mapping.episodes !== null && n <= mapping.episodes)) {
    return { kind: 'placed', mapping, episode: n };
  }
  const anchor = await fetchById(mapping.mediaId);
  // B-SEC-3: con los datos de hoy (AniList pudo fijar el total después de que la elegiste).
  const current: Mapping = { ...mapping, ...toMapping(anchor) };
  if (anchor.episodes === null || n <= anchor.episodes) return { kind: 'placed', mapping: current, episode: n };
  const next = await overflowToSequel(anchor, n, fetchById);
  // Sin secuela emitida queda en la elegida con su total, y registerEpisode pide revisarlo sin guardar.
  return next ? { kind: 'placed', mapping: toMapping(next.media), episode: next.episode } : { kind: 'placed', mapping: current, episode: n };
}

const CONNECT = 'Abrí tu app de Anime Tracker una vez para conectar la extensión con AniList.';
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Anota la serie como pendiente de elegir, con el último episodio que viste. */
async function trackUnmatched(viewerId: number, r: Resolved, source: TrackEvent['source']): Promise<boolean> {
  const prev = await getUnmatchedByKey(viewerId, r.mappingKey);
  const episodes = [prev?.maxEpisode, r.episode].filter((n): n is number => typeof n === 'number');
  await putUnmatched(viewerId, {
    key: r.mappingKey,
    source,
    show: r.show,
    season: r.season,
    maxEpisode: episodes.length ? Math.max(...episodes) : null,
    doneKeys: [r.doneKey, ...(prev?.doneKeys ?? []).filter((k) => k !== r.doneKey)].slice(0, 50),
    at: Date.now(),
  });
  return prev !== null;
}

type Finish = (result: TrackEvent['result'], message: string, ok: boolean) => Promise<TrackResult>;

/** Marca el episodio en AniList sin bajar el progreso. */
async function registerEpisode(auth: StoredAuth, mapping: Mapping, episode: number | null, finish: Finish): Promise<TrackResult> {
  if (episode === null) return finish('needs-review', 'No pude leer el número de episodio.', false);
  if (mapping.episodes !== null && episode > mapping.episodes) {
    return finish(
      'needs-review',
      `${mapping.title} tiene ${plural(mapping.episodes, 'episodio')} y este figura como el ${episode}. Revisalo en la app.`,
      false,
    );
  }
  const entry = await fetchListEntry(auth.token, auth.viewer.id, mapping.mediaId);
  if (entry && (entry.status === 'COMPLETED' || entry.progress >= episode)) {
    return finish('already', `${mapping.title}: ya tenías el ep ${episode} marcado.`, true);
  }
  // Cerraste sesión mientras leíamos: no se manda nada con la credencial anterior.
  if (!(await stillActive(auth))) throw new SessionChanged();
  const complete = mapping.episodes !== null && episode >= mapping.episodes;
  await saveEntry(auth.token, { mediaId: mapping.mediaId, progress: episode, status: complete ? 'COMPLETED' : 'CURRENT' });
  return finish('saved', complete ? `¡Terminaste ${mapping.title}!` : `${mapping.title}: ep ${episode} marcado como visto.`, true);
}

/** Errores comunes al final de handleWatched/pickAnime. */
async function failure(err: unknown, auth: StoredAuth, finish: Finish): Promise<TrackResult> {
  if (err instanceof SessionChanged || isAniListAbort(err)) return { ok: false, message: '', silent: true };
  await onAniListError(err, auth);
  return finish('error', `Error al guardar: ${(err as Error).message}`, false);
}

export async function handleWatched(payload: WatchedPayload): Promise<TrackResult> {
  const auth = await getAuth();
  if (!auth) return { ok: false, message: CONNECT };
  return withLock(`viewer:${auth.viewer.id}`, () => watchedLocked(payload, auth));
}

async function watchedLocked(payload: WatchedPayload, auth: StoredAuth): Promise<TrackResult> {
  const viewerId = auth.viewer.id;
  if (!(await stillActive(auth))) return { ok: false, message: CONNECT };

  const r = await resolve(payload);
  if (!r) return { ok: false, message: 'No pude leer qué episodio estás viendo.' };
  if (await isDone(viewerId, r.doneKey)) return { ok: true, message: 'Este episodio ya estaba registrado.' };

  try {
    return await track(r, payload.source, auth);
  } catch (err) {
    if (!(err instanceof AniListUnavailable)) throw err;
    const prev = (await getRetries(viewerId)).find((x) => x.r.doneKey === r.doneKey);
    await putRetry(viewerId, {
      r,
      source: payload.source,
      attempts: prev?.attempts ?? 0,
      nextAt: nextRetryAt(prev?.attempts ?? 0),
      at: Date.now(),
    });
    const message = `AniList no responde ahora: "${r.show}" ep ${r.episode ?? '?'} queda pendiente y lo reintento más tarde.`;
    await addEvent(viewerId, { at: Date.now(), source: payload.source, show: r.show, episode: r.episode, result: 'error', message });
    return { ok: false, message };
  }
}

function nextRetryAt(attempts: number): number {
  const wait = PENDING_STEPS_MS[Math.min(attempts, PENDING_STEPS_MS.length - 1)]!;
  return Math.max(Date.now() + wait, anilistPauseUntil);
}

/**
 * Busca la serie, ubica el episodio y lo marca. Si AniList no responde, lanza
 * AniListUnavailable sin registrar nada (quien llama lo deja pendiente).
 */
async function track(r: Resolved, source: TrackEvent['source'], auth: StoredAuth): Promise<TrackResult> {
  const viewerId = auth.viewer.id;
  const event: TrackEvent = { at: Date.now(), source, show: r.show, episode: r.episode, result: 'error', message: '' };
  const finish: Finish = async (result, message, ok) => {
    await addEvent(viewerId, { ...event, result, message });
    if (ok) await markDone(viewerId, r.doneKey);
    return { ok, message };
  };
  const notFound = async (): Promise<TrackResult> => ({
    ...(await finish('needs-review', `No encontré "${r.show}" en AniList. Buscalo y elegí cuál es.`, false)),
    unmatched: { key: r.mappingKey, show: r.show },
  });

  try {
    const known = await getMapping(viewerId, r.mappingKey);
    // Crunchyroll: lo que una versión anterior no pudo asociar se vuelve a buscar una vez (Black Clover Season 2).
    const recheck = known?.mediaId === NOT_ANIME && !known.dismissed && r.hint !== null && known.checked !== SEASON_MATCHER;
    if (known?.mediaId === NOT_ANIME && !recheck) {
      if (known.dismissed) return { ok: false, message: '', silent: true };
      // Ya te avisamos: solo anotamos hasta dónde viste. Si lo marcó una versión anterior sin preguntarte, te avisamos una vez.
      return (await trackUnmatched(viewerId, r, source)) ? { ok: false, message: '', silent: true } : notFound();
    }
    const found = await findMapping(r, auth, recheck);
    if (found.kind === 'retry-later') throw new AniListUnavailable(found.message);
    if (found.kind === 'not-found') {
      await trackUnmatched(viewerId, r, source);
      return notFound();
    }
    const placed = await place(r, found.mapping, auth.token);
    if (placed.kind === 'unsure') {
      // Una sola vez por serie: después solo se anota hasta dónde viste, para elegir a mano.
      if (await trackUnmatched(viewerId, r, source)) return { ok: false, message: '', silent: true };
      return {
        ...(await finish('needs-review', `No sé con seguridad en qué temporada de AniList va "${r.show}" ep ${r.episode}. Elegí cuál es.`, false)),
        unmatched: { key: r.mappingKey, show: r.show },
      };
    }
    event.episode = placed.episode;
    Object.assign(event, { mediaTitle: placed.mapping.title, mediaUrl: placed.mapping.siteUrl, cover: placed.mapping.cover });
    const result = await registerEpisode(auth, placed.mapping, placed.episode, finish);
    // Se marcó bien: la serie deja de figurar como pendiente de elegir (B-SEC-4).
    if (result.ok) await removeUnmatched(viewerId, r.mappingKey);
    return result;
  } catch (err) {
    if (isTransient(err)) throw err instanceof AniListUnavailable ? err : new AniListUnavailable((err as Error).message);
    return failure(err, auth, finish);
  }
}

/**
 * Reintenta los episodios que quedaron pendientes porque AniList no respondió. Se llama
 * al abrir el popup, al arrancar el proceso de fondo y después de cada episodio visto.
 * Respeta la espera de cada uno y la pausa que pidió AniList; si sigue sin responder,
 * corta y espera más. Después del último reintento se deja un aviso para revisarlo.
 */
export async function retryPendingEpisodes(): Promise<void> {
  const auth = await getAuth();
  if (!auth) return;
  const viewerId = auth.viewer.id;
  await withLock(`viewer:${viewerId}`, async () => {
    if (!(await stillActive(auth))) return;
    const now = Date.now();
    if (anilistPauseUntil > now) return;
    for (const item of (await getRetries(viewerId)).filter((x) => x.nextAt <= now)) {
      // Revisor (B-SEC-1): si la sesión venció (401) o se cerró, los pendientes quedan
      // intactos para cuando vuelvas a conectar la cuenta, y no se prueba el resto.
      if (!(await stillActive(auth))) break;
      if (await isDone(viewerId, item.r.doneKey)) {
        await removeRetry(viewerId, item.r.doneKey);
        continue;
      }
      try {
        await track(item.r, item.source, auth);
        if (!(await stillActive(auth))) break;
        await removeRetry(viewerId, item.r.doneKey);
      } catch (err) {
        if (!(await stillActive(auth))) break;
        if (!(err instanceof AniListUnavailable)) {
          await removeRetry(viewerId, item.r.doneKey);
          continue;
        }
        await giveUpOrWait(viewerId, item);
        break; // AniList sigue sin responder: el resto espera su turno.
      }
    }
  });
}

async function giveUpOrWait(viewerId: number, item: PendingRetry): Promise<void> {
  const attempts = item.attempts + 1;
  if (attempts < PENDING_STEPS_MS.length) {
    await putRetry(viewerId, { ...item, attempts, nextAt: nextRetryAt(attempts) });
    return;
  }
  await removeRetry(viewerId, item.r.doneKey);
  await addEvent(viewerId, {
    at: Date.now(),
    source: item.source,
    show: item.r.show,
    episode: item.r.episode,
    result: 'needs-review',
    message: `No pude registrar "${item.r.show}" ep ${item.r.episode ?? '?'}: AniList no respondió en ${plural(attempts, 'intento')}. Revisalo en la app.`,
  });
}

/** Elegiste a mano a qué anime corresponde: se marca lo que viste y queda asociado para los próximos episodios. */
export async function pickAnime(key: string, choice: AnimeChoice): Promise<TrackResult> {
  const auth = await getAuth();
  if (!auth) return { ok: false, message: CONNECT };
  return withLock(`viewer:${auth.viewer.id}`, () => pickLocked(key, choice, auth));
}

async function pickLocked(key: string, choice: AnimeChoice, auth: StoredAuth): Promise<TrackResult> {
  const viewerId = auth.viewer.id;
  const pending = await getUnmatchedByKey(viewerId, key);
  if (!pending) return { ok: false, message: 'Esta serie ya no está pendiente.' };

  const mapping: Mapping = {
    mediaId: choice.id,
    title: choice.title,
    episodes: choice.episodes,
    siteUrl: choice.siteUrl,
    cover: choice.cover,
    manual: true,
  };
  const associate = async () => {
    await setMapping(viewerId, key, mapping);
    await removeUnmatched(viewerId, key);
    searchRetry.delete(`${viewerId}:${key}`);
  };
  if (pending.maxEpisode === null) {
    await associate();
    return { ok: true, message: `Listo: los próximos episodios de "${pending.show}" se marcan en ${mapping.title}.` };
  }
  if (mapping.episodes !== null && pending.maxEpisode > mapping.episodes) {
    return {
      ok: false,
      message: `${mapping.title} tiene ${plural(mapping.episodes, 'episodio')} y viste hasta el ${pending.maxEpisode}. ¿Es otra temporada?`,
    };
  }

  const event: TrackEvent = {
    at: Date.now(),
    source: pending.source,
    show: pending.show,
    episode: pending.maxEpisode,
    result: 'error',
    message: '',
    mediaTitle: mapping.title,
    mediaUrl: mapping.siteUrl,
    cover: mapping.cover,
  };
  const finish: Finish = async (result, message, ok) => {
    await addEvent(viewerId, { ...event, result, message });
    if (ok) {
      await associate();
      for (const doneKey of [...pending.doneKeys].reverse()) await markDone(viewerId, doneKey);
    }
    return { ok, message };
  };
  try {
    return await registerEpisode(auth, mapping, pending.maxEpisode, finish);
  } catch (err) {
    return failure(err, auth, finish);
  }
}

/** "No es anime": no se vuelve a preguntar por esta serie. */
export async function dismissUnmatched(key: string): Promise<void> {
  const auth = await getAuth();
  if (!auth) return;
  const viewerId = auth.viewer.id;
  await withLock(`viewer:${viewerId}`, async () => {
    const pending = await getUnmatchedByKey(viewerId, key);
    if (!pending) return; // sin pendiente no se guarda ninguna exclusión
    await setMapping(viewerId, key, { mediaId: NOT_ANIME, title: pending.show, episodes: null, siteUrl: null, cover: null, dismissed: true });
    await removeUnmatched(viewerId, key);
  });
}

/** Busca en AniList para elegir a mano. */
export async function searchChoices(query: string): Promise<AnimeChoice[]> {
  const auth = await getAuth();
  if (!auth) throw new Error(CONNECT);
  const found = await searchAnime(query, auth.token, 8);
  return found.map((m) => {
    const title = displayTitle(m);
    return {
      id: m.id,
      title,
      subtitle: [m.title.english, m.title.romaji].find((t) => t && t !== title) ?? null,
      format: m.format,
      year: m.seasonYear,
      episodes: m.episodes,
      cover: m.coverImage.large,
      siteUrl: m.siteUrl,
    };
  });
}
