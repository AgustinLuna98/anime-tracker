import { AniListError, crunchyrollEpisodeInfo, type Media } from '@anime-tracker/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { ANILIST_CHAINS } from '../../../packages/core/test/fixtures/anilist-chains.ts';
import { blackClover171, blackCloverRelative1 } from '../../../packages/core/test/fixtures/crunchyroll-black-clover.ts';

const api = vi.hoisted(() => ({
  searchAnime: vi.fn(),
  fetchMedia: vi.fn(),
  fetchListEntry: vi.fn(),
  saveEntry: vi.fn(),
  fetchCrunchyrollEpisode: vi.fn(),
  fetchCrunchyrollSeasonStart: vi.fn(),
  fetchMediaWithEpisodes: vi.fn(),
}));

vi.mock('@anime-tracker/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@anime-tracker/core')>()),
  searchAnime: api.searchAnime,
  fetchMedia: api.fetchMedia,
  fetchListEntry: api.fetchListEntry,
  saveEntry: api.saveEntry,
  fetchMediaWithEpisodes: api.fetchMediaWithEpisodes,
}));
vi.mock('../lib/crunchyroll-api.ts', () => ({
  fetchCrunchyrollEpisode: api.fetchCrunchyrollEpisode,
  fetchCrunchyrollSeasonStart: api.fetchCrunchyrollSeasonStart,
  clearCrunchyrollAuth: vi.fn(async () => undefined),
}));

const { handleWatched, pickAnime, dismissUnmatched, searchChoices, resetTrackerForTests, retryPendingEpisodes } = await import('../lib/tracker.ts');
const storage = await import('../lib/storage.ts');
const { setAuth } = storage;
/** La cuenta conectada en estos tests. */
const V = 9;
const getEvents = () => storage.getEvents(V);
const getMapping = (key: string) => storage.getMapping(V, key);
const getUnmatched = () => storage.getUnmatched(V);
const getRetries = () => storage.getRetries(V);
/** Corre el reloj (Date.now) hacia adelante. */
const advance = (ms: number) => {
  const now = Date.now() + ms;
  vi.spyOn(Date, 'now').mockReturnValue(now);
};
const setMapping = (key: string, m: Parameters<typeof storage.setMapping>[2]) => storage.setMapping(V, key, m);

function media(id: number, romaji: string, episodes: number | null): Media {
  return {
    id,
    title: { romaji, english: romaji, native: null, userPreferred: romaji },
    synonyms: [],
    format: 'TV',
    status: 'FINISHED',
    episodes,
    seasonYear: 2023,
    coverImage: { extraLarge: null, large: 'cover.jpg', color: null },
    bannerImage: null,
    siteUrl: `https://anilist.co/anime/${id}`,
    nextAiringEpisode: null,
    relations: { edges: [] },
  };
}

const netflix = (show: string, episode: number, videoId = `v${episode}`) =>
  ({ source: 'netflix', videoId, show, season: 1, episode }) as const;

beforeEach(async () => {
  fakeBrowser.reset();
  vi.clearAllMocks();
  resetTrackerForTests();
  await setAuth({ token: 't', expiresAt: Date.now() + 1e9, viewer: { id: 9, name: 'Agus', avatar: null }, sessionId: 'sess_test_1' });
  api.saveEntry.mockResolvedValue({});
  api.fetchListEntry.mockResolvedValue(null);
});

describe('handleWatched', () => {
  it('pide conectar si no hay sesión de AniList', async () => {
    await setAuth(undefined);
    expect((await handleWatched(netflix('Frieren', 1))).ok).toBe(false);
  });

  it('marca el episodio y recuerda la asociación', async () => {
    api.searchAnime.mockResolvedValue([media(1, 'Frieren', 28)]);
    const r = await handleWatched(netflix('Frieren', 8));
    expect(r).toMatchObject({ ok: true });
    expect(api.saveEntry).toHaveBeenCalledWith('t', { mediaId: 1, progress: 8, status: 'CURRENT' });

    await handleWatched(netflix('Frieren', 9));
    expect(api.searchAnime).toHaveBeenCalledTimes(1);
    expect((await getEvents())[0]).toMatchObject({ result: 'saved', episode: 9, mediaTitle: 'Frieren' });
  });

  it('marca completado en el último episodio', async () => {
    api.searchAnime.mockResolvedValue([media(1, 'Frieren', 28)]);
    await handleWatched(netflix('Frieren', 28));
    expect(api.saveEntry).toHaveBeenCalledWith('t', { mediaId: 1, progress: 28, status: 'COMPLETED' });
  });

  it('no baja el progreso ni guarda dos veces', async () => {
    api.searchAnime.mockResolvedValue([media(1, 'Frieren', 28)]);
    api.fetchListEntry.mockResolvedValue({ mediaId: 1, status: 'CURRENT', progress: 10 });
    expect((await handleWatched(netflix('Frieren', 5))).ok).toBe(true);
    expect(api.saveEntry).not.toHaveBeenCalled();
    expect(await handleWatched(netflix('Frieren', 5))).toMatchObject({ message: 'Este episodio ya estaba registrado.' });
  });

  it('ignora en silencio series que no son anime después de la primera vez', async () => {
    api.searchAnime.mockResolvedValue([media(2, 'Bleach', 366)]);
    const first = await handleWatched(netflix('Breaking Bad', 1));
    expect(first).toMatchObject({ ok: false });
    expect(first.silent).toBeFalsy();
    const second = await handleWatched(netflix('Breaking Bad', 2));
    expect(second.silent).toBe(true);
    expect(api.searchAnime).toHaveBeenCalledTimes(1);
  });

  it('no guarda un episodio mayor al total', async () => {
    api.fetchCrunchyrollEpisode.mockResolvedValue({
      episodeId: 'G1',
      kind: 'episode',
      seriesId: 'S1',
      seriesTitle: 'Frieren',
      seasonId: null,
      seasonNumber: 1,
      seasonTitle: null,
      episodeNumber: 40,
      episodeTitle: null,
      durationMs: null,
    });
    api.searchAnime.mockResolvedValue([media(1, 'Frieren', 28)]);
    const r = await handleWatched({ source: 'crunchyroll', episodeId: 'G1', fallback: null });
    expect(r.ok).toBe(false);
    expect(api.saveEntry).not.toHaveBeenCalled();
  });
});

