import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  abortAniListRequests,
  AniListError,
  anilistRequest,
  createAniListClient,
  createMemoryRateState,
  createStorageRateState,
  filterPendingSaves,
  isAniListAbort,
  onAniListUnauthorized,
  onRateLimitPause,
  resetAniListClientForTests,
  saveEntries,
  type ListProgress,
  type RateLimitPause,
} from '../src/index.ts';

const ok = (data: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify({ data }), { status: 200, headers });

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

/** Un localStorage mínimo compartido entre "pestañas". */
function fakeStorage() {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
}

describe('M5 · cola coordinada entre contextos', () => {
  it('dos pestañas con el estado compartido respetan juntas el turno de 2,1 s', async () => {
    const storage = fakeStorage();
    const tabA = createAniListClient({ shared: createStorageRateState(storage) });
    const tabB = createAniListClient({ shared: createStorageRateState(storage) });
    const times: number[] = [];
    fetchMock.mockImplementation(async () => {
      times.push(Date.now());
      return ok({});
    });
    const all = Promise.all([tabA.request('{a}'), tabB.request('{b}'), tabA.request('{c}'), tabB.request('{d}')]);
    await vi.advanceTimersByTimeAsync(20_000);
    await all;
    expect(times).toHaveLength(4);
    const sorted = [...times].sort((a, b) => a - b);
    for (let i = 1; i < sorted.length; i++) expect(sorted[i]! - sorted[i - 1]!).toBeGreaterThanOrEqual(2100);
  });

  it('una pausa pedida en una pestaña también frena a la otra', async () => {
    const storage = fakeStorage();
    const tabA = createAniListClient({ shared: createStorageRateState(storage) });
    const tabB = createAniListClient({ shared: createStorageRateState(storage) });
    const calls: { at: number; q: string }[] = [];
    fetchMock.mockImplementation(async (_u: string, init: RequestInit) => {
      const { query } = JSON.parse(init.body as string);
      calls.push({ at: Date.now(), q: query });
      if (query === '{a}' && calls.filter((c) => c.q === '{a}').length === 1) {
        return new Response('{}', { status: 429, headers: { 'Retry-After': '30' } });
      }
      return ok({});
    });
    const a = tabA.request('{a}');
    await vi.advanceTimersByTimeAsync(100);
    const b = tabB.request('{b}');
    await vi.advanceTimersByTimeAsync(40_000);
    await Promise.all([a, b]);
    const bCall = calls.find((c) => c.q === '{b}')!;
    expect(bCall.at).toBeGreaterThanOrEqual(30_000); // esperó la pausa de la otra pestaña
  });

  it('con pocos pedidos restantes en la cuota espera al reinicio', async () => {
    const reset = Math.floor((Date.now() + 40_000) / 1000);
    const times: number[] = [];
    fetchMock.mockImplementation(async () => {
      times.push(Date.now());
      return times.length === 1
        ? ok({}, { 'X-RateLimit-Remaining': '1', 'X-RateLimit-Reset': String(reset) })
        : ok({});
    });
    const first = anilistRequest('{a}');
    await vi.advanceTimersByTimeAsync(10);
    await first;
    const second = anilistRequest('{b}');
    await vi.advanceTimersByTimeAsync(60_000);
    await second;
    expect(times[1]! - times[0]!).toBeGreaterThanOrEqual(39_000);
  });

  it('cerrar sesión durante una pausa cancela todo lo de esa sesión enseguida', async () => {
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 429 })).mockResolvedValue(ok({}));
    const pending = anilistRequest('{x}', {}, 'viejo');
    const queued = anilistRequest('{y}', {}, 'viejo');
    const other = anilistRequest('{z}', {}, 'otro');
    pending.catch(() => undefined);
    queued.catch(() => undefined);
    await vi.advanceTimersByTimeAsync(5_000); // en pausa de 61 s
    abortAniListRequests('viejo');
    await expect(pending).rejects.toMatchObject({ code: 'aborted' });
    await expect(queued).rejects.toSatisfy(isAniListAbort);
    await vi.advanceTimersByTimeAsync(70_000);
    await expect(other).resolves.toEqual({});
    // Ninguna consulta con la credencial vieja salió después del cierre.
    const sentWithOld = fetchMock.mock.calls.filter(([, init]) => (init as RequestInit).headers && JSON.stringify((init as RequestInit).headers).includes('viejo'));
    expect(sentWithOld).toHaveLength(1); // solo el primer intento, antes de cerrar sesión
  });

  it('cada intento tiene plazo: una respuesta que no llega no retiene la cola', async () => {
    fetchMock.mockImplementationOnce(
      (_u: string, init: RequestInit) =>
        new Promise((_, reject) => init.signal?.addEventListener('abort', () => reject(new DOMException('abort', 'AbortError')))),
    );
    fetchMock.mockResolvedValue(ok({ ok: 1 }));
    const stuck = anilistRequest('{a}');
    const next = anilistRequest('{b}');
    const stuckResult = expect(stuck).rejects.toMatchObject({ code: 'timeout' });
    await vi.advanceTimersByTimeAsync(25_000);
    await stuckResult;
    await expect(next).resolves.toEqual({ ok: 1 });
  });

  it('el signal de quien llama también cancela', async () => {
    fetchMock.mockResolvedValue(ok({}));
    const ctl = new AbortController();
    const p = anilistRequest('{a}', {}, null, { signal: ctl.signal });
    ctl.abort();
    await expect(p).rejects.toMatchObject({ code: 'aborted' });
  });

  it('avisa la pausa cuando la pidió otra pestaña', async () => {
    const listeners = new Set<(e: { key: string | null; newValue: string | null }) => void>();
    const events = {
      addEventListener: (_t: 'storage', l: (e: { key: string | null; newValue: string | null }) => void) => void listeners.add(l),
      removeEventListener: (_t: 'storage', l: (e: { key: string | null; newValue: string | null }) => void) => void listeners.delete(l),
    };
    const client = createAniListClient({ shared: createStorageRateState(fakeStorage(), { events }) });
    const seen: (RateLimitPause | null)[] = [];
    const off = onRateLimitPause((p) => seen.push(p));
    const until = Date.now() + 30_000;
    for (const l of listeners) l({ key: 'anime-tracker.anilist-rate', newValue: JSON.stringify({ nextSlot: 0, pauseUntil: until, pauseReason: 'rate-limit' }) });
    expect(seen[0]).toEqual({ until, reason: 'rate-limit' });
    await vi.advanceTimersByTimeAsync(31_000);
    expect(seen.at(-1)).toBeNull();
    off();
    client.dispose();
  });

  it('el estado en memoria serializa las reservas', async () => {
    const shared = createMemoryRateState();
    const slots = await Promise.all([1, 2, 3].map(() => shared.update((s) => ((s.nextSlot += 10), s.nextSlot))));
    expect(slots).toEqual([10, 20, 30]);
  });

  it('clasifica los errores por código', () => {
    expect(new AniListError('x', 401).code).toBe('auth');
    expect(new AniListError('x', 429).code).toBe('rate-limit');
    expect(new AniListError('x', 503).code).toBe('server');
    expect(new AniListError('x', 400).code).toBe('graphql');
  });
});

