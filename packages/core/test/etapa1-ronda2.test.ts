import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BRIDGE_FROM_APP,
  BRIDGE_FROM_APP_V2,
  BRIDGE_FROM_EXT,
  BRIDGE_PROTOCOL,
  createAniListClient,
  createStorageRateState,
  groupCrunchyrollHistory,
  isCurrentExtensionHello,
  mergeCrunchyrollGroups,
  parseAppMessage,
  resetAniListClientForTests,
  saveEntries,
  type CrunchyrollHistoryItem,
} from '../src/index.ts';

const ok = (data: unknown) => new Response(JSON.stringify({ data }), { status: 200 });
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

function fakeStorage() {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
}

describe('Segunda ronda · M6: respuesta perdida de una escritura', () => {
  it('AniList aplica el guardado pero la respuesta se pierde: no se reenvía y queda incierto', async () => {
    const applied: unknown[] = [];
    fetchMock.mockImplementation(async (_u: string, init: RequestInit) => {
      applied.push(JSON.parse(init.body as string).variables);
      throw new TypeError('Failed to fetch'); // la escritura llegó, la respuesta no
    });
    const inputs = [{ mediaId: 1, status: 'CURRENT' as const, progress: 5 }];
    const promise = saveEntries('t', inputs);
    await vi.advanceTimersByTimeAsync(200_000);
    const result = await promise;
    expect(applied).toHaveLength(1); // una sola escritura, ningún reenvío a ciegas
    expect(result.saved).toEqual([]);
    expect(result.pending).toEqual(inputs);
    expect(result.stopped).toMatchObject({ reason: 'network', uncertain: true });
  });

  it('las lecturas sí se reintentan ante un error de red', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(ok({ y: 1 }));
    const client = createAniListClient();
    const p = client.request('query Q { y }');
    await vi.advanceTimersByTimeAsync(70_000);
    await expect(p).resolves.toEqual({ y: 1 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe('Segunda ronda · M5: la pausa se revisa justo antes de enviar', () => {
  it('una pestaña con turno ya reservado no sale si otra recibió un 429 mientras esperaba', async () => {
    const storage = fakeStorage();
    const tabA = createAniListClient({ shared: createStorageRateState(storage) });
    const tabB = createAniListClient({ shared: createStorageRateState(storage) });
    const sent: { q: string; at: number }[] = [];
    let firstA = true;
    fetchMock.mockImplementation(async (_u: string, init: RequestInit) => {
      const { query } = JSON.parse(init.body as string);
      sent.push({ q: query, at: Date.now() });
      if (query === '{a}' && firstA) {
        firstA = false;
        await new Promise((r) => setTimeout(r, 100)); // el 429 llega a los 0,1 s
        return new Response('{}', { status: 429, headers: { 'Retry-After': '30' } });
      }
      return ok({});
    });
    const a = tabA.request('{a}');
    const b = tabB.request('{b}'); // reserva el turno de 2,1 s antes del 429
    await vi.advanceTimersByTimeAsync(40_000);
    await Promise.all([a, b]);
    const bAt = sent.find((s) => s.q === '{b}')!.at;
    expect(bAt).toBeGreaterThanOrEqual(30_000); // no salió en t = 2,1 s
  });
});

describe('Segunda ronda · protocolo del puente', () => {
  it('reconoce el saludo de la extensión actual y el del ZIP anterior', () => {
    expect(isCurrentExtensionHello({ source: BRIDGE_FROM_EXT, type: 'hello', version: '0.5.0', protocol: BRIDGE_PROTOCOL })).toBe(true);
    expect(isCurrentExtensionHello({ source: BRIDGE_FROM_EXT, type: 'hello', version: '0.4.0' })).toBe(false);
    expect(isCurrentExtensionHello({ source: BRIDGE_FROM_EXT, type: 'hello', version: '0.5.0', protocol: 1 })).toBe(false);
  });

  it('con el source anterior solo se acepta el descubrimiento', () => {
    expect(parseAppMessage({ source: BRIDGE_FROM_APP, type: 'ping' })).toMatchObject({ type: 'ping' });
    expect(parseAppMessage({ source: BRIDGE_FROM_APP, type: 'crunchyroll-history', requestId: 'r' })).toBeNull();
    expect(parseAppMessage({ source: BRIDGE_FROM_APP, type: 'session-logout', sessionId: null })).toBeNull();
    expect(parseAppMessage({ source: BRIDGE_FROM_APP_V2, type: 'crunchyroll-history', requestId: 'r' })).toMatchObject({ startPage: 1 });
  });
});

describe('Segunda ronda · M7: unir el historial leído en partes', () => {
  const item = (n: number | null, id: string): CrunchyrollHistoryItem => ({
    id,
    fully_watched: true,
    panel: { id, title: n === null ? `Especial ${id}` : `Episodio ${n}`, episode_metadata: { series_id: 'S', series_title: 'Serie', season_number: 1, episode_number: n } },
  });

  it('expone las claves de episodio y no duplica al unir', () => {
    const page1 = groupCrunchyrollHistory([item(1, 'a'), item(2, 'b'), item(null, 'x')]);
    const page2 = groupCrunchyrollHistory([item(2, 'b'), item(3, 'c'), item(null, 'y')]);
    expect(page1[0]!.episodeKeys).toEqual(['n1', 'n2', 'idx']);
    const [merged] = mergeCrunchyrollGroups(page1, page2);
    expect(merged!.episodeKeys!.sort()).toEqual(['idx', 'idy', 'n1', 'n2', 'n3']);
    expect(merged!.watched).toBe(5); // 3 numerados desde el 1 + 2 sin número
    expect(mergeCrunchyrollGroups(page1, page1)[0]!.watched).toBe(page1[0]!.watched);
  });

  it('sin claves (datos viejos) se queda con el mayor', () => {
    const g = { key: 'k', show: 'S', season: 1, episodeTitles: [], watched: 4, lastWatched: null };
    expect(mergeCrunchyrollGroups([g], [{ ...g, watched: 7 }])[0]!.watched).toBe(7);
  });
});
