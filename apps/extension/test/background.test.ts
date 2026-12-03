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
    expect(await storage.getBlockedSession()).toBeNull();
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