describe('temporadas de Crunchyroll', () => {
  const eps = (...titles: string[]) => titles.map((title) => ({ title, thumbnail: null, url: null, site: 'Crunchyroll' }));
  const s1: Media = {
    ...media(10, 'Shingeki', 12),
    streamingEpisodes: eps('Episode 1 - To You', 'Episode 2 - That Day'),
    relations: { edges: [{ relationType: 'SEQUEL', node: { id: 11, format: 'TV', type: 'ANIME' } }] },
  };
  const s2: Media = {
    ...media(11, 'Shingeki Season 2', 12),
    streamingEpisodes: eps('Episode 13 - Beast Titan', 'Episode 14 - I\'m Home'),
    relations: { edges: [{ relationType: 'PREQUEL', node: { id: 10, format: 'TV', type: 'ANIME' } }] },
  };
  const cr = (episodeNumber: number, episodeTitle: string | null, seasonNumber = 1) => ({
    episodeId: `G${episodeNumber}`,
    kind: 'episode',
    seriesId: 'S1',
    seriesTitle: 'Shingeki',
    seasonId: `SEASON${seasonNumber}`,
    seasonNumber,
    seasonTitle: null,
    episodeNumber,
    episodeTitle,
    durationMs: null,
  });

  beforeEach(() => {
    api.searchAnime.mockResolvedValue([s1]);
    api.fetchMedia.mockImplementation(async (id: number) => (id === 10 ? s1 : s2));
    api.fetchMediaWithEpisodes.mockImplementation(async (id: number) => (id === 10 ? s1 : s2));
    api.fetchCrunchyrollSeasonStart.mockResolvedValue(1);
  });

  it('por el nombre del capítulo marca la temporada de AniList que corresponde', async () => {
    api.fetchCrunchyrollEpisode.mockResolvedValue(cr(14, "I'm Home"));
    const r = await handleWatched({ source: 'crunchyroll', episodeId: 'G14', fallback: null });
    expect(r).toMatchObject({ ok: true, message: 'Shingeki Season 2: ep 2 marcado como visto.' });
    expect(api.saveEntry).toHaveBeenCalledWith('t', { mediaId: 11, progress: 2, status: 'CURRENT' });
    expect((await getEvents())[0]).toMatchObject({ episode: 2, mediaTitle: 'Shingeki Season 2' });
  });

  it('si la temporada 2 de Crunchyroll arranca en el 13, el 14 es el ep 2', async () => {
    api.fetchCrunchyrollSeasonStart.mockResolvedValue(13);
    api.fetchCrunchyrollEpisode.mockResolvedValue(cr(14, null, 2));
    await handleWatched({ source: 'crunchyroll', episodeId: 'G14', fallback: null });
    expect(api.saveEntry).toHaveBeenCalledWith('t', { mediaId: 11, progress: 2, status: 'CURRENT' });
  });

  it('sin nombre, un número que pasa el total sigue en la secuela', async () => {
    api.fetchCrunchyrollEpisode.mockResolvedValue(cr(15, null));
    await handleWatched({ source: 'crunchyroll', episodeId: 'G15', fallback: null });
    expect(api.saveEntry).toHaveBeenCalledWith('t', { mediaId: 11, progress: 3, status: 'CURRENT' });
  });

  it('B-SEC-1 · si AniList no responde y la asociación es automática, no marca: queda pendiente', async () => {
    api.fetchMediaWithEpisodes.mockRejectedValue(new Error('429'));
    api.fetchCrunchyrollEpisode.mockResolvedValue(cr(5, 'Something'));
    const r = await handleWatched({ source: 'crunchyroll', episodeId: 'G5', fallback: null });
    expect(r.ok).toBe(false);
    expect(r.message).toContain('queda pendiente');
    expect(api.saveEntry).not.toHaveBeenCalled();
    expect(await getRetries()).toMatchObject([{ r: { doneKey: 'crunchyroll:G5' }, attempts: 0 }]);
  });

  it('B-SEC-1 · con asociación manual y el número dentro del total, marca como antes', async () => {
    await setMapping('cr:S1|1', { mediaId: 10, title: 'Shingeki', episodes: 12, siteUrl: null, cover: null, manual: true });
    api.fetchMediaWithEpisodes.mockRejectedValue(new Error('429'));
    api.fetchCrunchyrollEpisode.mockResolvedValue(cr(5, 'Something'));
    await handleWatched({ source: 'crunchyroll', episodeId: 'G5', fallback: null });
    expect(api.saveEntry).toHaveBeenCalledWith('t', { mediaId: 10, progress: 5, status: 'CURRENT' });
    expect(await getRetries()).toEqual([]);
  });

  it('B-SEC-1 · con asociación manual, un número mayor al total no se adivina: queda pendiente', async () => {
    await setMapping('cr:S1|1', { mediaId: 10, title: 'Shingeki', episodes: 12, siteUrl: null, cover: null, manual: true });
    api.fetchMediaWithEpisodes.mockRejectedValue(new Error('429'));
    api.fetchCrunchyrollEpisode.mockResolvedValue(cr(14, 'Something'));
    await handleWatched({ source: 'crunchyroll', episodeId: 'G14', fallback: null });
    expect(api.saveEntry).not.toHaveBeenCalled();
    expect(await getRetries()).toHaveLength(1);
  });
});

