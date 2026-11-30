import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addToPlanning,
  fetchGenreRows,
  fetchProfile,
  fetchRecommendationsFor,
  fetchSpanishVoices,
  resetAniListClientForTests,
} from '../src/index.ts';

const ok = (data: unknown) => new Response(JSON.stringify({ data }), { status: 200 });
const complexity = () =>
  new Response(JSON.stringify({ data: null, errors: [{ message: 'Max query complexity', status: 400 }] }), {
    status: 400,
  });

const raw = (id: number, extra: Record<string, unknown> = {}) => ({
  id,
  title: { romaji: `A${id}`, english: null, native: null, userPreferred: `A${id}` },
  format: 'TV',
  status: 'FINISHED',
  episodes: 12,
  seasonYear: 2020,
  coverImage: { extraLarge: null, large: null, color: null },
  bannerImage: null,
  siteUrl: null,
  nextAiringEpisode: null,
  genres: ['Action'],
  averageScore: 80,
  isAdult: false,
  externalLinks: [],
  relations: { edges: [] },
  ...extra,
});

let fetchMock: ReturnType<typeof vi.fn>;
const bodies = () => fetchMock.mock.calls.map((c) => JSON.parse((c[1] as RequestInit).body as string));

async function settle<T>(p: Promise<T>): Promise<T> {
  await vi.runAllTimersAsync();
  return p;
}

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

