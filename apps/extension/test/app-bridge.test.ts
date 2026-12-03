import { APP_SESSION_ID_KEY, APP_TOKEN_KEY, BRIDGE_FROM_APP, BRIDGE_FROM_APP_V2, BRIDGE_FROM_EXT, BRIDGE_FROM_EXT_V2, BRIDGE_PROTOCOL } from '@anime-tracker/core';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { startAppBridge } from '../lib/app-bridge.ts';
import { appMatches, appUrls, isAppUrl } from '../lib/config.ts';
import type { BackgroundMessage } from '../lib/messages.ts';

const APP = 'https://agustinluna98.github.io/anime-tracker/';
const session = (sessionId = 'sess_aaaaaaaa', token = 'tok-1') => ({ token, expiresAt: Date.now() + 3_600_000, sessionId });

let stop: () => void = () => undefined;
let send: Mock<(m: BackgroundMessage) => Promise<unknown>>;

function fakeWindow(url = APP, { top = true } = {}) {
  const listeners = new Map<string, Set<(e: unknown) => void>>();
  const local = new Map<string, string>();
  const sessionStore = new Map<string, string>();
  const posted: unknown[] = [];
  const win = {
    location: { href: url, origin: new URL(url).origin },
    localStorage: { getItem: (k: string) => local.get(k) ?? null, setItem: (k: string, v: string) => void local.set(k, v), removeItem: (k: string) => void local.delete(k) },
    sessionStorage: { getItem: (k: string) => sessionStore.get(k) ?? null, setItem: (k: string, v: string) => void sessionStore.set(k, v) },
    addEventListener: (t: string, l: (e: unknown) => void) => {
      if (!listeners.has(t)) listeners.set(t, new Set());
      listeners.get(t)!.add(l);
    },
    removeEventListener: (t: string, l: (e: unknown) => void) => listeners.get(t)?.delete(l),
    postMessage: (data: unknown) => void posted.push(data),
    top: null as unknown,
  };
  win.top = top ? win : {};
  const fire = async (type: string, event: unknown) => {
    for (const l of listeners.get(type) ?? []) await l(event);
  };
  const fromPage = (data: Record<string, unknown>, opts: { source?: unknown; origin?: string; from?: string } = {}) =>
    fire('message', {
      source: opts.source ?? win,
      origin: opts.origin ?? win.location.origin,
      data: { source: opts.from ?? BRIDGE_FROM_APP_V2, ...data },
    });
  const login = (s = session()) => {
    sessionStore.set(APP_TOKEN_KEY, JSON.stringify(s));
    local.set(APP_SESSION_ID_KEY, s.sessionId);
  };
  return { win: win as unknown as Window, fire, fromPage, login, local, sessionStore, posted };
}

beforeEach(() => {
  fakeBrowser.reset();
  send = vi.fn(async (m: BackgroundMessage) => (m.type === 'crunchyroll-history' ? { ok: true, groups: [], total: 0, status: 'empty', pagesRead: 1, nextPage: null } : { ok: true }));
});
afterEach(() => stop());

const start = (w: ReturnType<typeof fakeWindow>, consent: () => Promise<boolean> = async () => true) =>
  (stop = startAppBridge({ win: w.win, send, consent, version: '0.5.0' }));
const sent = (type: string) => send.mock.calls.map(([m]) => m).filter((m) => m.type === type) as Record<string, unknown>[];