describe('Black Clover Season 2 (secuela en emisión, reportado en 0.5.1)', () => {
  const all = Object.values(ANILIST_CHAINS).flat();
  const byId = async (id: number) => all.find((m) => m.id === id)!;
  const key = 'cr:GRE50KV36|6';
  const watch = () => handleWatched({ source: 'crunchyroll', episodeId: 'GE00385472JAJP', fallback: null });

  beforeEach(() => {
    api.searchAnime.mockResolvedValue([all.find((m) => m.id === 97940), all.find((m) => m.id === 195604)]);
    api.fetchMedia.mockImplementation(byId);
    api.fetchMediaWithEpisodes.mockImplementation(byId);
  });

  it('el E171 de Crunchyroll (su temporada 6, que arranca en 171) marca el ep 1 de la 2nd Season sin preguntar', async () => {
    api.fetchCrunchyrollEpisode.mockResolvedValue(crunchyrollEpisodeInfo(blackClover171));
    api.fetchCrunchyrollSeasonStart.mockResolvedValue(171);
    const r = await watch();
    expect(r).toMatchObject({ ok: true, message: 'Black Clover 2nd Season: ep 1 marcado como visto.' });
    expect(api.saveEntry).toHaveBeenCalledWith('t', { mediaId: 195604, progress: 1, status: 'CURRENT' });
    expect(await getMapping(key)).toMatchObject({ mediaId: 195604 });
    expect(await getUnmatched()).toEqual([]);
  });

  it('si Crunchyroll la numera "Season 2" desde 1, también va al ep 1 de la 2nd Season', async () => {
    api.fetchCrunchyrollEpisode.mockResolvedValue(crunchyrollEpisodeInfo(blackCloverRelative1));
    api.fetchCrunchyrollSeasonStart.mockResolvedValue(1);
    await watch();
    expect(api.saveEntry).toHaveBeenCalledWith('t', { mediaId: 195604, progress: 1, status: 'CURRENT' });
  });

  it('si no es seguro (asociada a la 1.ª, ep 1 sin fecha), pregunta en vez de dar por visto "Asta and Yuno"', async () => {
    await setMapping(key, { mediaId: 97940, title: 'Black Clover', episodes: 170, siteUrl: null, cover: null });
    const info = crunchyrollEpisodeInfo(blackCloverRelative1)!;
    api.fetchCrunchyrollEpisode.mockResolvedValue({ ...info, seasonNumber: 6, seasonTitle: 'Black Clover', airDate: null });
    api.fetchCrunchyrollSeasonStart.mockResolvedValue(1);
    const r = await watch();
    expect(r).toMatchObject({ ok: false, unmatched: { key, show: 'Black Clover' } });
    expect(api.saveEntry).not.toHaveBeenCalled();
    expect(api.fetchListEntry).not.toHaveBeenCalled();

    const picked = await pickAnime(key, {
      id: 195604,
      title: 'Black Clover 2nd Season',
      subtitle: null,
      format: 'TV',
      year: 2026,
      episodes: null,
      cover: null,
      siteUrl: null,
    });
    expect(picked).toMatchObject({ ok: true });
    expect(api.saveEntry).toHaveBeenCalledWith('t', { mediaId: 195604, progress: 1, status: 'CURRENT' });
    expect(await getMapping(key)).toMatchObject({ mediaId: 195604, manual: true });
  });

  it('si la versión anterior la dejó "sin encontrar", se vuelve a buscar una vez y se marca', async () => {
    await setMapping(key, { mediaId: -1, title: 'Black Clover', episodes: null, siteUrl: null, cover: null });
    api.fetchCrunchyrollEpisode.mockResolvedValue(crunchyrollEpisodeInfo(blackClover171));
    api.fetchCrunchyrollSeasonStart.mockResolvedValue(171);
    await watch();
    expect(api.searchAnime).toHaveBeenCalledTimes(1);
    expect(api.saveEntry).toHaveBeenCalledWith('t', { mediaId: 195604, progress: 1, status: 'CURRENT' });
    expect(await getMapping(key)).toMatchObject({ mediaId: 195604 });
  });

  it('no vuelve a buscar lo que ya revisó esta versión ni lo que dijiste que no es anime', async () => {
    api.fetchCrunchyrollEpisode.mockResolvedValue(crunchyrollEpisodeInfo(blackClover171));
    api.fetchCrunchyrollSeasonStart.mockResolvedValue(171);
    await setMapping(key, { mediaId: -1, title: 'Black Clover', episodes: null, siteUrl: null, cover: null, checked: 2 });
    expect((await watch()).ok).toBe(false);
    await setMapping(key, { mediaId: -1, title: 'Black Clover', episodes: null, siteUrl: null, cover: null, dismissed: true });
    expect(await watch()).toMatchObject({ silent: true });
    expect(api.searchAnime).not.toHaveBeenCalled();
    expect(api.saveEntry).not.toHaveBeenCalled();
  });

  describe('B-SEC-1 · AniList caído con la asociación automática a la primera temporada', () => {
    const autoFirst = () => setMapping(key, { mediaId: 97940, title: 'Black Clover', episodes: 170, siteUrl: null, cover: null });

    beforeEach(() => {
      api.fetchCrunchyrollEpisode.mockResolvedValue(crunchyrollEpisodeInfo(blackClover171));
      api.fetchCrunchyrollSeasonStart.mockResolvedValue(171);
    });

    for (const [label, error] of [
      ['un 429', new AniListError('AniList está limitando las consultas.', 429, 'rate-limit')],
      ['un error de red', new AniListError('No se pudo conectar con AniList.', 0, 'network')],
    ] as const) {
      it(`con ${label} no marca 97940 ep 1: queda pendiente y al volver AniList marca 195604 ep 1`, async () => {
        await autoFirst();
        api.fetchMediaWithEpisodes.mockRejectedValue(error);
        const r = await watch();
        expect(r).toMatchObject({ ok: false });
        expect(r.message).toContain('queda pendiente');
        expect(api.saveEntry).not.toHaveBeenCalled();
        expect(await getRetries()).toMatchObject([{ r: { doneKey: 'crunchyroll:GE00385472JAJP', episode: 1 }, attempts: 0 }]);

        // Antes de la espera no se reintenta.
        await retryPendingEpisodes();
        expect(api.saveEntry).not.toHaveBeenCalled();

        // AniList volvió.
        api.fetchMediaWithEpisodes.mockImplementation(byId);
        advance(3 * 60_000);
        await retryPendingEpisodes();
        expect(api.saveEntry).toHaveBeenCalledTimes(1);
        expect(api.saveEntry).toHaveBeenCalledWith('t', { mediaId: 195604, progress: 1, status: 'CURRENT' });
        expect(await getRetries()).toEqual([]);
        expect(await watch()).toMatchObject({ message: 'Este episodio ya estaba registrado.' });
        vi.restoreAllMocks();
      });
    }

    it('si AniList sigue caído, reintenta con espera creciente y después de 5 intentos avisa y lo deja', async () => {
      await autoFirst();
      api.fetchMediaWithEpisodes.mockRejectedValue(new AniListError('AniList tardó demasiado en responder.', 0, 'timeout'));
      await watch();
      for (let i = 1; i <= 4; i++) {
        advance(7 * 3600_000);
        await retryPendingEpisodes();
        expect(await getRetries()).toMatchObject([{ attempts: i }]);
      }
      advance(7 * 3600_000);
      await retryPendingEpisodes();
      expect(await getRetries()).toEqual([]);
      expect((await getEvents())[0]).toMatchObject({ result: 'needs-review', show: 'Black Clover' });
      expect((await getEvents())[0]!.message).toContain('5 intentos');
      expect(api.saveEntry).not.toHaveBeenCalled();
      vi.restoreAllMocks();
    });

    it('con la asociación manual a la secuela y el total desconocido, también espera', async () => {
      await setMapping(key, { mediaId: 195604, title: 'Black Clover 2nd Season', episodes: null, siteUrl: null, cover: null, manual: true });
      api.fetchMediaWithEpisodes.mockRejectedValue(new AniListError('AniList está limitando las consultas.', 429, 'rate-limit'));
      await watch();
      expect(api.saveEntry).not.toHaveBeenCalled();
      expect(await getRetries()).toHaveLength(1);
    });
  });

  it('una asociación elegida a mano se respeta aunque la temporada no sea segura', async () => {
    await setMapping(key, { mediaId: 97940, title: 'Black Clover', episodes: 170, siteUrl: null, cover: null, manual: true });
    const info = crunchyrollEpisodeInfo(blackCloverRelative1)!;
    api.fetchCrunchyrollEpisode.mockResolvedValue({ ...info, seasonNumber: 6, seasonTitle: 'Black Clover', airDate: null });
    api.fetchCrunchyrollSeasonStart.mockResolvedValue(1);
    await watch();
    expect(api.saveEntry).toHaveBeenCalledWith('t', { mediaId: 97940, progress: 1, status: 'CURRENT' });
  });
});

