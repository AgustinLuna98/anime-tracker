import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AniListError,
  RADAR_COMPLETED_QUERY,
  RADAR_PARTIAL_MAX_AGE_MS,
  fetchRadarChunk,
  resetAniListClientForTests,
  scanRadar,
  type RadarSourceMedia,
  type RadarScanResult,
} from '../src/index.ts';
import { FRIEREN } from './fixtures/anilist-frieren-relations.ts';

const NOW = Date.UTC(2026, 11, 9, 15);
const T1 = 154587;
const T2 = 182255;
const T3 = 209939;

const ok = (data: unknown) => new Response(JSON.stringify({ data }), { status: 200 });
const complexity = () =>
  new Response(JSON.stringify({ data: null, errors: [{ message: 'Max query complexity', status: 400 }] }), { status: 400 });

let fetchMock: ReturnType<typeof vi.fn>;
interface Body {
  query: string;
  variables: Record<string, number>;
}
const bodies = (): Body[] => fetchMock.mock.calls.map((c) => JSON.parse((c[1] as RequestInit).body as string) as Body);
const isB = (b: Body) => b.query.includes('RadarCompleted');

async function settle<T>(p: Promise<T>): Promise<T> {
  await vi.runAllTimersAsync();
  return p;
}

/** Fuente de prueba con una secuela anunciada (id + 1000). */
function src(id: number): RadarSourceMedia {
  return {
    id,
    title: { english: `Show ${id}`, romaji: null },
    relations: {
      edges: [
        {
          relationType: 'SEQUEL',
          node: {
            id: id + 1000,
            type: 'ANIME',
            format: 'TV',
            status: 'NOT_YET_RELEASED',
            isAdult: false,
            startDate: null,
            nextAiringEpisode: null,
            title: { english: `Show ${id} S2`, romaji: null },
            coverImage: null,
          },
        },
      ],
    },
  };
}

const listA = (...ids: number[]) =>
  ok({ MediaListCollection: { lists: [{ entries: ids.map((mediaId) => ({ mediaId, status: 'COMPLETED', progress: 1 })) }] } });
const chunkB = (sources: RadarSourceMedia[], hasNextChunk: boolean, custom: RadarSourceMedia[] = []) =>
  ok({
    MediaListCollection: {
      hasNextChunk,
      lists: [
        { entries: sources.map((media) => ({ mediaId: media.id, media })) },
        ...(custom.length ? [{ entries: custom.map((media) => ({ mediaId: media.id, media })) }] : []),
      ],
    },
  });