describe('A2 · solo la app publicada', () => {
  it('el build de producción no admite localhost', () => {
    expect(appUrls()).toEqual([APP]);
    expect(appMatches()).toEqual([`${APP}*`]);
    expect(isAppUrl('http://localhost:5173/')).toBe(false);
    expect(isAppUrl('https://agustinluna98.github.io/otro-proyecto/')).toBe(false);
    expect(isAppUrl('https://agustinluna98.github.io.evil.com/anime-tracker/')).toBe(false);
    expect(isAppUrl(`${APP}#/importar`)).toBe(true);
  });

  it('no corre en un iframe ni fuera de la app', () => {
    const framed = fakeWindow(APP, { top: false });
    framed.login();
    start(framed);
    const other = fakeWindow('http://localhost:5173/');
    other.login();
    start(other);
    expect(send).not.toHaveBeenCalled();
    expect(framed.posted).toEqual([]);
    expect(other.posted).toEqual([]);
  });

  it('ignora mensajes de otra ventana u otro origen', async () => {
    const w = fakeWindow();
    start(w);
    send.mockClear();
    await w.fromPage({ type: 'crunchyroll-history', requestId: 'r1' }, { source: {} });
    await w.fromPage({ type: 'crunchyroll-history', requestId: 'r1' }, { origin: 'https://evil.example' });
    expect(send).not.toHaveBeenCalled();
  });

  it('el historial solo se lee si la persona lo permite en el aviso de la extensión', async () => {
    const w = fakeWindow();
    start(w, async () => false);
    await w.fromPage({ type: 'crunchyroll-history', requestId: 'r1' });
    expect(sent('crunchyroll-history')).toEqual([]);
    expect(w.posted.at(-1)).toMatchObject({ type: 'crunchyroll-history-result', requestId: 'r1', ok: false, code: 'denied' });

    stop();
    const allowed = fakeWindow();
    start(allowed, async () => true);
    await allowed.fromPage({ type: 'crunchyroll-history', requestId: 'r2', startPage: 3 });
    expect(sent('crunchyroll-history')).toEqual([{ type: 'crunchyroll-history', startPage: 3 }]);
    expect(allowed.posted.at(-1)).toMatchObject({ requestId: 'r2', ok: true, status: 'empty' });
  });
});

describe('A3 · la sesión de la app manda', () => {
  it('conecta solo con la sesión activa y válida de la pestaña', async () => {
    const w = fakeWindow();
    w.login();
    start(w);
    expect(sent('app-session')).toMatchObject([{ token: 'tok-1', sessionId: 'sess_aaaaaaaa' }]);

    send.mockClear();
    w.local.set(APP_SESSION_ID_KEY, 'sess_otraotra'); // la pestaña tiene una sesión vieja
    await w.fire('focus', {});
    expect(sent('app-session')).toEqual([]);
  });

  it('un token vencido o con vencimiento inválido no conecta', async () => {
    const w = fakeWindow();
    w.login({ ...session(), expiresAt: Date.now() - 1 });
    start(w);
    w.sessionStore.set(APP_TOKEN_KEY, JSON.stringify({ ...session(), expiresAt: 0 }));
    await w.fire('focus', {});
    expect(sent('app-session')).toEqual([]);
  });

  it('cerrar sesión en la app avisa a la extensión', async () => {
    const w = fakeWindow();
    w.login();
    start(w);
    await w.fromPage({ type: 'session-logout', sessionId: 'sess_aaaaaaaa' });
    expect(sent('app-logout')).toEqual([{ type: 'app-logout', sessionId: 'sess_aaaaaaaa' }]);
  });

  it('cerrar sesión en otra pestaña (evento storage) también', async () => {
    const w = fakeWindow();
    w.login();
    start(w);
    await w.fire('storage', { key: APP_SESSION_ID_KEY, oldValue: 'sess_aaaaaaaa', newValue: null });
    expect(sent('app-logout')).toEqual([{ type: 'app-logout', sessionId: 'sess_aaaaaaaa' }]);
  });

  it('al volver a la pestaña sin sesión activa, desconecta', async () => {
    const w = fakeWindow();
    w.login();
    start(w);
    w.local.delete(APP_SESSION_ID_KEY);
    await w.fire('focus', {});
    expect(sent('app-logout')).toEqual([{ type: 'app-logout', sessionId: null }]);
  });

  it('la página ya no puede mandar un token directo', async () => {
    const w = fakeWindow();
    start(w);
    send.mockClear();
    await w.fromPage({ type: 'set-token', token: 'robado', expiresAt: Date.now() + 1000 });
    expect(send).not.toHaveBeenCalled();
  });
});