describe('fetchSpanishVoices', () => {
  it('devuelve los ids que tienen actores de voz en español', async () => {
    fetchMock.mockResolvedValueOnce(
      ok({
        Page: {
          media: [
            { id: 1, characters: { edges: [{ voiceActors: [] }, { voiceActors: [{ id: 9 }] }] } },
            { id: 2, characters: { edges: [{ voiceActors: [] }] } },
            { id: 3, characters: { edges: [] } },
          ],
        },
      }),
    );
    const result = await settle(fetchSpanishVoices('t', [1, 2, 3]));
    expect([...result]).toEqual([1]);
    expect(bodies()[0].variables.ids).toEqual([1, 2, 3]);
  });

  it('parte el pedido en dos si AniList dice que es muy complejo', async () => {
    fetchMock
      .mockResolvedValueOnce(complexity())
      .mockResolvedValueOnce(ok({ Page: { media: [{ id: 1, characters: { edges: [{ voiceActors: [{ id: 9 }] }] } }] } }))
      .mockResolvedValueOnce(ok({ Page: { media: [{ id: 2, characters: { edges: [{ voiceActors: [{ id: 8 }] }] } }] } }));
    const result = await settle(fetchSpanishVoices('t', [1, 2]));
    expect([...result].sort()).toEqual([1, 2]);
    expect(bodies().map((b) => b.variables.ids)).toEqual([[1, 2], [1], [2]]);
    // La complejidad de AniList depende de perPage, no de cuántos ids van: tiene que achicarse.
    expect(bodies().map((b) => b.variables.perPage)).toEqual([2, 1, 1]);
  });

  it('sin ids no hace pedidos', async () => {
    const result = await settle(fetchSpanishVoices('t', []));
    expect(result.size).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('fetchGenreRows', () => {
  it('arma un solo pedido con un alias por género', async () => {
    fetchMock.mockResolvedValueOnce(ok({ g0: { media: [raw(1)] }, g1: { media: [raw(2), raw(3)] } }));
    const rows = await settle(fetchGenreRows('t', ['Action', 'Drama']));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [{ query, variables }] = bodies();
    expect(query).toContain('g0:');
    expect(query).toContain('g1:');
    expect(variables).toMatchObject({ g0: 'Action', g1: 'Drama' });
    expect(rows.Action!.map((m) => m.id)).toEqual([1]);
    expect(rows.Drama!.map((m) => m.id)).toEqual([2, 3]);
    expect(rows.Drama![0]).toMatchObject({ genres: ['Action'], averageScore: 80, isAdult: false, hasSpanishVoices: false });
  });

  it('si AniList dice que es muy complejo, pide de a un género', async () => {
    fetchMock
      .mockResolvedValueOnce(complexity())
      .mockResolvedValueOnce(ok({ g0: { media: [raw(1)] } }))
      .mockResolvedValueOnce(ok({ g0: { media: [raw(2)] } }));
    const rows = await settle(fetchGenreRows('t', ['Action', 'Drama']));
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(bodies()[2].variables).toMatchObject({ g0: 'Drama' });
    expect(rows).toEqual({ Action: [expect.objectContaining({ id: 1 })], Drama: [expect.objectContaining({ id: 2 })] });
  });

  it('pide 30 por género, sin adultos y solo TV, TV corta, ONA y película', async () => {
    fetchMock.mockResolvedValueOnce(ok({ g0: { media: [] } }));
    await settle(fetchGenreRows('t', ['Action']));
    const { query } = bodies()[0];
    expect(query).toContain('perPage: 30');
    expect(query).toContain('isAdult: false');
    expect(query).toMatch(/format_in: \[TV, TV_SHORT, ONA, MOVIE\]/);
  });

  it('sin géneros no hace pedidos', async () => {
    expect(await settle(fetchGenreRows('t', []))).toEqual({});
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('fetchRecommendationsFor', () => {
  it('aplana las recomendaciones de cada favorito y saltea las vacías', async () => {
    fetchMock.mockResolvedValueOnce(
      ok({
        Page: {
          media: [
            {
              id: 10,
              recommendations: {
                nodes: [
                  { rating: 40, mediaRecommendation: raw(1) },
                  { rating: 5, mediaRecommendation: null },
                ],
              },
            },
            { id: 11, recommendations: { nodes: [{ rating: 12, mediaRecommendation: raw(2) }] } },
          ],
        },
      }),
    );
    const recs = await settle(fetchRecommendationsFor('t', [10, 11]));
    expect(recs.map((r) => [r.sourceId, r.rating, r.media.id])).toEqual([
      [10, 40, 1],
      [11, 12, 2],
    ]);
    expect(bodies()[0].variables.ids).toEqual([10, 11]);
  });

  it('con un solo favorito y todavía muy complejo, pide menos recomendaciones', async () => {
    fetchMock
      .mockResolvedValueOnce(complexity())
      .mockResolvedValueOnce(ok({ Page: { media: [{ id: 10, recommendations: { nodes: [{ rating: 3, mediaRecommendation: raw(1) }] } }] } }));
    const recs = await settle(fetchRecommendationsFor('t', [10]));
    expect(bodies().map((b) => b.variables.recPerPage)).toEqual([10, 5]);
    expect(recs).toHaveLength(1);
  });

  it('parte el pedido si AniList dice que es muy complejo', async () => {
    fetchMock
      .mockResolvedValueOnce(complexity())
      .mockResolvedValueOnce(ok({ Page: { media: [{ id: 10, recommendations: { nodes: [] } }] } }))
      .mockResolvedValueOnce(ok({ Page: { media: [{ id: 11, recommendations: { nodes: [] } }] } }));
    await settle(fetchRecommendationsFor('t', [10, 11]));
    expect(bodies().map((b) => b.variables.ids)).toEqual([[10, 11], [10], [11]]);
    expect(bodies().map((b) => b.variables.perPage)).toEqual([2, 1, 1]);
  });
});

describe('fetchProfile', () => {
  it('trae toda la lista con puntaje sobre 100 y normaliza el anime', async () => {
    fetchMock.mockResolvedValueOnce(
      ok({
        MediaListCollection: {
          lists: [
            { entries: [{ mediaId: 1, status: 'COMPLETED', progress: 12, score: 85, updatedAt: 100, media: raw(1, { genres: null }) }] },
            { entries: [{ mediaId: 2, status: 'PLANNING', progress: 0, score: 0, updatedAt: 200, media: raw(2) }] },
          ],
        },
      }),
    );
    const entries = await settle(fetchProfile('t', 7));
    const [{ query, variables }] = bodies();
    expect(query).toContain('POINT_100');
    expect(query).not.toContain('status_in');
    expect(variables).toEqual({ userId: 7 });
    expect(entries.map((e) => [e.mediaId, e.status, e.score, e.updatedAt])).toEqual([
      [1, 'COMPLETED', 85, 100],
      [2, 'PLANNING', 0, 200],
    ]);
    expect(entries[0]!.media.genres).toEqual([]);
  });
});

describe('addToPlanning', () => {
  it('guarda el anime como PLANNING con progreso 0', async () => {
    fetchMock.mockResolvedValueOnce(ok({ SaveMediaListEntry: { mediaId: 5, status: 'PLANNING', progress: 0 } }));
    const saved = await settle(addToPlanning('t', 5));
    expect(bodies()[0].variables).toEqual({ mediaId: 5, status: 'PLANNING', progress: 0 });
    expect(saved).toEqual({ mediaId: 5, status: 'PLANNING', progress: 0 });
  });
});