describe('M6 · saveEntries ante fallas compartidas', () => {
  const inputs = (n: number) => Array.from({ length: n }, (_, i) => ({ mediaId: i + 1, status: 'CURRENT' as const, progress: 3 }));

  it('una sesión vencida corta el lote sin reenviar entrada por entrada', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ errors: [{ message: 'Invalid token', status: 401 }] }), { status: 401 }));
    const promise = saveEntries('t', inputs(25));
    await vi.advanceTimersByTimeAsync(10_000);
    const result = await promise;
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.saved).toEqual([]);
    expect(result.failed).toEqual([]);
    expect(result.pending).toHaveLength(25);
    expect(result.stopped).toMatchObject({ reason: 'auth', uncertain: false });
  });

  it('si la respuesta se pierde, el resultado queda incierto y no se reintenta', async () => {
    fetchMock.mockResolvedValueOnce(ok({})).mockResolvedValue(new Response('{}', { status: 502 }));
    const promise = saveEntries('t', inputs(15));
    await vi.advanceTimersByTimeAsync(20_000);
    const result = await promise;
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.saved).toHaveLength(10);
    expect(result.pending.map((p) => p.mediaId)).toEqual([11, 12, 13, 14, 15]);
    expect(result.stopped).toMatchObject({ reason: 'server', uncertain: true });
  });

  it('usa el path de GraphQL para marcar solo la entrada que falló', async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({ data: { e0: { id: 1 }, e1: null, e2: { id: 3 } }, errors: [{ message: 'progress inválido', status: 400, path: ['e1'] }] }),
        { status: 400 },
      ),
    );
    const promise = saveEntries('t', inputs(3));
    await vi.advanceTimersByTimeAsync(10_000);
    const result = await promise;
    expect(fetchMock).toHaveBeenCalledTimes(1); // sin reintentos individuales
    expect(result.saved.map((s) => s.mediaId)).toEqual([1, 3]);
    expect(result.failed).toEqual([{ input: inputs(3)[1], error: 'progress inválido' }]);
    expect(result.stopped).toBeNull();
  });

  it('si al aislar entradas aparece una falla compartida, frena y deja el resto pendiente', async () => {
    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({ errors: [{ message: 'validation', status: 400 }] }), { status: 400 }))
      .mockResolvedValueOnce(ok({ SaveMediaListEntry: { id: 1 } }))
      .mockResolvedValue(new Response(JSON.stringify({ errors: [{ message: 'Invalid token', status: 401 }] }), { status: 401 }));
    const promise = saveEntries('t', inputs(13));
    await vi.advanceTimersByTimeAsync(30_000);
    const result = await promise;
    expect(result.saved.map((s) => s.mediaId)).toEqual([1]);
    expect(result.pending.map((p) => p.mediaId)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
    expect(result.stopped?.reason).toBe('auth');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('cancelar la importación detiene el guardado', async () => {
    fetchMock.mockResolvedValue(ok({}));
    const ctl = new AbortController();
    ctl.abort();
    const result = await saveEntries('t', inputs(3), undefined, { signal: ctl.signal });
    expect(result.stopped).toMatchObject({ reason: 'aborted' });
    expect(result.pending).toHaveLength(3);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('antes de reanudar, solo reenvía lo que todavía falta y nunca pisa una edición posterior', () => {
    const pending = [
      { mediaId: 1, status: 'CURRENT' as const, progress: 5 },
      { mediaId: 2, status: 'CURRENT' as const, progress: 5 },
      { mediaId: 3, status: 'PAUSED' as const, progress: 5 },
      { mediaId: 4, status: 'CURRENT' as const, progress: 5 },
    ];
    const existing = new Map<number, ListProgress>([
      [1, { mediaId: 1, status: 'CURRENT', progress: 5 }], // ya aplicado
      [2, { mediaId: 2, status: 'CURRENT', progress: 9 }], // editado después
      [3, { mediaId: 3, status: 'COMPLETED', progress: 2 }],
    ]);
    expect(filterPendingSaves(pending, existing).map((p) => p.mediaId)).toEqual([4]);
  });
});

describe('M1 · 401 en cualquier consulta', () => {
  const unauthorized = (status: number, gqlStatus = 401) =>
    new Response(JSON.stringify({ data: null, errors: [{ message: 'Invalid token', status: gqlStatus }] }), { status });

  it('avisa con el token tanto por HTTP 401 como por un 401 informado por GraphQL', async () => {
    const seen: string[] = [];
    const off = onAniListUnauthorized((t) => seen.push(t));
    fetchMock.mockResolvedValueOnce(unauthorized(401)).mockResolvedValueOnce(unauthorized(200));
    const a = anilistRequest('{a}', {}, 'tok-a');
    const aDone = expect(a).rejects.toMatchObject({ code: 'auth' });
    await vi.advanceTimersByTimeAsync(10);
    await aDone;
    const b = anilistRequest('{b}', {}, 'tok-b');
    const bDone = expect(b).rejects.toMatchObject({ status: 401 });
    await vi.advanceTimersByTimeAsync(5_000);
    await bDone;
    expect(seen).toEqual(['tok-a', 'tok-b']);
    off();
  });

  it('la opción onUnauthorized del cliente también se llama; sin token o con otro error, no', async () => {
    const onUnauthorized = vi.fn();
    const client = createAniListClient({ onUnauthorized });
    fetchMock
      .mockResolvedValueOnce(unauthorized(401))
      .mockResolvedValueOnce(unauthorized(401))
      .mockResolvedValueOnce(new Response(JSON.stringify({ errors: [{ message: 'validation', status: 400 }] }), { status: 400 }));
    await expect(client.request('{a}', {}, 'tok')).rejects.toBeInstanceOf(AniListError);
    const anon = client.request('{b}');
    const anonDone = expect(anon).rejects.toBeInstanceOf(AniListError);
    await vi.advanceTimersByTimeAsync(5_000);
    await anonDone;
    const bad = client.request('{c}', {}, 'tok');
    const badDone = expect(bad).rejects.toMatchObject({ code: 'graphql' });
    await vi.advanceTimersByTimeAsync(5_000);
    await badDone;
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(onUnauthorized).toHaveBeenCalledWith('tok');
  });

  it('un listener que falla no cambia el error ni impide avisar a los demás', async () => {
    const other = vi.fn();
    const off1 = onAniListUnauthorized(() => {
      throw new Error('boom');
    });
    const off2 = onAniListUnauthorized(other);
    fetchMock.mockResolvedValueOnce(unauthorized(401));
    await expect(anilistRequest('{a}', {}, 'tok')).rejects.toMatchObject({ code: 'auth' });
    expect(other).toHaveBeenCalledWith('tok');
    off1();
    off2();
  });
});
