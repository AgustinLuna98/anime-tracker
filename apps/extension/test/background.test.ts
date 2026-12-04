import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';

const api = vi.hoisted(() => ({
  fetchViewer: vi.fn(),
  abortAniListRequests: vi.fn(),
  fetchCrunchyrollHistory: vi.fn(),
  clearCrunchyrollAuth: vi.fn(async () => undefined),
  resolveDubInfo: vi.fn(async () => ({})),
  handleWatched: vi.fn(async () => ({ ok: true, message: 'ok' })),
}));

vi.mock('@anime-tracker/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@anime-tracker/core')>()),
  fetchViewer: api.fetchViewer,
  abortAniListRequests: api.abortAniListRequests,
}));
vi.mock('../lib/crunchyroll-api.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/crunchyroll-api.ts')>()),
  fetchCrunchyrollHistory: api.fetchCrunchyrollHistory,
  clearCrunchyrollAuth: api.clearCrunchyrollAuth,
}));
vi.mock('../lib/crunchyroll-catalog.ts', () => ({ resolveDubInfo: api.resolveDubInfo }));
vi.mock('../lib/tracker.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/tracker.ts')>()),
  handleWatched: api.handleWatched,
}));

const { ALLOWED_BY_SENDER, classifySender, handleMessage, parseBackgroundMessage, REJECTED } = await import('../lib/background-handler.ts');
const storage = await import('../lib/storage.ts');

const ctx = { runtimeId: 'ext-id', popupUrl: 'chrome-extension://ext-id/popup.html' };
const APP = 'https://agustinluna98.github.io/anime-tracker/';
const sender = {
  popup: { id: 'ext-id', url: 'chrome-extension://ext-id/popup.html' },
  app: { id: 'ext-id', url: APP, frameId: 0, tab: { id: 1 } },
  crunchyroll: { id: 'ext-id', url: 'https://www.crunchyroll.com/watch/G1/x', frameId: 0, tab: { id: 2 } },
  netflix: { id: 'ext-id', url: 'https://www.netflix.com/watch/81', frameId: 0, tab: { id: 3 } },
};
const appSession = (sessionId = 'sess_aaaaaaaa', token = 'tok-1') => ({
  type: 'app-session',
  token,
  expiresAt: Date.now() + 3_600_000,
  sessionId,
});
const viewer = (id: number) => ({ id, name: `User ${id}`, avatar: null });

beforeEach(() => {
  fakeBrowser.reset();
  vi.clearAllMocks();
  api.fetchViewer.mockImplementation(async (token: string) => viewer(token === 'tok-2' ? 2 : 1));
});