/** Lista de `total` terminados (ids 1..total), respondida por chunk/perChunk como AniList. */
function serveList(total: number, owned: number[] = []) {
  fetchMock.mockImplementation(async (_url: string, init: RequestInit) => {
    const body = JSON.parse(init.body as string) as Body;
    if (!isB(body)) return listA(...Array.from({ length: total }, (_, i) => i + 1), ...owned);
    const { chunk, perChunk } = body.variables as { chunk: number; perChunk: number };
    const start = (chunk - 1) * perChunk;
    const ids = Array.from({ length: Math.max(0, Math.min(perChunk, total - start)) }, (_, i) => start + i + 1);
    return chunkB(ids.map(src), start + perChunk < total);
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

describe('consulta B', () => {
  it('pide COMPLETED y REPEATING con chunk/perChunk y las relaciones con los campos del anexo', async () => {
    fetchMock.mockImplementation(async () => chunkB([FRIEREN.t1], false, [FRIEREN.t1]));
    const chunk = await settle(fetchRadarChunk('tok', 7, 2, 100));
    expect(bodies()[0]!.variables).toEqual({ userId: 7, chunk: 2, perChunk: 100 });
    for (const field of ['status_in: [COMPLETED, REPEATING]', 'hasNextChunk', 'relationType', 'isAdult', 'startDate { year month day }', 'nextAiringEpisode { episode airingAt }', 'coverImage { large color }']) {
      expect(RADAR_COMPLETED_QUERY).toContain(field);
    }
    // La lista personalizada repite Frieren: queda una.
    expect(chunk.sources.map((s) => s.id)).toEqual([T1]);
    expect(chunk.hasNextChunk).toBe(false);
  });

  it('respuesta vacía', async () => {
    fetchMock.mockImplementation(async () => ok({ MediaListCollection: null }));
    expect(await settle(fetchRadarChunk('tok', 7, 1, 100))).toEqual({ sources: [], hasNextChunk: false });
  });
});

describe('scanRadar', () => {
  it('consulta A + una tanda de B con Frieren real: T3 anunciada, T2 ya vista', async () => {
    fetchMock.mockImplementation(async (_u: string, init: RequestInit) =>
      isB(JSON.parse(init.body as string) as Body) ? chunkB([FRIEREN.t1, FRIEREN.t2], false) : listA(T1, T2),
    );
    const result = await settle(scanRadar('tok', 7));
    expect(bodies().map((b) => (isB(b) ? 'B' : 'A'))).toEqual(['A', 'B']);
    expect(bodies()[1]!.variables).toEqual({ userId: 7, chunk: 1, perChunk: 100 });
    expect(result.done).toBe(true);
    const items = (result as Extract<RadarScanResult, { done: true }>).items;
    expect(items[0]).toMatchObject({ id: T3, status: 'anunciada' });
    expect(items.map((i) => i.id)).not.toContain(T2);
    expect(result.requests).toBe(2);
  });

  it('la lista de la caché de Recomendaciones ahorra la consulta A', async () => {
    fetchMock.mockImplementation(async () => chunkB([src(1)], false));
    const result = await settle(scanRadar('tok', 7, { owned: [1, 1001] }));
    expect(bodies().every(isB)).toBe(true);
    expect(result).toEqual({ done: true, items: [], requests: 1 });
  });

  it('~500 terminados entran en 6 pedidos (A + 5 tandas de 100)', async () => {
    serveList(480);
    const result = await settle(scanRadar('tok', 7));
    expect(result.requests).toBe(6);
    expect(result.done).toBe(true);
    if (result.done) expect(result.items).toHaveLength(480);
    expect(bodies().filter(isB).map((b) => b.variables.chunk)).toEqual([1, 2, 3, 4, 5]);
  });

  it('si no entra en el tope, sigue en la próxima apertura desde donde quedó', async () => {
    serveList(650, [1005]); // la secuela de 5 ya está en la lista
    const first = await settle(scanRadar('tok', 7));
    expect(first.done).toBe(false);
    if (first.done) return;
    expect(first.requests).toBe(6);
    expect(first.partial).toMatchObject({ offset: 500, perChunk: 100, startedAt: NOW });
    expect(first.partial.items).toHaveLength(499);

    fetchMock.mockClear();
    vi.setSystemTime(NOW + 60_000);
    const second = await settle(scanRadar('tok', 7, { partial: first.partial, now: NOW + 60_000 }));
    expect(bodies().filter(isB).map((b) => b.variables.chunk)).toEqual([6, 7]);
    expect(second.done).toBe(true);
    if (second.done) {
      expect(second.items).toHaveLength(649);
      expect(second.items.map((i) => i.id)).not.toContain(1005);
    }
  });

  it('al seguir, saca lo que agregaste a la lista entre una apertura y otra', async () => {
    serveList(150);
    const prev = await settle(scanRadar('tok', 7, { owned: [], perChunk: 50, maxRequests: 2 }));
    if (prev.done) throw new Error('esperaba parcial');
    expect(prev.partial).toMatchObject({ offset: 100, perChunk: 50 });
    expect(prev.partial.items.map((i) => i.id)).toContain(1001);

    fetchMock.mockClear();
    serveList(150, [1001]); // la agregó a Pendientes
    const next = await settle(scanRadar('tok', 7, { partial: prev.partial }));
    if (!next.done) throw new Error('esperaba completo');
    expect(bodies().filter(isB).map((b) => [b.variables.chunk, b.variables.perChunk])).toEqual([[3, 50]]);
    expect(next.items.map((i) => i.id)).not.toContain(1001);
    expect(next.items).toHaveLength(149);
  });

  it('un parcial viejo se descarta y se empieza de cero', async () => {
    serveList(10);
    const stale = { offset: 500, perChunk: 100, startedAt: NOW - RADAR_PARTIAL_MAX_AGE_MS, items: [] };
    await settle(scanRadar('tok', 7, { partial: stale }));
    expect(bodies().filter(isB).map((b) => b.variables.chunk)).toEqual([1]);
  });

  it('si AniList dice que es muy complejo, baja perChunk y recalcula la tanda', async () => {
    let failed = false;
    fetchMock.mockImplementation(async (_u: string, init: RequestInit) => {
      const body = JSON.parse(init.body as string) as Body;
      if (!isB(body)) return listA();
      if (body.variables.perChunk === 100 && body.variables.chunk === 2 && !failed) {
        failed = true;
        return complexity();
      }
      const start = (body.variables.chunk! - 1) * body.variables.perChunk!;
      const ids = Array.from({ length: Math.min(body.variables.perChunk!, 160 - start) }, (_, i) => start + i + 1);
      return chunkB(ids.map(src), start + body.variables.perChunk! < 160);
    });
    const result = await settle(scanRadar('tok', 7));
    expect(bodies().filter(isB).map((b) => [b.variables.chunk, b.variables.perChunk])).toEqual([
      [1, 100],
      [2, 100],
      [3, 50],
      [4, 50],
    ]);
    expect(result.done).toBe(true);
    if (result.done) expect(result.items).toHaveLength(160);
    expect(result.requests).toBe(5);
  });

  it('otros errores (por ejemplo 401) cortan el escaneo', async () => {
    fetchMock.mockImplementation(async () => new Response(JSON.stringify({ errors: [{ message: 'Invalid token', status: 401 }] }), { status: 401 }));
    const err = await settle(scanRadar('tok', 7).catch((e: unknown) => e));
    expect(err).toBeInstanceOf(AniListError);
    expect((err as AniListError).code).toBe('auth');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('opciones y respuestas raras (revisión de la fase 10)', () => {
  it('listas o entradas nulas en la consulta B no rompen la tanda', async () => {
    fetchMock.mockImplementation(async () =>
      ok({ MediaListCollection: { hasNextChunk: false, lists: [null, { entries: null }, { entries: [{ mediaId: 1, media: src(1) }] }] } }),
    );
    const chunk = await settle(fetchRadarChunk('tok', 7, 1, 100));
    expect(chunk.sources.map((s) => s.id)).toEqual([1]);
  });

  it.each([Number.NaN, 0, -3, 1.5, Infinity])('maxRequests %s usa el tope de siempre (6)', async (maxRequests) => {
    serveList(1000);
    const result = await settle(scanRadar('tok', 7, { maxRequests }));
    expect(result.requests).toBe(6);
    expect(result.done).toBe(false);
  });

  it.each([Number.NaN, 0, -50, 2.5, 501, Infinity])('perChunk %s usa el de siempre (100)', async (perChunk) => {
    serveList(10);
    const result = await settle(scanRadar('tok', 7, { perChunk }));
    expect(bodies().filter(isB).map((b) => b.variables.perChunk)).toEqual([100]);
    expect(result.done).toBe(true);
  });

  it('un parcial con offset o perChunk rotos se descarta y se empieza de cero', async () => {
    serveList(10);
    await settle(scanRadar('tok', 7, { partial: { offset: 1.5, perChunk: 100, startedAt: NOW, items: [] } }));
    await settle(scanRadar('tok', 7, { partial: { offset: 0, perChunk: Number.NaN, startedAt: NOW, items: [] } }));
    expect(bodies().filter(isB).map((b) => [b.variables.chunk, b.variables.perChunk])).toEqual([
      [1, 100],
      [1, 100],
    ]);
  });
});
