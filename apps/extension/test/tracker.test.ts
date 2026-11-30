import type { Media } from '@anime-tracker/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';

const api = vi.hoisted(() => ({
  searchAnime: vi.fn(),
  fetchMedia: vi.fn(),
  fetchListEntry: vi.fn(),
  saveEntry: vi.fn(),
  fetchCrunchyrollEpisode: vi.fn(),
}));

vi.mock('@anime-tracker/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@anime-tracker/core')>()),
  searchAnime: api.searchAnime,
  fetchMedia: api.fetchMedia,
  fetchListEntry: api.fetchListEntry,
  saveEntry: api.saveEntry,
}));
vi.mock('../lib/crunchyroll-api.ts', () => ({ fetchCrunchyrollEpisode: api.fetchCrunchyrollEpisode }));

const { handleWatched } = await import('../lib/tracker.ts');
const { getEvents, setAuth } = await import('../lib/storage.ts');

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