describe('M2 · remitentes', () => {
  it('reconoce cada contexto por lo que informa el navegador', () => {
    expect(classifySender(sender.popup, ctx)).toBe('popup');
    expect(classifySender(sender.app, ctx)).toBe('app');
    expect(classifySender(sender.crunchyroll, ctx)).toBe('crunchyroll');
    expect(classifySender(sender.netflix, ctx)).toBe('netflix');
  });

  it('rechaza otra extensión, iframes, otras páginas y otras rutas del mismo dominio', () => {
    expect(classifySender({ ...sender.app, id: 'otra' }, ctx)).toBeNull();
    expect(classifySender({ ...sender.app, frameId: 3 }, ctx)).toBeNull();
    expect(classifySender({ ...sender.app, url: 'https://agustinluna98.github.io/otro/' }, ctx)).toBeNull();
    expect(classifySender({ ...sender.app, url: 'http://localhost:5173/' }, ctx)).toBeNull();
    expect(classifySender({ id: 'ext-id', url: 'chrome-extension://ext-id/otra.html' }, ctx)).toBeNull();
    expect(classifySender({ ...sender.netflix, url: 'https://evil.example/' }, ctx)).toBeNull();
  });

  it('cada contexto solo puede pedir sus operaciones', async () => {
    // La app no puede leer el estado ni desconectar; Netflix no puede pedir el historial.
    expect(await handleMessage({ type: 'get-status' }, sender.app, ctx)).toEqual(REJECTED);
    expect(await handleMessage({ type: 'crunchyroll-history', startPage: 1 }, sender.netflix, ctx)).toEqual(REJECTED);
    expect(await handleMessage(appSession(), sender.crunchyroll, ctx)).toEqual(REJECTED);
    expect(await handleMessage({ type: 'disconnect' }, sender.crunchyroll, ctx)).toEqual(REJECTED);
    expect(ALLOWED_BY_SENDER.app).not.toContain('get-status');
  });

  it('cada plataforma solo informa sus propios episodios', () => {
    const netflixPayload = { source: 'netflix', videoId: '81', show: 'Frieren', season: 1, episode: 3 };
    expect(parseBackgroundMessage({ type: 'episode-watched', payload: netflixPayload }, 'netflix')).not.toBeNull();
    expect(parseBackgroundMessage({ type: 'episode-watched', payload: netflixPayload }, 'crunchyroll')).toBeNull();
  });

  it('valida estructura, identificadores y tamaños', () => {
    expect(parseBackgroundMessage({ type: 'search-anime', query: 'x'.repeat(500) }, 'popup')).toBeNull();
    expect(parseBackgroundMessage({ type: 'search-anime', query: 42 }, 'popup')).toBeNull();
    expect(parseBackgroundMessage({ type: 'pick-anime', key: 'k', media: { id: -1, title: 'X' } }, 'popup')).toBeNull();
    expect(
      parseBackgroundMessage(
        { type: 'pick-anime', key: 'k', media: { id: 1, title: 'X', subtitle: null, format: null, year: null, episodes: 12, cover: 'javascript:alert(1)', siteUrl: null } },
        'popup',
      ),
    ).toBeNull();
    expect(parseBackgroundMessage({ type: 'dub-info', items: [{ anilistId: 'x' }] }, 'app')).toBeNull();
    expect(parseBackgroundMessage({ type: 'crunchyroll-history', startPage: 0 }, 'app')).toBeNull();
    expect(parseBackgroundMessage({ ...appSession(), expiresAt: Infinity }, 'app')).toBeNull();
    expect(parseBackgroundMessage({ type: 'episode-watched', payload: { source: 'crunchyroll', episodeId: '../x', fallback: null } }, 'crunchyroll')).toBeNull();
  });
});

describe('A3 · ciclo de sesión', () => {
  it('la app conecta la extensión y "Desconectar" la apaga sin que la app la reactive', async () => {
    expect(await handleMessage(appSession(), sender.app, ctx)).toEqual({ ok: true });
    expect((await storage.getAuth())?.viewer.id).toBe(1);

    await handleMessage({ type: 'disconnect' }, sender.popup, ctx);
    expect(await storage.getAuth()).toBeNull();
    expect(api.abortAniListRequests).toHaveBeenCalledWith('tok-1');
    expect(api.clearCrunchyrollAuth).toHaveBeenCalled();

    // Volver a la web (misma sesión) no la reconecta…
    expect(await handleMessage(appSession(), sender.app, ctx)).toEqual({ ok: false, blocked: true });
    expect(await storage.getAuth()).toBeNull();
    expect(await handleMessage({ type: 'get-status' }, sender.popup, ctx)).toMatchObject({ viewer: null, blocked: true });

    // …solo un login nuevo (otro id de sesión).
    expect(await handleMessage(appSession('sess_bbbbbbbb', 'tok-3'), sender.app, ctx)).toEqual({ ok: true });
    expect((await storage.getAuth())?.sessionId).toBe('sess_bbbbbbbb');
    expect(await storage.getBlockedSessions()).toEqual([]);
  });

  it('cerrar sesión en la app borra la credencial y cancela lo pendiente', async () => {
    await handleMessage(appSession(), sender.app, ctx);
    await handleMessage({ type: 'app-logout', sessionId: 'sess_aaaaaaaa' }, sender.app, ctx);
    expect(await storage.getAuth()).toBeNull();
    expect(api.abortAniListRequests).toHaveBeenCalledWith('tok-1');
    // Un cierre de otra sesión no afecta a la vigente.
    await handleMessage(appSession('sess_cccccccc', 'tok-2'), sender.app, ctx);
    await handleMessage({ type: 'app-logout', sessionId: 'sess_zzzzzzzz' }, sender.app, ctx);
    expect((await storage.getAuth())?.sessionId).toBe('sess_cccccccc');
  });

  it('un cambio de cuenta cancela lo pendiente de la anterior', async () => {
    await handleMessage(appSession(), sender.app, ctx);
    await handleMessage(appSession('sess_dddddddd', 'tok-2'), sender.app, ctx);
    expect(api.abortAniListRequests).toHaveBeenCalledWith('tok-1');
    expect((await storage.getAuth())?.viewer.id).toBe(2);
  });

  it('sin sesión no se registran episodios', async () => {
    const { handleWatched } = await vi.importActual<typeof import('../lib/tracker.ts')>('../lib/tracker.ts');
    expect(await handleWatched({ source: 'netflix', videoId: '1', show: 'X', season: 1, episode: 1 })).toMatchObject({ ok: false });
  });
});

