import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';

let cr: typeof import('../lib/crunchyroll-api.ts');
const ACCOUNT = '11111111-2222-3333-4444-555555555555';
const page = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `E${i}` }));

/** Responde la API de Crunchyroll según la página pedida. */
function stubHistory(byPage: (page: number, url: string) => { status: number; body: unknown }) {
  const fetchMock = vi.fn(async (url: string) => {
    const p = Number(new URL(url).searchParams.get('page') ?? 1);
    const { status, body } = byPage(p, url);
    return new Response(JSON.stringify(body), { status });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

beforeEach(async () => {
  fakeBrowser.reset();
  vi.resetModules();
  cr = await import('../lib/crunchyroll-api.ts');
  await fakeBrowser.storage.session.set({ crAuth: { token: 'cr-token', capturedAt: Date.now(), accountId: ACCOUNT } });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('fetchCrunchyrollHistory (QA y revisión M7)', () => {
  it('lee todas las páginas hasta una incompleta: completo', async () => {
    const fetchMock = stubHistory((p) => ({ status: 200, body: { data: p < 3 ? page(100) : page(40) } }));
    const read = await cr.fetchCrunchyrollHistory();
    expect(read).toMatchObject({ status: 'complete', pagesRead: 3, nextPage: null });
    expect(read.items).toHaveLength(240);
    expect(fetchMock.mock.calls[0]![0]).toContain(`/content/v2/${ACCOUNT}/watch-history?page_size=100&page=1`);
  });

  it('un error después de la primera página no se presenta como terminado', async () => {
    stubHistory((p) => (p === 3 ? { status: 500, body: {} } : { status: 200, body: { data: page(100) } }));
    const read = await cr.fetchCrunchyrollHistory();
    expect(read).toMatchObject({ status: 'partial', pagesRead: 2, nextPage: 3 });
    expect(read.items).toHaveLength(200);
  });

  it('llegar al tope de páginas con páginas llenas queda parcial y se puede continuar', async () => {
    stubHistory((p) => ({ status: 200, body: { data: page(p <= cr.MAX_HISTORY_PAGES + 1 ? 100 : 10) } }));
    const first = await cr.fetchCrunchyrollHistory();
    expect(first).toMatchObject({ status: 'partial', pagesRead: cr.MAX_HISTORY_PAGES, nextPage: cr.MAX_HISTORY_PAGES + 1 });
    const rest = await cr.fetchCrunchyrollHistory(first.nextPage!);
    expect(rest).toMatchObject({ status: 'complete', pagesRead: 2, nextPage: null });
  });

  it('un historial sin nada es "vacío"', async () => {
    stubHistory(() => ({ status: 200, body: { data: [] } }));
    expect(await cr.fetchCrunchyrollHistory()).toMatchObject({ status: 'empty', items: [] });
  });

  it('un formato desconocido es un error, no un historial vacío', async () => {
    stubHistory(() => ({ status: 200, body: { cambio: 'la API' } }));
    await expect(cr.fetchCrunchyrollHistory()).rejects.toMatchObject({ code: 'unknown-format' });
  });

  it('si v2 no responde, prueba la API v1', async () => {
    stubHistory((_p, url) => (url.includes('/v2/') ? { status: 404, body: {} } : { status: 200, body: { items: page(5) } }));
    expect(await cr.fetchCrunchyrollHistory()).toMatchObject({ status: 'complete', items: page(5) });
  });

  it('un rechazo definitivo borra el token guardado', async () => {
    vi.spyOn(fakeBrowser.tabs, 'create').mockResolvedValue({ id: 9 } as never);
    const fetchMock = stubHistory(() => ({ status: 401, body: {} }));
    const pending = cr.fetchCrunchyrollHistory();
    // Mientras "abre" crunchyroll.com, la web manda un token nuevo que también es rechazado.
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
    cr.captureFromRequest({ url: 'https://www.crunchyroll.com/content/v2/cms/x', tabId: 9, initiator: 'https://www.crunchyroll.com', requestHeaders: [{ name: 'Authorization', value: 'Bearer otro' }] });
    await expect(pending).rejects.toMatchObject({ code: 'unavailable' });
    expect(await fakeBrowser.storage.session.get('crAuth')).toEqual({});
  });
});

describe('M4 · captura del token de Crunchyroll', () => {
  const req = (over: Partial<import('../lib/crunchyroll-api.ts').CapturedRequest> = {}) => ({
    url: `https://www.crunchyroll.com/content/v2/${ACCOUNT}/watch-history`,
    tabId: 5,
    initiator: 'https://www.crunchyroll.com',
    requestHeaders: [{ name: 'Authorization', value: 'Bearer nuevo' }],
    ...over,
  });

  it('toma el token de una pestaña de crunchyroll.com', async () => {
    expect(cr.captureFromRequest(req())).toBe(true);
    await vi.waitFor(async () => expect((await fakeBrowser.storage.session.get('crAuth')).crAuth).toMatchObject({ token: 'nuevo', accountId: ACCOUNT }));
  });

  it('ignora los pedidos propios (sin pestaña) y los de otros orígenes', () => {
    expect(cr.captureFromRequest(req({ tabId: -1 }))).toBe(false);
    expect(cr.captureFromRequest(req({ initiator: 'https://evil.example' }))).toBe(false);
    expect(cr.captureFromRequest(req({ initiator: undefined, originUrl: 'chrome-extension://otra/x' }))).toBe(false);
    expect(cr.captureFromRequest(req({ requestHeaders: [] }))).toBe(false);
  });

  it('si cambia el token sin id de cuenta, no arrastra el id anterior', async () => {
    cr.captureFromRequest(req());
    cr.captureFromRequest(req({ url: 'https://www.crunchyroll.com/content/v2/cms/objects/G1', requestHeaders: [{ name: 'Authorization', value: 'Bearer otra-cuenta' }] }));
    await vi.waitFor(async () =>
      expect((await fakeBrowser.storage.session.get('crAuth')).crAuth).toMatchObject({ token: 'otra-cuenta', accountId: null }),
    );
  });

  it('el token vencido se borra al consultarlo', async () => {
    await fakeBrowser.storage.session.set({ crAuth: { token: 'viejo', capturedAt: Date.now() - 5 * 60_000, accountId: ACCOUNT } });
    vi.resetModules();
    cr = await import('../lib/crunchyroll-api.ts');
    expect(await cr.hasFreshCrToken()).toBe(false);
    expect(await fakeBrowser.storage.session.get('crAuth')).toEqual({});
  });

  it('desconectar borra el token', async () => {
    await cr.clearCrunchyrollAuth();
    expect(await fakeBrowser.storage.session.get('crAuth')).toEqual({});
  });
});

describe('Segunda ronda · M4', () => {
  const base = {
    url: `https://www.crunchyroll.com/content/v2/${ACCOUNT}/watch-history`,
    tabId: 5,
    requestHeaders: [{ name: 'Authorization', value: 'Bearer x' }],
  };

  it('sin un iniciador identificable no toma el token', () => {
    expect(cr.captureFromRequest({ ...base })).toBe(false);
    expect(cr.captureFromRequest({ ...base, originUrl: 'https://www.crunchyroll.com/watch/G1' })).toBe(true);
  });

  it('el token se borra solo al vencer, sin que nadie lo consulte', async () => {
    vi.useFakeTimers();
    try {
      cr.captureFromRequest({ ...base, initiator: 'https://www.crunchyroll.com' });
      await vi.advanceTimersByTimeAsync(10);
      expect((await fakeBrowser.storage.session.get('crAuth')).crAuth).toMatchObject({ token: 'x' });
      await vi.advanceTimersByTimeAsync(4 * 60_000);
      expect(await fakeBrowser.storage.session.get('crAuth')).toEqual({});
    } finally {
      vi.useRealTimers();
    }
  });

  it('al arrancar, un token guardado vencido se borra', async () => {
    await fakeBrowser.storage.session.set({ crAuth: { token: 'viejo', capturedAt: Date.now() - 10 * 60_000, accountId: null } });
    vi.resetModules();
    cr = await import('../lib/crunchyroll-api.ts');
    await cr.cleanupExpiredCrunchyrollAuth();
    expect(await fakeBrowser.storage.session.get('crAuth')).toEqual({});
  });
});
