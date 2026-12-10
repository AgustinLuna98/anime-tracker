import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AniListError,
  FIRST_ACTIVITY_QUERY,
  LIFETIME_STATS_QUERY,
  SUMMARY_CURSOR_MAX_IDS,
  SUMMARY_ENTRIES_QUERY,
  SUMMARY_MEDIA_QUERY,
  YEAR_ACTIVITIES_QUERY,
  fetchFirstActivityAt,
  fetchLifetimeStats,
  fetchSummaryMedia,
  fetchYearEntries,
  mergeYearActivities,
  readYearActivities,
  refreshCursor,
  resetAniListClientForTests,
  yearBounds,
  type YearActivity,
} from '../src/index.ts';

/*
 * Consultas del resumen con AniList simulado (sin red). El servidor falso aplica los mismos
 * filtros que AniList: createdAt_greater/lesser estrictos, id_not_in, orden por id, de a perPage.
 */

const ar = (y: number, m: number, d: number, h = 12, min = 0) => Date.UTC(y, m - 1, d, h + 3, min) / 1000;
const NOW = ar(2026, 12, 9) * 1000;
const COVER = 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx1.jpg';

const ok = (data: unknown) => new Response(JSON.stringify({ data }), { status: 200 });

let fetchMock: ReturnType<typeof vi.fn>;
interface Body {
  query: string;
  variables: Record<string, unknown>;
}
const bodies = (): Body[] => fetchMock.mock.calls.map((c) => JSON.parse((c[1] as RequestInit).body as string) as Body);

async function settle<T>(p: Promise<T>): Promise<T> {
  await vi.runAllTimersAsync();
  return p;
}

interface RawActivity {
  id: number;
  status: string;
  progress: string | null;
  createdAt: number;
  media: { id: number; episodes: number | null; duration: number | null; format?: unknown };
}

const raw = (id: number, createdAt: number, extra: Partial<RawActivity> = {}): RawActivity => ({
  id,
  status: 'watched episode',
  progress: String(id),
  createdAt,
  media: { id: 100 + (id % 5), episodes: 12, duration: 24, format: 'TV' },
  ...extra,
});

/** AniList falso para Page.activities. */
function serveActivities(all: RawActivity[]) {
  fetchMock.mockImplementation(async (_url: string, init: RequestInit) => {
    const { variables } = JSON.parse(init.body as string) as Body;
    const { from, to, skip, perPage } = variables as { from: number; to: number; skip?: number[]; perPage: number };
    const page = all
      .filter((a) => a.createdAt > from && a.createdAt < to && !(skip ?? []).includes(a.id))
      .sort((a, b) => a.id - b.id)
      .slice(0, perPage);
    return ok({ Page: { activities: page } });
  });
}