describe('M1 · credencial de AniList', () => {
  it('se guarda en storage.session (no en local) y se borra si venció o es inválida', async () => {
    await handleMessage(appSession(), sender.app, ctx);
    expect(await fakeBrowser.storage.local.get('auth')).toEqual({});
    expect((await fakeBrowser.storage.session.get('auth')).auth).toMatchObject({ token: 'tok-1' });

    await fakeBrowser.storage.session.set({ auth: { token: 'x', expiresAt: Date.now() - 1, viewer: viewer(1), sessionId: null } });
    expect(await storage.getAuth()).toBeNull();
    expect(await fakeBrowser.storage.session.get('auth')).toEqual({});

    await fakeBrowser.storage.session.set({ auth: { token: 'x', expiresAt: 'mañana', viewer: viewer(1), sessionId: null } });
    expect(await storage.getAuth()).toBeNull();
  });

  it('borra el token y los datos sin dueño de versiones anteriores', async () => {
    await fakeBrowser.storage.local.set({ auth: { token: 'viejo' }, events: [{}], mappings: {}, unmatched: {}, done: ['a'] });
    await storage.dropLegacyData();
    expect(await fakeBrowser.storage.local.get(null)).toEqual({});
  });
});

describe('M3 · registros por cuenta', () => {
  it('cada cuenta ve solo su actividad y sin sesión no se muestra nada', async () => {
    await storage.addEvent(1, { at: 1, source: 'netflix', show: 'De la cuenta 1', episode: 1, result: 'saved', message: 'm' });
    await storage.putUnmatched(1, { key: 'k', source: 'netflix', show: 'X', season: 1, maxEpisode: 1, doneKeys: [], at: 1 });

    await handleMessage(appSession('sess_dddddddd', 'tok-2'), sender.app, ctx);
    expect(await handleMessage({ type: 'get-status' }, sender.popup, ctx)).toMatchObject({ viewer: { id: 2 }, events: [], unmatched: [] });

    await handleMessage({ type: 'app-logout', sessionId: null }, sender.app, ctx);
    expect(await handleMessage({ type: 'get-status' }, sender.popup, ctx)).toMatchObject({ viewer: null, events: [], unmatched: [] });

    await handleMessage(appSession(), sender.app, ctx);
    expect(await handleMessage({ type: 'get-status' }, sender.popup, ctx)).toMatchObject({ viewer: { id: 1 }, events: [{ show: 'De la cuenta 1' }] });
  });
});

describe('M7 · historial de Crunchyroll', () => {
  it('informa si quedó parcial y desde dónde seguir', async () => {
    api.fetchCrunchyrollHistory.mockResolvedValue({ items: [], status: 'partial', pagesRead: 3, nextPage: 4 });
    expect(await handleMessage({ type: 'crunchyroll-history', startPage: 1 }, sender.app, ctx)).toMatchObject({
      ok: true,
      status: 'partial',
      pagesRead: 3,
      nextPage: 4,
    });
  });
});