describe('revisión fix secuelas: los 6 ensayos del Revisor', () => {
  const crEp = (o: { series: string; seasonNumber: number; n: number; title: string; seasonTitle?: string | null }) => ({
    episodeId: `X${o.seasonNumber}-${o.n}`,
    kind: 'episode',
    seriesId: o.series.toUpperCase().replace(/\W/g, ''),
    seriesTitle: o.series,
    seasonId: `SEASON-${o.seasonNumber}`,
    seasonNumber: o.seasonNumber,
    seasonTitle: o.seasonTitle ?? null,
    episodeNumber: o.n,
    episodeTitle: o.title,
    durationMs: null,
    airDate: null,
  });
  const watchCr = (info: ReturnType<typeof crEp>) => {
    api.fetchCrunchyrollEpisode.mockResolvedValue(info);
    return handleWatched({ source: 'crunchyroll', episodeId: info.episodeId, fallback: null });
  };
  const withRelations = (m: Media, sequel: number | null, prequel: number | null): Media => ({
    ...m,
    relations: {
      edges: [
        ...(sequel ? [{ relationType: 'SEQUEL', node: { id: sequel, format: 'TV', type: 'ANIME' } }] : []),
        ...(prequel ? [{ relationType: 'PREQUEL', node: { id: prequel, format: 'TV', type: 'ANIME' } }] : []),
      ],
    },
  });

  beforeEach(() => {
    api.fetchCrunchyrollSeasonStart.mockResolvedValue(1);
  });

  it('1 · una sola temporada en AniList y Crunchyroll en "Season 2 ep 1": no marca la T1, pregunta', async () => {
    const t1: Media = { ...media(1001, 'Lonely Show', 12), streamingEpisodes: [] };
    api.searchAnime.mockResolvedValue([t1]);
    api.fetchMedia.mockResolvedValue(t1);
    api.fetchMediaWithEpisodes.mockResolvedValue(t1);
    const r = await watchCr(crEp({ series: 'Lonely Show', seasonNumber: 2, n: 1, title: 'A New Start' }));
    expect(r).toMatchObject({ ok: false, unmatched: { show: 'Lonely Show' } });
    expect(api.saveEntry).not.toHaveBeenCalled();
    expect(await getMapping('cr:LONELYSHOW|2')).toMatchObject({ mediaId: 1001, tentative: true });
  });

  it('2 · Black Clover "Season 3 ep 1" (temporada 7, inexistente en AniList): no marca la 2nd Season, pregunta', async () => {
    const all = Object.values(ANILIST_CHAINS).flat();
    const byId = async (id: number) => all.find((m) => m.id === id)!;
    api.searchAnime.mockResolvedValue([all.find((m) => m.id === 97940)]);
    api.fetchMedia.mockImplementation(byId);
    api.fetchMediaWithEpisodes.mockImplementation(byId);
    const r = await watchCr(crEp({ series: 'Black Clover', seasonNumber: 7, n: 1, title: 'A Brand New Arc', seasonTitle: 'Black Clover Season 3' }));
    expect(r).toMatchObject({ ok: false, unmatched: { show: 'Black Clover' } });
    expect(api.saveEntry).not.toHaveBeenCalled();
  });

  it('3 · asociación tentativa con AniList caído (429): no marca la T1, queda pendiente', async () => {
    const t1: Media = { ...media(3001, 'Short Show', 12), streamingEpisodes: [] };
    api.searchAnime.mockResolvedValue([t1]);
    api.fetchMedia.mockResolvedValue(t1);
    api.fetchMediaWithEpisodes.mockRejectedValue(new AniListError('AniList está limitando las consultas.', 429, 'rate-limit'));
    const r = await watchCr(crEp({ series: 'Short Show', seasonNumber: 2, n: 1, title: 'Next' }));
    expect(r.message).toContain('queda pendiente');
    expect(api.saveEntry).not.toHaveBeenCalled();
    expect(await getRetries()).toHaveLength(1);
  });

  it('4 · la asociación manual manda aunque el nombre de la temporada sea el de la T1', async () => {
    const s1: Media = withRelations({ ...media(4001, 'Manual Test', 12), streamingEpisodes: [] }, 4002, null);
    const s2: Media = withRelations({ ...media(4002, 'Manual Test Season 2', 12), streamingEpisodes: [] }, null, 4001);
    api.fetchMediaWithEpisodes.mockImplementation(async (id: number) => (id === 4001 ? s1 : s2));
    await setMapping('cr:MANUALTEST|2', { mediaId: 4002, title: 'Manual Test Season 2', episodes: 12, siteUrl: null, cover: null, manual: true });
    await watchCr(crEp({ series: 'Manual Test', seasonNumber: 2, n: 2, title: 'The Second Battle', seasonTitle: 'Manual Test' }));
    expect(api.saveEntry).toHaveBeenCalledWith('t', { mediaId: 4002, progress: 2, status: 'CURRENT' });
  });

  it('4b · con asociación manual, un número que pasa el total va a la secuela inmediata ya emitida', async () => {
    const s1: Media = withRelations({ ...media(4101, 'Overflow Show', 12), streamingEpisodes: [] }, 4102, null);
    const s2: Media = withRelations({ ...media(4102, 'Overflow Show Season 2', 12), streamingEpisodes: [] }, null, 4101);
    api.fetchMediaWithEpisodes.mockImplementation(async (id: number) => (id === 4101 ? s1 : s2));
    await setMapping('cr:OVERFLOWSHOW|1', { mediaId: 4101, title: 'Overflow Show', episodes: 12, siteUrl: null, cover: null, manual: true });
    await watchCr(crEp({ series: 'Overflow Show', seasonNumber: 1, n: 14, title: 'Fourteen' }));
    expect(api.saveEntry).toHaveBeenCalledWith('t', { mediaId: 4102, progress: 2, status: 'CURRENT' });
  });

  it('5 y 6 · S1 (12) → S2 anunciada: ni el corrido 13 ni el número 13 marcan la S2', async () => {
    const s1: Media = withRelations({ ...media(2001, 'Waiting Show', 12), streamingEpisodes: [] }, 2002, null);
    const s2: Media = withRelations(
      { ...media(2002, 'Waiting Show Season 2', null), status: 'NOT_YET_RELEASED', streamingEpisodes: [] },
      null,
      2001,
    );
    api.searchAnime.mockResolvedValue([s1]);
    api.fetchMedia.mockImplementation(async (id: number) => (id === 2001 ? s1 : s2));
    api.fetchMediaWithEpisodes.mockImplementation(async (id: number) => (id === 2001 ? s1 : s2));

    api.fetchCrunchyrollSeasonStart.mockResolvedValue(13);
    const absolute = await watchCr(crEp({ series: 'Waiting Show', seasonNumber: 2, n: 13, title: 'Recap' }));
    expect(absolute.ok).toBe(false);

    api.fetchCrunchyrollSeasonStart.mockResolvedValue(1);
    const byNumber = await watchCr(crEp({ series: 'Waiting Show', seasonNumber: 1, n: 13, title: 'Recap' }));
    expect(byNumber).toMatchObject({ ok: false });
    expect(byNumber.message).toContain('tiene 12 episodios');
    expect(api.saveEntry).not.toHaveBeenCalled();
  });

  it('menor · cuando el reintento de una serie "sin encontrar" sale bien, deja de figurar en el popup', async () => {
    const all = Object.values(ANILIST_CHAINS).flat();
    const byId = async (id: number) => all.find((m) => m.id === id)!;
    api.searchAnime.mockResolvedValue([all.find((m) => m.id === 97940)]);
    api.fetchMedia.mockImplementation(byId);
    api.fetchMediaWithEpisodes.mockImplementation(byId);
    const key = 'cr:GRE50KV36|6';
    await setMapping(key, { mediaId: -1, title: 'Black Clover', episodes: null, siteUrl: null, cover: null });
    await storage.putUnmatched(V, { key, source: 'crunchyroll', show: 'Black Clover', season: 6, maxEpisode: 1, doneKeys: ['crunchyroll:old'], at: 1 });
    api.fetchCrunchyrollEpisode.mockResolvedValue(crunchyrollEpisodeInfo(blackClover171));
    api.fetchCrunchyrollSeasonStart.mockResolvedValue(171);
    expect(await handleWatched({ source: 'crunchyroll', episodeId: 'GE00385472JAJP', fallback: null })).toMatchObject({ ok: true });
    expect(await getUnmatched()).toEqual([]);
  });

  describe('reprueba QA (B-SEC-2, B-SEC-3, B-SEC-4)', () => {
    const pair = (id: number, name: string, s2: Partial<Media>) => {
      const s1: Media = withRelations({ ...media(id, name, 12), streamingEpisodes: [] }, id + 1, null);
      const second: Media = withRelations({ ...media(id + 1, `${name} Season 2`, null), streamingEpisodes: [], ...s2 }, null, id);
      const byId = async (x: number) => (x === id ? s1 : second);
      api.searchAnime.mockResolvedValue([s1]);
      api.fetchMedia.mockImplementation(byId);
      api.fetchMediaWithEpisodes.mockImplementation(byId);
      return { s1, s2: second };
    };

    it('B-SEC-2 A · "Season 2 ep 1" con la S2 anunciada: no marca la S2, pregunta', async () => {
      pair(6001, 'Announced Show', { status: 'NOT_YET_RELEASED' });
      const r = await watchCr(crEp({ series: 'Announced Show', seasonNumber: 2, n: 1, title: 'Prologue' }));
      expect(r).toMatchObject({ ok: false, unmatched: { show: 'Announced Show' } });
      expect(api.saveEntry).not.toHaveBeenCalled();
      expect(await getMapping('cr:ANNOUNCEDSHOW|2')).toMatchObject({ mediaId: 6001, tentative: true });
    });

    it('B-SEC-2 B · asociada a la S1 con un seasonTitle igual al de la S2 anunciada: marca la S1, no salta', async () => {
      pair(6101, 'Title Show', { status: 'NOT_YET_RELEASED' });
      await setMapping('cr:TITLESHOW|1', { mediaId: 6101, title: 'Title Show', episodes: 12, siteUrl: null, cover: null });
      await watchCr(crEp({ series: 'Title Show', seasonNumber: 1, n: 1, title: 'Prologue', seasonTitle: 'Title Show Season 2' }));
      expect(api.saveEntry).toHaveBeenCalledTimes(1);
      expect(api.saveEntry).toHaveBeenCalledWith('t', { mediaId: 6101, progress: 1, status: 'CURRENT' });
    });

    it('B-SEC-2 C · S2 en emisión con el ep 11 dentro de 5 días: no marca el 11 (el 10 sí)', async () => {
      const airingAt = Math.floor(Date.now() / 1000) + 5 * 86_400;
      pair(6201, 'Airing Show', { status: 'RELEASING', nextAiringEpisode: { episode: 11, airingAt, timeUntilAiring: 5 * 86_400 } });
      const r = await watchCr(crEp({ series: 'Airing Show', seasonNumber: 2, n: 11, title: 'Eleven' }));
      expect(r).toMatchObject({ ok: false });
      expect(api.saveEntry).not.toHaveBeenCalled();
      await watchCr(crEp({ series: 'Airing Show', seasonNumber: 2, n: 10, title: 'Ten' }));
      expect(api.saveEntry).toHaveBeenCalledWith('t', { mediaId: 6202, progress: 10, status: 'CURRENT' });
    });

    it('B-SEC-3 · manual guardada sin total; AniList ya fijó 12 y sin secuela: el 14 pide revisión sin guardar', async () => {
      const m: Media = { ...media(6301, 'Grown Show', 12), streamingEpisodes: [] };
      api.fetchMediaWithEpisodes.mockResolvedValue(m);
      await setMapping('cr:GROWNSHOW|1', { mediaId: 6301, title: 'Grown Show', episodes: null, siteUrl: null, cover: null, manual: true });
      const r = await watchCr(crEp({ series: 'Grown Show', seasonNumber: 1, n: 14, title: 'Fourteen' }));
      expect(r).toMatchObject({ ok: false });
      expect(r.message).toContain('tiene 12 episodios');
      expect(api.saveEntry).not.toHaveBeenCalled();
      // Dentro del total sigue marcando, y el 12 la completa.
      await watchCr(crEp({ series: 'Grown Show', seasonNumber: 1, n: 12, title: 'Twelve' }));
      expect(api.saveEntry).toHaveBeenCalledWith('t', { mediaId: 6301, progress: 12, status: 'COMPLETED' });
    });

    it('B-SEC-4 A · recheck que encuentra la serie pero AniList da 429 al ubicar: al marcarse en el reintento deja el popup', async () => {
      const all = Object.values(ANILIST_CHAINS).flat();
      const byId = async (id: number) => all.find((m) => m.id === id)!;
      api.searchAnime.mockResolvedValue([all.find((m) => m.id === 97940)]);
      api.fetchMedia.mockImplementation(byId);
      api.fetchMediaWithEpisodes.mockRejectedValue(new AniListError('AniList está limitando las consultas.', 429, 'rate-limit'));
      const key = 'cr:GRE50KV36|6';
      await setMapping(key, { mediaId: -1, title: 'Black Clover', episodes: null, siteUrl: null, cover: null });
      await storage.putUnmatched(V, { key, source: 'crunchyroll', show: 'Black Clover', season: 6, maxEpisode: 1, doneKeys: ['crunchyroll:old'], at: 1 });
      api.fetchCrunchyrollEpisode.mockResolvedValue(crunchyrollEpisodeInfo(blackClover171));
      api.fetchCrunchyrollSeasonStart.mockResolvedValue(171);
      expect((await handleWatched({ source: 'crunchyroll', episodeId: 'GE00385472JAJP', fallback: null })).message).toContain('queda pendiente');
      expect(await getUnmatched()).toHaveLength(1);

      api.fetchMediaWithEpisodes.mockImplementation(byId);
      advance(3 * 60_000);
      await retryPendingEpisodes();
      expect(api.saveEntry).toHaveBeenCalledWith('t', { mediaId: 195604, progress: 1, status: 'CURRENT' });
      expect(await getUnmatched()).toEqual([]);
      vi.restoreAllMocks();
    });

    it('B-SEC-4 B · tentativa: un episodio sin evidencia queda en el popup y el siguiente con evidencia lo saca', async () => {
      const all = Object.values(ANILIST_CHAINS).flat();
      const byId = async (id: number) => all.find((m) => m.id === id)!;
      api.searchAnime.mockResolvedValue([all.find((m) => m.id === 97940)]);
      api.fetchMedia.mockImplementation(byId);
      api.fetchMediaWithEpisodes.mockImplementation(byId);
      const first = await watchCr(crEp({ series: 'Black Clover', seasonNumber: 6, n: 1, title: 'An Invented Title' }));
      expect(first).toMatchObject({ ok: false, unmatched: { show: 'Black Clover' } });
      expect(await getUnmatched()).toHaveLength(1);

      api.fetchCrunchyrollSeasonStart.mockResolvedValue(171);
      expect(await watchCr(crEp({ series: 'Black Clover', seasonNumber: 6, n: 172, title: 'Another Invented Title' }))).toMatchObject({ ok: true });
      expect(api.saveEntry).toHaveBeenCalledWith('t', { mediaId: 195604, progress: 2, status: 'CURRENT' });
      expect(await getUnmatched()).toEqual([]);
    });
  });

  describe('Revisor · B-SEC-1: los pendientes no se pierden si la sesión vence o se cierra durante el reintento', () => {
    const show: Media = { ...media(7001, 'Pending Show', 12), streamingEpisodes: [] };
    const pendingTwo = async () => {
      await setMapping('cr:PENDINGSHOW|1', { mediaId: 7001, title: 'Pending Show', episodes: 12, siteUrl: null, cover: null });
      api.fetchMediaWithEpisodes.mockRejectedValue(new AniListError('AniList está limitando las consultas.', 429, 'rate-limit'));
      await watchCr(crEp({ series: 'Pending Show', seasonNumber: 1, n: 3, title: 'Three' }));
      await watchCr(crEp({ series: 'Pending Show', seasonNumber: 1, n: 4, title: 'Four' }));
      expect(await getRetries()).toHaveLength(2);
      api.fetchMediaWithEpisodes.mockClear();
      advance(3 * 60_000);
    };
    const reconnectAndRetry = async () => {
      await setAuth({ token: 't2', expiresAt: Date.now() + 1e9, viewer: { id: 9, name: 'Agus', avatar: null }, sessionId: 'sess_test_2' });
      api.fetchMediaWithEpisodes.mockResolvedValue(show);
      await retryPendingEpisodes();
      expect(api.saveEntry).toHaveBeenCalledTimes(2);
      expect(api.saveEntry).toHaveBeenCalledWith('t2', { mediaId: 7001, progress: 3, status: 'CURRENT' });
      expect(api.saveEntry).toHaveBeenCalledWith('t2', { mediaId: 7001, progress: 4, status: 'CURRENT' });
      expect(await getRetries()).toEqual([]);
    };

    it('401: no guarda, no prueba el resto con el token rechazado y los conserva; al reconectar se marcan', async () => {
      await pendingTwo();
      api.fetchMediaWithEpisodes.mockRejectedValue(new AniListError('Unauthorized', 401, 'auth'));
      await retryPendingEpisodes();
      expect(api.fetchMediaWithEpisodes).toHaveBeenCalledTimes(1);
      expect(api.saveEntry).not.toHaveBeenCalled();
      expect(await storage.getAuth()).toBeNull();
      expect((await getRetries()).map((x) => x.r.episode)).toEqual([3, 4]);
      await reconnectAndRetry();
      vi.restoreAllMocks();
    });

    it('cerrar sesión en la web mientras se reintenta: los conserva y se marcan con un login nuevo', async () => {
      await pendingTwo();
      const { endSession } = await import('../lib/session.ts');
      api.fetchMediaWithEpisodes.mockImplementation(async () => {
        await endSession('app-logout', { sessionId: 'sess_test_1' });
        throw new AniListError('Se canceló la consulta.', 0, 'aborted');
      });
      await retryPendingEpisodes();
      expect(api.fetchMediaWithEpisodes).toHaveBeenCalledTimes(1);
      expect(api.saveEntry).not.toHaveBeenCalled();
      expect(await storage.getAuth()).toBeNull();
      expect(await getRetries()).toHaveLength(2);
      await reconnectAndRetry();
      vi.restoreAllMocks();
    });

    it('desconectar mientras se reintenta: los conserva y se marcan al reconectar', async () => {
      await pendingTwo();
      api.fetchMediaWithEpisodes.mockImplementation(async () => {
        await setAuth(undefined);
        throw new AniListError('Se canceló la consulta.', 0, 'aborted');
      });
      await retryPendingEpisodes();
      expect(api.fetchMediaWithEpisodes).toHaveBeenCalledTimes(1);
      expect(api.saveEntry).not.toHaveBeenCalled();
      expect(await getRetries()).toHaveLength(2);
      await reconnectAndRetry();
      vi.restoreAllMocks();
    });
  });
});

