import { APP_SESSION_ID_KEY, APP_TOKEN_KEY, BRIDGE_FROM_APP } from '@anime-tracker/core';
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
  const fromPage = (data: Record<string, unknown>, opts: { source?: unknown; origin?: string } = {}) =>
    fire('message', { source: opts.source ?? win, origin: opts.origin ?? win.location.origin, data: { source: BRIDGE_FROM_APP, ...data } });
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