describe('Segunda ronda · A3: cierre durante la vinculación', () => {
  /** fetchViewer que queda esperando hasta que el test lo libere. */
  function deferredViewer() {
    const pending: { token: string; resolve: () => void }[] = [];
    api.fetchViewer.mockImplementation(
      (token: string) =>
        new Promise((resolve) => {
          pending.push({ token, resolve: () => resolve(viewer(token === 'tok-2' ? 2 : 1)) });
        }),
    );
    return (token: string) => pending.find((p) => p.token === token)!.resolve();
  }

  it('un cierre que llega mientras se verifica la identidad invalida la vinculación', async () => {
    const release = deferredViewer();
    const linking = handleMessage(appSession(), sender.app, ctx);
    await vi.waitFor(() => expect(api.fetchViewer).toHaveBeenCalled());
    await handleMessage({ type: 'app-logout', sessionId: 'sess_aaaaaaaa' }, sender.app, ctx);
    release('tok-1'); // la respuesta tardía de AniList
    expect(await linking).toMatchObject({ ok: false, stale: true });
    expect(await storage.getAuth()).toBeNull();
    expect(api.abortAniListRequests).toHaveBeenCalledWith('tok-1');
  });

  it('"Desconectar" durante la primera vinculación la invalida y bloquea esa sesión', async () => {
    const release = deferredViewer();
    const linking = handleMessage(appSession(), sender.app, ctx);
    await vi.waitFor(() => expect(api.fetchViewer).toHaveBeenCalled());
    await handleMessage({ type: 'disconnect' }, sender.popup, ctx);
    release('tok-1');
    expect(await linking).toMatchObject({ ok: false });
    expect(await storage.getAuth()).toBeNull();
    expect(await storage.getBlockedSessions()).toEqual(['sess_aaaaaaaa']);
  });

  it('la respuesta de la cuenta anterior, después de vincular la nueva, no la pisa', async () => {
    const release = deferredViewer();
    const first = handleMessage(appSession('sess_aaaaaaaa', 'tok-1'), sender.app, ctx);
    const second = handleMessage(appSession('sess_bbbbbbbb', 'tok-2'), sender.app, ctx);
    await vi.waitFor(() => expect(api.fetchViewer).toHaveBeenCalledTimes(2));
    release('tok-2');
    expect(await second).toEqual({ ok: true });
    release('tok-1');
    expect(await first).toMatchObject({ ok: false, stale: true });
    expect(await storage.getAuth()).toMatchObject({ token: 'tok-2', sessionId: 'sess_bbbbbbbb', viewer: { id: 2 } });
  });

  it('un cierre de otra sesión no cancela la vinculación en curso', async () => {
    const release = deferredViewer();
    const linking = handleMessage(appSession(), sender.app, ctx);
    await vi.waitFor(() => expect(api.fetchViewer).toHaveBeenCalled());
    await handleMessage({ type: 'app-logout', sessionId: 'sess_zzzzzzzz' }, sender.app, ctx);
    release('tok-1');
    expect(await linking).toEqual({ ok: true });
  });
});