describe('elegir a mano un anime no encontrado', () => {
  const key = 'netflix:rompiendo el hielo|1';
  const ramparts = {
    id: 7,
    title: 'The Ramparts of Ice',
    subtitle: 'Kōri no Jōheki',
    format: 'TV',
    year: 2025,
    episodes: 12,
    cover: 'ice.jpg',
    siteUrl: 'https://anilist.co/anime/7',
  };

  beforeEach(() => {
    api.searchAnime.mockResolvedValue([]);
  });

  it('si no lo encuentra, ofrece buscarlo y guarda lo que viste mientras tanto', async () => {
    const first = await handleWatched(netflix('Rompiendo el hielo', 1));
    expect(first).toMatchObject({ ok: false, unmatched: { key, show: 'Rompiendo el hielo' } });
    expect(first.silent).toBeFalsy();

    const second = await handleWatched(netflix('Rompiendo el hielo', 2));
    expect(second.silent).toBe(true);
    expect(api.searchAnime).toHaveBeenCalledTimes(1);
    expect(await getUnmatched()).toMatchObject([
      { key, source: 'netflix', show: 'Rompiendo el hielo', season: 1, maxEpisode: 2, doneKeys: ['netflix:v2', 'netflix:v1'] },
    ]);
  });

  it('al elegirlo marca hasta el último ep visto y se acuerda para los próximos', async () => {
    await handleWatched(netflix('Rompiendo el hielo', 1));
    await handleWatched(netflix('Rompiendo el hielo', 2));

    const r = await pickAnime(key, ramparts);
    expect(r).toMatchObject({ ok: true, message: 'The Ramparts of Ice: ep 2 marcado como visto.' });
    expect(api.saveEntry).toHaveBeenCalledWith('t', { mediaId: 7, progress: 2, status: 'CURRENT' });
    expect(await getUnmatched()).toEqual([]);
    expect(await getMapping(key)).toMatchObject({ mediaId: 7, title: 'The Ramparts of Ice', episodes: 12 });
    expect((await getEvents())[0]).toMatchObject({ result: 'saved', episode: 2, mediaTitle: 'The Ramparts of Ice', show: 'Rompiendo el hielo' });

    expect(await handleWatched(netflix('Rompiendo el hielo', 1))).toMatchObject({ message: 'Este episodio ya estaba registrado.' });
    await handleWatched(netflix('Rompiendo el hielo', 3));
    expect(api.saveEntry).toHaveBeenLastCalledWith('t', { mediaId: 7, progress: 3, status: 'CURRENT' });
    expect(api.searchAnime).toHaveBeenCalledTimes(1);
  });

  it('no baja el progreso si ya ibas más adelante', async () => {
    await handleWatched(netflix('Rompiendo el hielo', 2));
    api.fetchListEntry.mockResolvedValue({ mediaId: 7, status: 'CURRENT', progress: 5 });
    expect(await pickAnime(key, ramparts)).toMatchObject({ ok: true, message: 'The Ramparts of Ice: ya tenías el ep 2 marcado.' });
    expect(api.saveEntry).not.toHaveBeenCalled();
    expect(await getUnmatched()).toEqual([]);
  });

  it('si el elegido tiene menos episodios de los que viste, no lo asocia', async () => {
    await handleWatched(netflix('Rompiendo el hielo', 2));
    const r = await pickAnime(key, { ...ramparts, episodes: 1 });
    expect(r.ok).toBe(false);
    expect(r.message).toContain('tiene 1 episodio');
    expect(api.saveEntry).not.toHaveBeenCalled();
    expect(await getMapping(key)).toMatchObject({ mediaId: -1 });
    expect(await getUnmatched()).toHaveLength(1);
  });

  it('"No es anime" la ignora para siempre y la saca de la lista', async () => {
    await handleWatched(netflix('Breaking Bad', 1));
    await dismissUnmatched('netflix:breaking bad|1');
    expect(await getUnmatched()).toEqual([]);
    expect((await handleWatched(netflix('Breaking Bad', 2))).silent).toBe(true);
    expect(await getUnmatched()).toEqual([]);
  });

  it('una serie que una versión anterior dio por "no es anime" se puede elegir una vez más', async () => {
    await setMapping(key, { mediaId: -1, title: 'Rompiendo el hielo', episodes: null, siteUrl: null, cover: null });
    const r = await handleWatched(netflix('Rompiendo el hielo', 4));
    expect(r).toMatchObject({ ok: false, unmatched: { key } });
    expect(r.silent).toBeFalsy();
    expect(api.searchAnime).not.toHaveBeenCalled();
    expect((await handleWatched(netflix('Rompiendo el hielo', 5))).silent).toBe(true);
    expect(await getUnmatched()).toMatchObject([{ key, maxEpisode: 5 }]);
  });

  it('busca en AniList y arma las opciones', async () => {
    api.searchAnime.mockResolvedValue([
      { ...media(7, 'Kōri no Jōheki', 12), title: { romaji: 'Kōri no Jōheki', english: 'The Ramparts of Ice', native: null, userPreferred: 'Kōri no Jōheki' } },
    ]);
    expect(await searchChoices('ramparts of ice')).toEqual([
      { id: 7, title: 'Kōri no Jōheki', subtitle: 'The Ramparts of Ice', format: 'TV', year: 2023, episodes: 12, cover: 'cover.jpg', siteUrl: 'https://anilist.co/anime/7' },
    ]);
    expect(api.searchAnime).toHaveBeenCalledWith('ramparts of ice', 't', 8);
  });
});