describe('Segunda ronda · protocolo y confirmación por pedido', () => {
  it('el saludo trae la versión de protocolo y las respuestas usan el source nuevo', async () => {
    const w = fakeWindow();
    start(w);
    expect(w.posted[0]).toEqual({ source: BRIDGE_FROM_EXT, type: 'hello', version: '0.5.0', protocol: BRIDGE_PROTOCOL });
    await w.fromPage({ type: 'ping' }, { from: BRIDGE_FROM_APP }); // descubrimiento compatible con la web
    expect(w.posted.at(-1)).toMatchObject({ type: 'hello', protocol: BRIDGE_PROTOCOL });
    await w.fromPage({ type: 'crunchyroll-history', requestId: 'r1' });
    expect(w.posted.at(-1)).toMatchObject({ source: BRIDGE_FROM_EXT_V2, type: 'crunchyroll-history-result' });
  });

  it('los mensajes operativos con el source anterior se ignoran', async () => {
    const w = fakeWindow();
    w.login();
    start(w);
    send.mockClear();
    await w.fromPage({ type: 'crunchyroll-history', requestId: 'r1' }, { from: BRIDGE_FROM_APP });
    await w.fromPage({ type: 'session-logout', sessionId: 'sess_aaaaaaaa' }, { from: BRIDGE_FROM_APP });
    await w.fromPage({ type: 'dub-info', requestId: 'r2', items: [], allowOpenTab: false }, { from: BRIDGE_FROM_APP });
    expect(send).not.toHaveBeenCalled();
  });

  it('una confirmación vale para un solo pedido: páginas distintas preguntan aparte', async () => {
    const w = fakeWindow();
    const answers = [true, false];
    const consent = vi.fn(async () => answers.shift()!);
    start(w, consent);
    await Promise.all([
      w.fromPage({ type: 'crunchyroll-history', requestId: 'a', startPage: 1 }),
      w.fromPage({ type: 'crunchyroll-history', requestId: 'b', startPage: 51 }),
    ]);
    expect(consent).toHaveBeenCalledTimes(2);
    expect(sent('crunchyroll-history')).toEqual([{ type: 'crunchyroll-history', startPage: 1 }]);
    const results = w.posted.filter((p) => (p as { type?: string }).type === 'crunchyroll-history-result') as Record<string, unknown>[];
    expect(results.find((r) => r.requestId === 'a')).toMatchObject({ ok: true });
    expect(results.find((r) => r.requestId === 'b')).toMatchObject({ ok: false, code: 'denied' });
  });

  it('pedidos idénticos en curso comparten una confirmación y una sola lectura', async () => {
    const w = fakeWindow();
    let release!: (v: boolean) => void;
    const consent = vi.fn(() => new Promise<boolean>((r) => (release = r)));
    start(w, consent);
    const a = w.fromPage({ type: 'crunchyroll-history', requestId: 'a', startPage: 1 });
    const b = w.fromPage({ type: 'crunchyroll-history', requestId: 'b', startPage: 1 });
    release(true);
    await Promise.all([a, b]);
    expect(consent).toHaveBeenCalledTimes(1);
    expect(sent('crunchyroll-history')).toHaveLength(1);
    const ids = w.posted.filter((p) => (p as { type?: string }).type === 'crunchyroll-history-result').map((p) => (p as { requestId: string }).requestId);
    expect(ids.sort()).toEqual(['a', 'b']);
    // Terminada esa lectura, un pedido nuevo vuelve a preguntar.
    const c = w.fromPage({ type: 'crunchyroll-history', requestId: 'c', startPage: 1 });
    release(false);
    await c;
    expect(consent).toHaveBeenCalledTimes(2);
  });
});