describe('Segunda ronda · M2: elegir o descartar exige un pendiente de la cuenta y la plataforma', () => {
  const choice = { id: 7, title: 'X', subtitle: null, format: 'TV', year: 2024, episodes: 12, cover: null, siteUrl: null };

  beforeEach(async () => {
    await handleMessage(appSession(), sender.app, ctx);
    await storage.putUnmatched(1, { key: 'cr:S|1', source: 'crunchyroll', show: 'Serie', season: 1, maxEpisode: null, doneKeys: [], at: 1 });
  });

  it('Netflix no puede elegir ni descartar un pendiente de Crunchyroll', async () => {
    expect(await handleMessage({ type: 'pick-anime', key: 'cr:S|1', media: choice }, sender.netflix, ctx)).toMatchObject({ ok: false });
    expect(await handleMessage({ type: 'dismiss-unmatched', key: 'cr:S|1' }, sender.netflix, ctx)).toMatchObject({ ok: false });
    expect(await storage.getUnmatched(1)).toHaveLength(1);
    expect(await storage.getMapping(1, 'cr:S|1')).toBeNull();
  });

  it('sin pendiente no se guarda ninguna exclusión', async () => {
    expect(await handleMessage({ type: 'dismiss-unmatched', key: 'netflix:otra|1' }, sender.netflix, ctx)).toMatchObject({ ok: false });
    expect(await storage.getMapping(1, 'netflix:otra|1')).toBeNull();
  });

  it('Crunchyroll y el popup sí pueden, sobre un pendiente de esa cuenta', async () => {
    expect(await handleMessage({ type: 'pick-anime', key: 'cr:S|1', media: choice }, sender.crunchyroll, ctx)).toMatchObject({ ok: true });
    await storage.putUnmatched(1, { key: 'cr:T|1', source: 'crunchyroll', show: 'Otra', season: 1, maxEpisode: null, doneKeys: [], at: 2 });
    expect(await handleMessage({ type: 'dismiss-unmatched', key: 'cr:T|1' }, sender.popup, ctx)).toEqual({ ok: true });
    expect(await storage.getMapping(1, 'cr:T|1')).toMatchObject({ dismissed: true });
  });

  it('el pendiente de otra cuenta no cuenta', async () => {
    await handleMessage(appSession('sess_dddddddd', 'tok-2'), sender.app, ctx);
    expect(await handleMessage({ type: 'pick-anime', key: 'cr:S|1', media: choice }, sender.popup, ctx)).toMatchObject({ ok: false });
  });
});

describe('Tercera ronda · A3', () => {
  it('un cierre que llega antes de que empiece la verificación también invalida la vinculación', async () => {
    // Los dos mensajes llegan juntos: el cierre se procesa mientras la vinculación
    // todavía lee el almacenamiento (antes de consultar la identidad).
    const linking = handleMessage(appSession(), sender.app, ctx);
    const logout = handleMessage({ type: 'app-logout', sessionId: 'sess_aaaaaaaa' }, sender.app, ctx);
    await logout;
    expect(await linking).toMatchObject({ ok: false, stale: true });
    expect(await storage.getAuth()).toBeNull();
    expect(api.fetchViewer).not.toHaveBeenCalled(); // ni siquiera llegó a consultar AniList
  });

  it('"Desconectar" en medio del cambio A→B bloquea las dos y volver a la pestaña no reactiva nada', async () => {
    await handleMessage(appSession('sess_aaaaaaaa', 'tok-1'), sender.app, ctx); // cuenta A vinculada
    let releaseB!: () => void;
    api.fetchViewer.mockImplementationOnce(() => new Promise((r) => (releaseB = () => r(viewer(2)))));
    const linkingB = handleMessage(appSession('sess_bbbbbbbb', 'tok-2'), sender.app, ctx);
    await vi.waitFor(() => expect(api.fetchViewer).toHaveBeenCalledTimes(2));

    await handleMessage({ type: 'disconnect' }, sender.popup, ctx);
    releaseB();
    expect(await linkingB).toMatchObject({ ok: false });
    expect(await storage.getAuth()).toBeNull();
    expect((await storage.getBlockedSessions()).sort()).toEqual(['sess_aaaaaaaa', 'sess_bbbbbbbb']);

    // La pestaña de B (y la de A) recuperan el foco y vuelven a mandar su sesión.
    expect(await handleMessage(appSession('sess_bbbbbbbb', 'tok-2'), sender.app, ctx)).toEqual({ ok: false, blocked: true });
    expect(await handleMessage(appSession('sess_aaaaaaaa', 'tok-1'), sender.app, ctx)).toEqual({ ok: false, blocked: true });
    expect(await storage.getAuth()).toBeNull();
    expect(await handleMessage({ type: 'get-status' }, sender.popup, ctx)).toMatchObject({ viewer: null, blocked: true });

    // Solo un ingreso nuevo y autorizado vuelve a conectar (y levanta los bloqueos).
    expect(await handleMessage(appSession('sess_cccccccc', 'tok-3'), sender.app, ctx)).toEqual({ ok: true });
    expect(await storage.getBlockedSessions()).toEqual([]);
  });

  it('un pedido bloqueado no invalida otra vinculación legítima en curso', async () => {
    await storage.blockSessions(['sess_bbbbbbbb']);
    let releaseC!: () => void;
    api.fetchViewer.mockImplementationOnce(() => new Promise((r) => (releaseC = () => r(viewer(3)))));
    const linkingC = handleMessage(appSession('sess_cccccccc', 'tok-3'), sender.app, ctx);
    await vi.waitFor(() => expect(api.fetchViewer).toHaveBeenCalled());
    expect(await handleMessage(appSession('sess_bbbbbbbb', 'tok-2'), sender.app, ctx)).toEqual({ ok: false, blocked: true });
    releaseC();
    expect(await linkingC).toEqual({ ok: true });
  });

  it('lee el bloqueo guardado por la versión anterior', async () => {
    await fakeBrowser.storage.local.set({ blockedSession: 'sess_viejo00' });
    expect(await storage.isSessionBlocked('sess_viejo00')).toBe(true);
  });
});