describe('revisión etapa 1', () => {
  it('M8 · un error temporal de AniList no se guarda como "no encontrado" y se reintenta', async () => {
    api.searchAnime.mockRejectedValueOnce(new Error('AniList está limitando las consultas'));
    const first = await handleWatched(netflix('Frieren', 1));
    expect(first).toMatchObject({ ok: false });
    expect(first.unmatched).toBeUndefined();
    expect(await getMapping('netflix:frieren|1')).toBeNull();
    expect(await getUnmatched()).toEqual([]);

    // Durante la espera no vuelve a buscar…
    expect((await handleWatched(netflix('Frieren', 2))).ok).toBe(false);
    expect(api.searchAnime).toHaveBeenCalledTimes(1);

    // …y pasada la espera, con AniList bien, lo encuentra y marca.
    const later = Date.now() + 2 * 60_000;
    vi.spyOn(Date, 'now').mockReturnValue(later);
    api.searchAnime.mockResolvedValue([media(1, 'Frieren', 28)]);
    expect(await handleWatched(netflix('Frieren', 3))).toMatchObject({ ok: true });
    expect(api.saveEntry).toHaveBeenCalledWith('t', { mediaId: 1, progress: 3, status: 'CURRENT' });
    vi.restoreAllMocks();
  });

  it('M11 · dos episodios a la vez no hacen retroceder el progreso y quedan los dos registros', async () => {
    api.searchAnime.mockResolvedValue([media(1, 'Frieren', 28)]);
    await setMapping('netflix:frieren|1', { mediaId: 1, title: 'Frieren', episodes: 28, siteUrl: null, cover: null });
    let progress = 0;
    api.fetchListEntry.mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 5));
      return { mediaId: 1, status: 'CURRENT', progress };
    });
    api.saveEntry.mockImplementation(async (_t: string, input: { progress: number }) => {
      await new Promise((r) => setTimeout(r, 5));
      progress = input.progress;
      return input;
    });
    // El 8 llega primero, el 7 inmediatamente después (otra pestaña).
    await Promise.all([handleWatched(netflix('Frieren', 8)), handleWatched(netflix('Frieren', 7))]);
    expect(progress).toBe(8);
    expect(api.saveEntry).toHaveBeenCalledTimes(1);
    expect((await getEvents()).map((e) => e.episode).sort()).toEqual([7, 8]);
  });

  it('M3 · el mismo episodio con dos cuentas se registra en cada una', async () => {
    api.searchAnime.mockResolvedValue([media(1, 'Frieren', 28)]);
    await handleWatched(netflix('Frieren', 4));
    await setAuth({ token: 't2', expiresAt: Date.now() + 1e9, viewer: { id: 10, name: 'Otra', avatar: null }, sessionId: 'sess_test_2' });
    expect(await handleWatched(netflix('Frieren', 4))).toMatchObject({ ok: true });
    expect(api.saveEntry).toHaveBeenLastCalledWith('t2', { mediaId: 1, progress: 4, status: 'CURRENT' });
    expect(await storage.getEvents(10)).toHaveLength(1);
    expect(await storage.getEvents(V)).toHaveLength(1);
  });

  it('A3 · si se cierra la sesión mientras se lee el progreso, no sale el guardado', async () => {
    await setMapping('netflix:frieren|1', { mediaId: 1, title: 'Frieren', episodes: 28, siteUrl: null, cover: null });
    api.fetchListEntry.mockImplementation(async () => {
      await setAuth(undefined); // cerraste sesión en la app justo ahora
      return null;
    });
    const r = await handleWatched(netflix('Frieren', 5));
    expect(r.silent).toBe(true);
    expect(api.saveEntry).not.toHaveBeenCalled();
  });

  it('A3 · si AniList rechaza el token, la extensión deja de usarlo', async () => {
    const { AniListError } = await import('@anime-tracker/core');
    await setMapping('netflix:frieren|1', { mediaId: 1, title: 'Frieren', episodes: 28, siteUrl: null, cover: null });
    api.fetchListEntry.mockRejectedValue(new AniListError('Invalid token', 401));
    expect((await handleWatched(netflix('Frieren', 6))).ok).toBe(false);
    expect(await storage.getAuth()).toBeNull();
  });
});
