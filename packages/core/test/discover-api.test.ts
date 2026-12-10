import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  abortAniListRequests,
  fetchAiredSince,
  fetchAiringSchedules,
  fetchDiscoverHome,
  fetchMediaDetail,
  fetchSeasonChain,
  resetAniListClientForTests,
  searchMedia,
} from '../src/index.ts';

const ok = (data: unknown) => new Response(JSON.stringify({ data }), { status: 200 });
let fetchMock: ReturnType<typeof vi.fn>;
const bodies = () => fetchMock.mock.calls.map((c) => JSON.parse((c[1] as RequestInit).body as string));
const headers = () => fetchMock.mock.calls.map((c) => (c[1] as RequestInit).headers as Record<string, string>);

async function settle<T>(p: Promise<T>): Promise<T> {
  await vi.runAllTimersAsync();
  return p;
}

const title = (s: string) => ({ romaji: s, english: null, native: null, userPreferred: s });
const card = (id: number, extra: Record<string, unknown> = {}) => ({
  id,
  title: title(`A${id}`),
  format: 'TV',
  status: 'RELEASING',
  episodes: 12,
  season: 'FALL',
  seasonYear: 2026,
  coverImage: { extraLarge: null, large: 'c.jpg', color: null },
  averageScore: 80,
  genres: ['Action'],
  isAdult: false,
  siteUrl: `https://anilist.co/anime/${id}`,
  nextAiringEpisode: null,
  mediaListEntry: null,
  ...extra,
});
const rnode = (id: number, format = 'TV') => ({
  id,
  type: 'ANIME',
  format,
  title: title(`S${id}`),
  season: null,
  seasonYear: 2000 + id,
  status: 'FINISHED',
  episodes: 12,
  coverImage: { large: null },
  siteUrl: null,
  mediaListEntry: null,
});
const airing = (id: number, mediaId: number, extra: Record<string, unknown> = {}) => ({
  id,
  episode: 1,
  airingAt: 1_800_000_000 + id,
  media: { id: mediaId, title: title(`A${mediaId}`), format: 'TV', isAdult: false, coverImage: null, siteUrl: null, mediaListEntry: null, externalLinks: [], ...extra },
});