describe('Cuarta ronda · A3: cambio de cuenta A→B', () => {
  const tracker = () => vi.importActual<typeof import('../lib/tracker.ts')>('../lib/tracker.ts');
  const watch = async () => (await tracker()).handleWatched({ source: 'netflix', videoId: '9', show: 'Frieren', season: 1, episode: 3 });

  it('suspende A apenas llega B; si B falla sigue suspendido; el reintento de B la reanuda', async () => {
    await handleMessage(appSession('sess_aaaaaaaa', 'tok-1'), sender.app, ctx);
    expect((await storage.getAuth())?.token).toBe('tok-1');

    // 1. Verificación lenta de B: A queda suspendida y cancelada antes de consultar AniList.
    let fail!: (e: Error) => void;
    api.fetchViewer.mockImplementationOnce(() => new Promise((_, reject) => (fail = reject)));
    const slow = handleMessage(appSession('sess_bbbbbbbb', 'tok-2'), sender.app, ctx);
    await vi.waitFor(() => expect(api.fetchViewer).toHaveBeenCalledTimes(2));
    expect(api.abortAniListRequests).toHaveBeenCalledWith('tok-1');
    expect(await storage.getAuth()).toBeNull();
    expect(await watch()).toMatchObject({ ok: false }); // no se marca nada en A en el medio

    // 2. La verificación de B falla: no se vuelve a A ni se usa B.
    fail(new Error('AniList no respondió'));
    await expect(slow).rejects.toThrow('AniList no respondió');
    expect(await storage.getAuth()).toBeNull();
    expect(await watch()).toMatchObject({ ok: false });

    // 3. Reintento de B (la pestaña vuelve a sincronizar): ahora sí, solo B.
    expect(await handleMessage(appSession('sess_bbbbbbbb', 'tok-2'), sender.app, ctx)).toEqual({ ok: true });
    expect(await storage.getAuth()).toMatchObject({ token: 'tok-2', sessionId: 'sess_bbbbbbbb', viewer: { id: 2 } });
  });

  it('A no se reactiva sola después de una verificación fallida de B', async () => {
    await handleMessage(appSession('sess_aaaaaaaa', 'tok-1'), sender.app, ctx);
    api.fetchViewer.mockRejectedValueOnce(new Error('falla temporal'));
    await expect(handleMessage(appSession('sess_bbbbbbbb', 'tok-2'), sender.app, ctx)).rejects.toThrow();
    // Lo único que la vuelve a conectar es un ingreso válido (acá, la misma A si la app la vuelve a activar).
    expect(await storage.getAuth()).toBeNull();
  });

  it('"Desconectar" mientras se verifica B bloquea A y B aunque A ya esté suspendida', async () => {
    await handleMessage(appSession('sess_aaaaaaaa', 'tok-1'), sender.app, ctx);
    let release!: () => void;
    api.fetchViewer.mockImplementationOnce(() => new Promise((r) => (release = () => r(viewer(2)))));
    const linking = handleMessage(appSession('sess_bbbbbbbb', 'tok-2'), sender.app, ctx);
    await vi.waitFor(async () => expect(await storage.getAuth()).toBeNull()); // A ya suspendida
    await handleMessage({ type: 'disconnect' }, sender.popup, ctx);
    release();
    expect(await linking).toMatchObject({ ok: false });
    expect((await storage.getBlockedSessions()).sort()).toEqual(['sess_aaaaaaaa', 'sess_bbbbbbbb']);
  });
});

