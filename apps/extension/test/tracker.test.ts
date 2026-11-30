import type { Media } from '@anime-tracker/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';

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
}));

const { handleWatched, pickAnime, dismissUnmatched, searchChoices } = await import('../lib/tracker.ts');
const { getEvents, getMapping, getUnmatched, setAuth, setMapping } = await import('../lib/storage.ts');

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
  await setAuth({ token: 't', expiresAt: Date.now() + 1e9, viewer: { id: 9, name: 'Agus', avatar: null } });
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

  it('si AniList no responde, marca como antes', async () => {
    api.fetchMediaWithEpisodes.mockRejectedValue(new Error('429'));
    api.fetchCrunchyrollEpisode.mockResolvedValue(cr(5, 'Something'));
    await handleWatched({ source: 'crunchyroll', episodeId: 'G5', fallback: null });
    expect(api.saveEntry).toHaveBeenCalledWith('t', { mediaId: 10, progress: 5, status: 'CURRENT' });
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