beforeEach(() => {
  resetAniListClientForTests();
  vi.useFakeTimers();
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('searchMedia', () => {
  it('con menos de 2 letras no consulta', async () => {
    expect(await searchMedia(' a ')).toEqual({ items: [], hasNextPage: false });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('pide 20 sin adultos, con filtros, y descarta un adulto que se cuele', async () => {
    fetchMock.mockResolvedValueOnce(ok({ Page: { pageInfo: { hasNextPage: true }, media: [card(1), card(2, { isAdult: true })] } }));
    const r = await settle(searchMedia('frieren', { format: 'TV', status: 'RELEASING' }, 'tok'));
    expect(r.items.map((m) => m.id)).toEqual([1]);
    expect(r.hasNextPage).toBe(true);
    expect(bodies()[0]!.variables).toEqual({ search: 'frieren', page: 1, perPage: 20, format_in: ['TV', 'TV_SHORT'], status: 'RELEASING' });
    expect(bodies()[0]!.query).toContain('isAdult: false');
    expect(bodies()[0]!.query).toContain('extraLarge');
    expect(headers()[0]!.Authorization).toBe('Bearer tok');
  });
});

describe('fetchDiscoverHome', () => {
  it('temporada actual y tendencias en una sola consulta', async () => {
    fetchMock.mockResolvedValueOnce(ok({ seasonal: { media: [card(1)] }, trending: { media: [card(2), card(3, { isAdult: true })] } }));
    const r = await settle(fetchDiscoverHome(null, { now: new Date('2026-12-03T12:00:00Z') }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(bodies()[0]!.variables).toEqual({ season: 'FALL', seasonYear: 2026, perPage: 20 });
    expect(r).toMatchObject({ season: { season: 'FALL', year: 2026 }, seasonal: [{ id: 1 }], trending: [{ id: 2 }] });
    expect(r.trending).toHaveLength(1);
  });
});

describe('fetchMediaDetail', () => {
  it('sanea la sinopsis, arma el tráiler y descarta links no https', async () => {
    fetchMock.mockResolvedValueOnce(
      ok({
        Media: {
          ...card(10, { mediaListEntry: { status: 'CURRENT', progress: 3 } }),
          type: 'ANIME',
          bannerImage: 'b.jpg',
          description: 'Hola<br><script>x</script><i onclick="y">mundo</i>',
          studios: { nodes: [{ name: 'Madhouse' }] },
          trailer: { id: 'abc123XYZ', site: 'youtube' },
          externalLinks: [
            { site: 'Crunchyroll', url: 'https://www.crunchyroll.com/x', type: 'STREAMING', language: null, notes: null, isDisabled: false, color: null, icon: null },
            { site: 'Raro', url: 'javascript:alert(1)', type: 'INFO' },
          ],
          relations: { edges: [{ relationType: 'SEQUEL', node: rnode(11) }] },
          recommendations: { nodes: [{ mediaRecommendation: card(20) }, { mediaRecommendation: null }, { mediaRecommendation: card(21, { isAdult: true }) }] },
        },
      }),
    );
    const d = await settle(fetchMediaDetail(10, 'tok'));
    expect(d.synopsis).toBe('Hola<br><i>mundo</i>');
    expect(d.trailerUrl).toBe('https://www.youtube.com/watch?v=abc123XYZ');
    expect(d.externalLinks.map((l) => l.site)).toEqual(['Crunchyroll']);
    expect(d.externalLinks[0]!.type).toBe('STREAMING');
    expect(d.studios).toEqual(['Madhouse']);
    expect(d.recommendations.map((r) => r.id)).toEqual([20]);
    expect(d.mediaListEntry).toEqual({ status: 'CURRENT', progress: 3 });
    expect(bodies()[0]!.query).toContain('description(asHtml: true)');
  });

  it('solo deja imágenes https (portada, banner, relaciones y recomendaciones)', async () => {
    fetchMock.mockResolvedValueOnce(
      ok({
        Media: {
          ...card(10, { coverImage: { extraLarge: 'javascript:alert(1)', large: 'https://s4.anilist.co/c.jpg', color: '#fff' } }),
          type: 'ANIME',
          bannerImage: 'http://x/b.jpg',
          relations: { edges: [{ relationType: 'SIDE_STORY', node: { ...rnode(11), coverImage: { large: 'data:image/png;base64,AA' } } }] },
          recommendations: { nodes: [{ mediaRecommendation: card(20, { coverImage: { extraLarge: 'https://s4.anilist.co/r.jpg', large: null, color: null } }) }] },
        },
      }),
    );
    const d = await settle(fetchMediaDetail(10));
    expect(d.coverImage).toEqual({ extraLarge: null, large: 'https://s4.anilist.co/c.jpg', color: '#fff' });
    expect(d.bannerImage).toBeNull();
    expect(d.relations[0]!.node.coverImage?.large).toBeNull();
    expect(d.recommendations[0]!.coverImage.extraLarge).toBe('https://s4.anilist.co/r.jpg');
  });

  it('un tráiler que no es de YouTube no se ofrece', async () => {
    fetchMock.mockResolvedValueOnce(ok({ Media: { ...card(1), trailer: { id: 'x', site: 'dailymotion' } } }));
    expect((await settle(fetchMediaDetail(1))).trailerUrl).toBeNull();
  });
});

describe('fetchSeasonChain', () => {
  it('resuelve los extremos con UNA consulta extra', async () => {
    fetchMock
      .mockResolvedValueOnce(ok({ Media: { ...card(3), type: 'ANIME', relations: { edges: [{ relationType: 'PREQUEL', node: rnode(2) }] } } }))
      .mockResolvedValueOnce(
        ok({ Page: { media: [{ ...rnode(2), relations: { edges: [{ relationType: 'PREQUEL', node: rnode(1) }, { relationType: 'SEQUEL', node: rnode(3) }] } }] } }),
      );
    const detail = await settle(fetchMediaDetail(3));
    const chain = await settle(fetchSeasonChain(detail));
    expect(chain.items.map((n) => n.id)).toEqual([1, 2, 3]);
    expect(chain.currentIndex).toBe(2);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(bodies()[1]!.variables).toEqual({ ids: [2], perPage: 1 });
  });

  it('sin extremos pendientes no consulta', async () => {
    fetchMock.mockResolvedValueOnce(ok({ Media: { ...card(5), type: 'ANIME', relations: { edges: [] } } }));
    const detail = await settle(fetchMediaDetail(5));
    await settle(fetchSeasonChain(detail));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('fetchAiringSchedules', () => {
  it('"Toda la temporada": pagina de a 50, filtra adultos y videoclips', async () => {
    fetchMock
      .mockResolvedValueOnce(ok({ Page: { pageInfo: { hasNextPage: true }, airingSchedules: [airing(1, 1), airing(2, 2, { isAdult: true })] } }))
      .mockResolvedValueOnce(ok({ Page: { pageInfo: { hasNextPage: false }, airingSchedules: [airing(3, 3, { format: 'MUSIC' }), airing(4, 4)] } }));
    const r = await settle(fetchAiringSchedules({ from: 100, to: 200 }));
    expect(r.items.map((i) => i.id)).toEqual([1, 4]);
    expect(r.truncated).toBe(false);
    expect(bodies().map((b) => b.variables.page)).toEqual([1, 2]);
    expect(bodies()[0]!.variables).toMatchObject({ from: 100, to: 200, perPage: 50 });
  });

  it('la portada de una emisión solo si es https', async () => {
    fetchMock.mockResolvedValueOnce(
      ok({
        Page: {
          pageInfo: { hasNextPage: false },
          airingSchedules: [airing(1, 1, { coverImage: { large: 'javascript:x', color: '#000' } }), airing(2, 2, { coverImage: { large: 'https://s4.anilist.co/a.jpg', color: null } })],
        },
      }),
    );
    const r = await settle(fetchAiringSchedules({ from: 0, to: 1 }));
    expect(r.items.map((i) => i.media.coverImage)).toEqual([
      { large: null, color: '#000' },
      { large: 'https://s4.anilist.co/a.jpg', color: null },
    ]);
  });

  it('avisa si se cortó por el tope de páginas', async () => {
    fetchMock.mockImplementation(async () => ok({ Page: { pageInfo: { hasNextPage: true }, airingSchedules: [airing(1, 1)] } }));
    const r = await settle(fetchAiringSchedules({ from: 0, to: 1, maxPages: 2 }));
    expect(r.truncated).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('normaliza streamingEpisodes, bannerImage y portada solo desde hosts permitidos y rechaza evil.example', async () => {
    fetchMock.mockResolvedValueOnce(
      ok({
        Page: {
          pageInfo: { hasNextPage: false },
          airingSchedules: [
            airing(1, 50, {
              episodes: 12,
              coverImage: { large: 'https://s4.anilist.co/cover.jpg', color: '#000' },
              bannerImage: 'https://s4.anilist.co/banner.jpg',
              description: '<b>Historia</b><script>alert(1)</script><br>Corta',
              genres: ['Action', 'Fantasy'],
              averageScore: 86,
              studios: { nodes: [{ name: 'MAPPA' }] },
              streamingEpisodes: [
                { title: 'Episode 1', thumbnail: 'https://img1.ak.crunchyroll.com/ep1.jpg', url: 'https://www.crunchyroll.com/watch/1', site: 'Crunchyroll' },
                { title: 'Episode 2', thumbnail: 'https://evil.example/tracker.png', url: 'https://evil.example/2', site: 'Crunchyroll' },
                { title: 'Episode 3', thumbnail: 'https://user:pass@img1.ak.crunchyroll.com/ep3.jpg', url: 'https://img1.ak.crunchyroll.com:8443/ep3', site: 'Crunchyroll' },
                // VRV ya no existe: sus miniaturas no se aceptan.
                { title: 'Episode 4', thumbnail: 'https://static.vrv.co/ep4.jpg', url: 'https://vrv.co/watch/4', site: 'VRV' },
              ],
            }),
            airing(2, 51, {
              coverImage: { large: 'https://evil.example/cover.png', color: null },
              bannerImage: 'https://evil.example/banner.png',
            }),
          ],
        },
      }),
    );
    const r = await settle(fetchAiringSchedules({ from: 0, to: 1 }));
    const querySent = bodies()[0]!.query as string;
    expect(querySent).not.toContain('extraLarge');
    expect(r.items[0]!.media).toMatchObject({
      episodes: 12,
      coverImage: { large: 'https://s4.anilist.co/cover.jpg', color: '#000' },
      bannerImage: 'https://s4.anilist.co/banner.jpg',
      synopsis: '<b>Historia</b><br>Corta',
      genres: ['Action', 'Fantasy'],
      averageScore: 86,
      studios: ['MAPPA'],
      streamingEpisodes: [
        { title: 'Episode 1', thumbnail: 'https://img1.ak.crunchyroll.com/ep1.jpg', url: 'https://www.crunchyroll.com/watch/1', site: 'Crunchyroll' },
        { title: 'Episode 2', thumbnail: null, url: null, site: 'Crunchyroll' },
        { title: 'Episode 3', thumbnail: null, url: null, site: 'Crunchyroll' },
        { title: 'Episode 4', thumbnail: null, url: null, site: 'VRV' },
      ],
    });
    expect(r.items[1]!.media.coverImage).toEqual({ large: null, color: null });
    expect(r.items[1]!.media.bannerImage).toBeNull();
  });

  it('"Lo que sigo" con lista vacía no consulta', async () => {
    expect(await fetchAiringSchedules({ from: 0, to: 1, mediaIds: [] })).toEqual({ items: [], truncated: false });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('fetchAiredSince (avisos y Novedades)', () => {
  it('UNA consulta con los animes que sigo y el rango en segundos', async () => {
    fetchMock.mockResolvedValueOnce(ok({ Page: { pageInfo: { hasNextPage: true }, airingSchedules: [airing(1, 7)] } }));
    const since = Date.parse('2026-12-10T10:00:00Z');
    const now = Date.parse('2026-12-10T10:30:00Z');
    const items = await settle(fetchAiredSince([7, 8], since, now, 'tok'));
    expect(items.map((i) => i.id)).toEqual([1]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(bodies()[0]!.variables).toMatchObject({ mediaIds: [7, 8], from: since / 1000, to: now / 1000 + 1, page: 1 });
  });

  it('sin animes o sin tiempo transcurrido no consulta', async () => {
    expect(await fetchAiredSince([], 0, 10)).toEqual([]);
    expect(await fetchAiredSince([1], 10, 10)).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('todo pasa por la cola existente', () => {
  it('respeta el turno de 2,1 s y se cancela con la sesión', async () => {
    const times: number[] = [];
    fetchMock.mockImplementation(async () => {
      times.push(Date.now());
      return ok({ Page: { pageInfo: { hasNextPage: false }, media: [], airingSchedules: [] }, seasonal: { media: [] }, trending: { media: [] } });
    });
    const all = Promise.all([searchMedia('aa', {}, 'tok'), fetchDiscoverHome('tok'), fetchAiringSchedules({ from: 0, to: 1 }, 'tok')]);
    await vi.advanceTimersByTimeAsync(10_000);
    await all;
    expect(times[1]! - times[0]!).toBeGreaterThanOrEqual(2100);
    expect(times[2]! - times[1]!).toBeGreaterThanOrEqual(2100);

    const pending = searchMedia('bb', {}, 'tok');
    abortAniListRequests('tok');
    await expect(pending).rejects.toMatchObject({ code: 'aborted' });
  });
});