describe('Quinta ronda · A3: desconectar con la verificación en espera o fallida', () => {
  it('"Desconectar" después de que falla la verificación de B bloquea A y B; volver a la pestaña no reactiva nada', async () => {
    await handleMessage(appSession('sess_aaaaaaaa', 'tok-1'), sender.app, ctx);
    api.fetchViewer.mockRejectedValueOnce(new Error('AniList no respondió'));
    await expect(handleMessage(appSession('sess_bbbbbbbb', 'tok-2'), sender.app, ctx)).rejects.toThrow();
    expect(await handleMessage({ type: 'get-status' }, sender.popup, ctx)).toMatchObject({ viewer: null, pending: true });

    await handleMessage({ type: 'disconnect' }, sender.popup, ctx);
    expect((await storage.getBlockedSessions()).sort()).toEqual(['sess_aaaaaaaa', 'sess_bbbbbbbb']);
    expect(await storage.getTransition()).toEqual([]);

    // La pestaña de B recupera el foco (y la de A también): siguen apagadas.
    expect(await handleMessage(appSession('sess_bbbbbbbb', 'tok-2'), sender.app, ctx)).toEqual({ ok: false, blocked: true });
    expect(await handleMessage(appSession('sess_aaaaaaaa', 'tok-1'), sender.app, ctx)).toEqual({ ok: false, blocked: true });
    expect(await storage.getAuth()).toBeNull();
    expect(await handleMessage({ type: 'get-status' }, sender.popup, ctx)).toMatchObject({ viewer: null, pending: false, blocked: true });

    // Solo un ingreso nuevo reconecta.
    expect(await handleMessage(appSession('sess_cccccccc', 'tok-3'), sender.app, ctx)).toEqual({ ok: true });
  });

  it('sin desconectar, el reintento de B la conecta y deja de estar pendiente', async () => {
    await handleMessage(appSession('sess_aaaaaaaa', 'tok-1'), sender.app, ctx);
    api.fetchViewer.mockRejectedValueOnce(new Error('falla temporal'));
    await expect(handleMessage(appSession('sess_bbbbbbbb', 'tok-2'), sender.app, ctx)).rejects.toThrow();
    expect(await handleMessage(appSession('sess_bbbbbbbb', 'tok-2'), sender.app, ctx)).toEqual({ ok: true });
    expect(await handleMessage({ type: 'get-status' }, sender.popup, ctx)).toMatchObject({ viewer: { id: 2 }, pending: false });
    expect(await storage.getTransition()).toEqual([]);
  });

  it('cerrar sesión de B en la app después del fallo la saca de la transición', async () => {
    api.fetchViewer.mockRejectedValueOnce(new Error('falla'));
    await expect(handleMessage(appSession('sess_bbbbbbbb', 'tok-2'), sender.app, ctx)).rejects.toThrow();
    expect(await storage.getTransition()).toEqual(['sess_bbbbbbbb']);
    await handleMessage({ type: 'app-logout', sessionId: 'sess_bbbbbbbb' }, sender.app, ctx);
    expect(await handleMessage({ type: 'get-status' }, sender.popup, ctx)).toMatchObject({ pending: false });
  });
});
