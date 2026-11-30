import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { anilistRequest, onRateLimitPause, resetAniListClientForTests, saveEntries, type RateLimitPause } from '../src/index.ts';

const ok = (data: unknown) => new Response(JSON.stringify({ data }), { status: 200 });
const tooMany = (retryAfter?: number) =>
  new Response(JSON.stringify({ data: null, errors: [{ message: 'Too Many Requests.', status: 429 }] }), {
    status: 429,
    headers: retryAfter ? { 'Retry-After': String(retryAfter) } : {},
  });

let fetchMock: ReturnType<typeof vi.fn>;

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

describe('anilistRequest', () => {
  it('espera lo que pide Retry-After y reintenta', async () => {
    fetchMock.mockResolvedValueOnce(tooMany(30)).mockResolvedValueOnce(ok({ x: 1 }));
    const pauses: (RateLimitPause | null)[] = [];
    const off = onRateLimitPause((p) => pauses.push(p));
    const promise = anilistRequest('{ x }');
    await vi.advanceTimersByTimeAsync(5_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(pauses[0]).toMatchObject({ reason: 'rate-limit' });
    await vi.advanceTimersByTimeAsync(40_000);
    await expect(promise).resolves.toEqual({ x: 1 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(pauses.at(-1)).toBeNull();
    off();
  });

  it('trata un error de red (429 sin CORS) como pausa de un minuto', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(ok({ y: 2 }));
    const promise = anilistRequest('{ y }');
    await vi.advanceTimersByTimeAsync(30_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(40_000);
    await expect(promise).resolves.toEqual({ y: 2 });
  });

  it('se rinde después de varios intentos', async () => {
    fetchMock.mockImplementation(async () => tooMany());
    const promise = anilistRequest('{ z }');
    const assertion = expect(promise).rejects.toMatchObject({ status: 429 });
    await vi.advanceTimersByTimeAsync(10 * 62_000);
    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it('deja al menos 2 s entre pedidos (límite de 30 por minuto)', async () => {
    fetchMock.mockImplementation(async () => ok({}));
    const times: number[] = [];
    fetchMock.mockImplementation(async () => {
      times.push(Date.now());
      return ok({});
    });
    const all = Promise.all([anilistRequest('{a}'), anilistRequest('{b}'), anilistRequest('{c}')]);
    await vi.advanceTimersByTimeAsync(10_000);
    await all;
    expect(times[1]! - times[0]!).toBeGreaterThanOrEqual(2000);
    expect(times[2]! - times[1]!).toBeGreaterThanOrEqual(2000);
  });
});

describe('saveEntries', () => {
  it('junta varios guardados en un solo pedido', async () => {
    fetchMock.mockImplementation(async () => ok({ e0: { id: 1 } }));
    const inputs = Array.from({ length: 12 }, (_, i) => ({ mediaId: i + 1, status: 'CURRENT' as const, progress: 1 }));
    const promise = saveEntries('t', inputs);
    await vi.advanceTimersByTimeAsync(10_000);
    const result = await promise;
    expect(result.saved).toHaveLength(12);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const body = JSON.parse(fetchMock.mock.calls[0]![1].body as string);
    expect(body.query).toContain('e9: SaveMediaListEntry');
    expect(body.variables).toMatchObject({ m0: 1, s0: 'CURRENT', p0: 1 });
  });

  it('si un lote falla, aísla el que da error', async () => {
    fetchMock.mockImplementation(async (_url: string, init: RequestInit) => {
      const { variables } = JSON.parse(init.body as string);
      if ('m1' in variables || variables.mediaId === 2) {
        return new Response(JSON.stringify({ errors: [{ message: 'validation', status: 400 }] }), { status: 400 });
      }
      return ok({ SaveMediaListEntry: { id: 1 } });
    });
    const inputs = [1, 2, 3].map((mediaId) => ({ mediaId, status: 'CURRENT' as const, progress: 1 }));
    const promise = saveEntries('t', inputs);
    await vi.advanceTimersByTimeAsync(20_000);
    const result = await promise;
    expect(result.saved.map((s) => s.mediaId)).toEqual([1, 3]);
    expect(result.failed).toMatchObject([{ input: { mediaId: 2 }, error: 'validation' }]);
  });
});