beforeEach(() => {
  resetAniListClientForTests();
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('readYearActivities', () => {
  it('pide la actividad de lista del año en hora de Argentina, de a 50, siempre la página 1', async () => {
    serveActivities([raw(1, ar(2026, 3, 1))]);
    const result = await settle(readYearActivities('tok', 7, 2026, { now: NOW }));
    const { start, end } = yearBounds(2026);
    expect(start).toBe(ar(2026, 1, 1, 0));
    expect(end).toBe(ar(2027, 1, 1, 0));
    expect(bodies()[0]!.variables).toEqual({ userId: 7, from: start - 1, to: end, perPage: 50 });
    for (const field of ['page: 1', 'type: ANIME_LIST', 'createdAt_greater: $from', 'createdAt_lesser: $to', 'id_not_in: $skip', 'sort: ID', '... on ListActivity', 'media { id episodes duration format }']) {
      expect(YEAR_ACTIVITIES_QUERY).toContain(field);
    }
    expect(result).toEqual({
      activities: [{ id: 1, mediaId: 101, status: 'watched episode', progress: '1', createdAt: ar(2026, 3, 1), episodes: 12, duration: 24, format: 'TV' }],
      cursor: { at: ar(2026, 3, 1), ids: [1] },
      done: true,
      requests: 1,
    });
  });

  it('avanza por createdAt sin perder ni repetir actividades del mismo segundo', async () => {
    // 120 actividades; de a 3 comparten segundo (como una importación).
    const all = Array.from({ length: 120 }, (_, i) => raw(i + 1, ar(2026, 2, 1) + Math.floor(i / 3) * 60));
    serveActivities(all);
    const pages: number[] = [];
    const result = await settle(readYearActivities('tok', 7, 2026, { now: NOW, onPage: (p) => pages.push(p.activities.length) }));
    expect(result.done).toBe(true);
    expect(result.activities.map((a) => a.id)).toEqual(all.map((a) => a.id));
    expect(pages).toEqual([50, 50, 20]);
    // La segunda página saltea los ids ya leídos del último segundo de la primera.
    const second = bodies()[1]!.variables;
    expect(second.from).toBe(all[49]!.createdAt - 1);
    expect(second.skip).toEqual([49, 50]);
  });

  it('con tope de pedidos queda a medias y sigue desde el cursor, con barra de progreso', async () => {
    const all = Array.from({ length: 160 }, (_, i) => raw(i + 1, ar(2026, 1, 2) + i * 86_400));
    serveActivities(all);
    const progress: number[] = [];
    const first = await settle(readYearActivities('tok', 7, 2026, { now: NOW, maxRequests: 2, onPage: (p) => progress.push(p.progress) }));
    expect(first).toMatchObject({ done: false, requests: 2 });
    expect(first.activities).toHaveLength(100);
    expect(progress[0]! > 0 && progress[0]! < progress[1]! && progress[1]! < 1).toBe(true);

    fetchMock.mockClear();
    const rest = await settle(readYearActivities('tok', 7, 2026, { now: NOW, cursor: first.cursor }));
    expect(rest.done).toBe(true);
    expect([...first.activities, ...rest.activities].map((a) => a.id)).toEqual(all.map((a) => a.id));
    expect(bodies()[0]!.variables.skip).toEqual([100]);
  });

  it('maxRequests raro usa el tope de siempre (40)', async () => {
    serveActivities(Array.from({ length: 2100 }, (_, i) => raw(i + 1, ar(2026, 1, 2) + i * 600)));
    for (const maxRequests of [Number.NaN, 0, -1, 1.5]) {
      fetchMock.mockClear();
      const r = await settle(readYearActivities('tok', 7, 2026, { now: NOW, maxRequests }));
      expect(r.requests).toBe(40);
    }
  });

  it('maxRequests mayor que 40 no pasa el tope', async () => {
    serveActivities(Array.from({ length: 2100 }, (_, i) => raw(i + 1, ar(2026, 1, 2) + i * 600)));
    const r = await settle(readYearActivities('tok', 7, 2026, { now: NOW, maxRequests: 1000 }));
    expect(r).toMatchObject({ requests: 40, done: false });
    expect(fetchMock).toHaveBeenCalledTimes(40);
  });

  it('los ids del cursor no pasan de 500 aunque haya más en el mismo segundo, sin ciclos ni repetidos', async () => {
    const S = ar(2026, 5, 1);
    const all = [...Array.from({ length: 600 }, (_, i) => raw(i + 1, S)), ...Array.from({ length: 10 }, (_, i) => raw(1000 + i, S + 60 + i))];
    serveActivities(all);
    const r = await settle(readYearActivities('tok', 7, 2026, { now: NOW }));
    expect(r.done).toBe(true);
    for (const b of bodies()) expect(((b.variables.skip as number[] | undefined) ?? []).length).toBeLessThanOrEqual(SUMMARY_CURSOR_MAX_IDS);
    const ids = r.activities.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    // Del segundo repleto se leen 550 (10 páginas + 1); lo posterior, entero.
    expect(ids.filter((id) => id < 1000)).toHaveLength(550);
    expect(ids.filter((id) => id >= 1000)).toEqual(Array.from({ length: 10 }, (_, i) => 1000 + i));
    expect(r.requests).toBe(12);
    expect(r.cursor!.ids.length).toBeLessThanOrEqual(SUMMARY_CURSOR_MAX_IDS);
  });

  it('si el salto de segundo cae en el último segundo del año, termina en vez de quedar a medias', async () => {
    // >550 en 31/12 23:59:59 y el tope justo en la página del salto: antes quedaba un cursor
    // { at: end } con done: false, que al reanudar se descartaba y se releía el año de cero.
    const { end } = yearBounds(2026);
    serveActivities(Array.from({ length: 600 }, (_, i) => raw(i + 1, end - 1)));
    const r = await settle(readYearActivities('tok', 7, 2026, { now: NOW, maxRequests: 11 }));
    expect(r).toMatchObject({ done: true, requests: 11, cursor: { at: end, ids: [] } });
    expect(r.activities).toHaveLength(550);
  });

  it('descarta actividades rotas: ids no enteros positivos, fechas fuera del año, estados vacíos', async () => {
    serveActivities([
      raw(1, ar(2026, 3, 1)),
      raw(2, ar(2026, 3, 2), { media: { id: -3, episodes: 12, duration: 24 } }),
      { ...raw(3, ar(2026, 3, 3)), id: 1.5 },
      raw(4, ar(2026, 3, 4), { status: '' }),
      raw(5, ar(2026, 3, 5), { media: { id: 9, episodes: -2, duration: 99999, format: 'movie<script>' } }),
      raw(6, ar(2026, 3, 6), { media: { id: 10, episodes: null, duration: 110, format: 'MOVIE' } }),
      raw(7, ar(2026, 3, 7), { media: { id: 11, episodes: 1, duration: 30, format: 42 } }),
    ]);
    const r = await settle(readYearActivities('tok', 7, 2026, { now: NOW }));
    expect(r.activities.map((a) => [a.id, a.mediaId, a.episodes, a.duration, a.format])).toEqual([
      [1, 101, 12, 24, 'TV'],
      [5, 9, null, null, null],
      [6, 10, null, 110, 'MOVIE'],
      [7, 11, 1, 30, null],
    ]);
  });

  it('un cursor de otro año o roto se ignora y se lee de cero', async () => {
    serveActivities([raw(1, ar(2026, 3, 1))]);
    await settle(readYearActivities('tok', 7, 2026, { now: NOW, cursor: { at: ar(2025, 5, 1), ids: [1] } }));
    await settle(readYearActivities('tok', 7, 2026, { now: NOW, cursor: { at: Number.NaN, ids: [] } }));
    expect(bodies().map((b) => b.variables.from)).toEqual([yearBounds(2026).start - 1, yearBounds(2026).start - 1]);
  });

  it('refrescar relee el último día y junta por id (AniList actualiza el rango de una actividad)', async () => {
    const saved: YearActivity[] = [
      { id: 1, mediaId: 101, status: 'watched episode', progress: '1', createdAt: ar(2026, 12, 8, 10), episodes: 12, duration: 24, format: 'TV' },
    ];
    serveActivities([raw(1, ar(2026, 12, 8, 10), { progress: '1 - 3' }), raw(2, ar(2026, 12, 9, 9))]);
    const cursor = refreshCursor({ at: ar(2026, 12, 8, 10), ids: [1] });
    expect(cursor).toEqual({ at: ar(2026, 12, 7, 10), ids: [] });
    const fresh = await settle(readYearActivities('tok', 7, 2026, { now: NOW, cursor }));
    const merged = mergeYearActivities(saved, fresh.activities);
    expect(merged.map((a) => [a.id, a.progress])).toEqual([
      [1, '1 - 3'],
      [2, '2'],
    ]);
    expect(refreshCursor(null)).toBeNull();
  });

  it('un 401 corta la lectura', async () => {
    fetchMock.mockImplementation(async () => new Response(JSON.stringify({ errors: [{ message: 'Invalid token', status: 401 }] }), { status: 401 }));
    const err = await settle(readYearActivities('tok', 7, 2026, { now: NOW }).catch((e: unknown) => e));
    expect(err).toBeInstanceOf(AniListError);
    expect((err as AniListError).code).toBe('auth');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('entradas, medias, "Desde siempre" y primera actividad', () => {
  it('fetchYearEntries: terminados y rewatch, nota sobre 100, sin repetir listas personalizadas, por tandas', async () => {
    const e = (mediaId: number, extra: object = {}) => ({ mediaId, status: 'COMPLETED', score: 85, completedAt: { year: 2026, month: 3, day: 9 }, ...extra });
    fetchMock
      .mockImplementationOnce(async () =>
        ok({ MediaListCollection: { hasNextChunk: true, lists: [{ entries: [e(1), e(2, { score: 0, completedAt: { year: null, month: null, day: null } })] }, { entries: [e(1)] }] } }),
      )
      .mockImplementationOnce(async () =>
        ok({
          MediaListCollection: {
            hasNextChunk: false,
            lists: [null, { entries: null }, { entries: [e(3, { status: 'REPEATING', score: 1e9 }), e(-1), e(4, { status: 'PLANNING' }), e(5, { completedAt: { year: 'x' } })] }],
          },
        }),
      );
    const entries = await settle(fetchYearEntries('tok', 7));
    expect(bodies().map((b) => b.variables)).toEqual([
      { userId: 7, chunk: 1, perChunk: 500 },
      { userId: 7, chunk: 2, perChunk: 500 },
    ]);
    expect(SUMMARY_ENTRIES_QUERY).toContain('status_in: [COMPLETED, REPEATING]');
    expect(SUMMARY_ENTRIES_QUERY).toContain('score(format: POINT_100)');
    expect(entries).toEqual([
      { mediaId: 1, status: 'COMPLETED', score: 85, completedAt: { year: 2026, month: 3, day: 9 } },
      { mediaId: 2, status: 'COMPLETED', score: 0, completedAt: null },
      { mediaId: 3, status: 'REPEATING', score: 0, completedAt: { year: 2026, month: 3, day: 9 } },
      { mediaId: 5, status: 'COMPLETED', score: 85, completedAt: null },
    ]);
  });

  it('fetchSummaryMedia: 1 pedido cada 50, portada solo de AniList, color hex, estudios principales', async () => {
    fetchMock.mockImplementation(async (_u: string, init: RequestInit) => {
      const ids = (JSON.parse(init.body as string) as Body).variables.ids as number[];
      return ok({
        Page: {
          media: ids.map((id) => ({
            id,
            title: { english: id === 1 ? null : `Anime ${id}`, romaji: `Romaji ${id}` },
            coverImage: id === 2 ? { large: 'javascript:alert(1)', color: 'red' } : { large: COVER, color: '#abcdef' },
            genres: ['Action', 'Action', 5],
            studios: { nodes: [{ name: 'MAPPA' }, null] },
            duration: id === 3 ? null : 24,
          })),
        },
      });
    });
    const medias = await settle(fetchSummaryMedia('tok', [...Array.from({ length: 120 }, (_, i) => i + 1), 1, -1, 2.5]));
    expect(bodies().map((b) => (b.variables.ids as number[]).length)).toEqual([50, 50, 20]);
    expect(SUMMARY_MEDIA_QUERY).toContain('studios(isMain: true)');
    expect(SUMMARY_MEDIA_QUERY).toContain('id_in: $ids');
    expect(medias).toHaveLength(120);
    expect(medias[0]).toEqual({ id: 1, title: { english: null, romaji: 'Romaji 1' }, cover: COVER, color: '#abcdef', genres: ['Action'], studios: ['MAPPA'], duration: 24 });
    expect(medias[1]).toMatchObject({ cover: null, color: null });
    expect(medias[2]!.duration).toBeNull();
    expect(await settle(fetchSummaryMedia('tok', []))).toEqual([]);
  });

  it('fetchLifetimeStats y fetchFirstActivityAt', async () => {
    fetchMock.mockImplementationOnce(async () => ok({ User: { statistics: { anime: { count: 300, minutesWatched: 99_000, episodesWatched: 4_100 } } } }));
    expect(await settle(fetchLifetimeStats('tok', 7))).toEqual({ count: 300, minutesWatched: 99_000, episodesWatched: 4_100 });
    expect(LIFETIME_STATS_QUERY).toContain('statistics { anime { count minutesWatched episodesWatched } }');

    fetchMock.mockImplementationOnce(async () => ok({ User: null }));
    expect(await settle(fetchLifetimeStats('tok', 7))).toBeNull();

    fetchMock.mockImplementationOnce(async () => ok({ Page: { activities: [{ createdAt: ar(2021, 4, 1) }] } }));
    expect(await settle(fetchFirstActivityAt('tok', 7))).toBe(ar(2021, 4, 1));
    expect(FIRST_ACTIVITY_QUERY).toContain('sort: ID');
    fetchMock.mockImplementationOnce(async () => ok({ Page: { activities: [] } }));
    expect(await settle(fetchFirstActivityAt('tok', 7))).toBeNull();
    fetchMock.mockImplementationOnce(async () => ok({ Page: { activities: [{ createdAt: 'ayer' }] } }));
    expect(await settle(fetchFirstActivityAt('tok', 7))).toBeNull();
  });
});
