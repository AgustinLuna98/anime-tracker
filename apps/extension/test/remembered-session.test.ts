import { APP_REMEMBERED_SESSION_KEY, APP_SESSION_ID_KEY, APP_TOKEN_KEY, BRIDGE_FROM_APP_V2 } from '@anime-tracker/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';

const api = vi.hoisted(() => ({ fetchViewer: vi.fn(), abortAniListRequests: vi.fn() }));
vi.mock('@anime-tracker/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@anime-tracker/core')>()),
  fetchViewer: api.fetchViewer,
  abortAniListRequests: api.abortAniListRequests,
}));

const { startAppBridge } = await import('../lib/app-bridge.ts');
const { handleMessage } = await import('../lib/background-handler.ts');
const storage = await import('../lib/storage.ts');

const APP = 'https://agustinluna98.github.io/anime-tracker/';
const ctx = { runtimeId: 'ext-id', popupUrl: 'chrome-extension://ext-id/popup.html' };
const appSender = { id: 'ext-id', url: APP, frameId: 0, tab: { id: 1 } };
const popupSender = { id: 'ext-id', url: 'chrome-extension://ext-id/popup.html' };
const session = (sessionId: string, token: string) => ({ token, expiresAt: Date.now() + 3_600_000, sessionId });

/** Una pestaña de la app: localStorage compartido entre pestañas, sessionStorage propio. */
function tab(local: Map<string, string>) {
  const listeners = new Map<string, Set<(e: unknown) => void>>();
  const own = new Map<string, string>();
  const win = {
    location: { href: APP, origin: new URL(APP).origin },
    localStorage: { getItem: (k: string) => local.get(k) ?? null },
    sessionStorage: { getItem: (k: string) => own.get(k) ?? null },
    addEventListener: (t: string, l: (e: unknown) => void) => {
      if (!listeners.has(t)) listeners.set(t, new Set());
      listeners.get(t)!.add(l);
    },
    removeEventListener: (t: string, l: (e: unknown) => void) => listeners.get(t)?.delete(l),
    postMessage: () => undefined,
    top: null as unknown,
  };
  win.top = win;
  const fire = async (type: string, event: unknown) => {
    for (const l of listeners.get(type) ?? []) await l(event);
  };
  return { win: win as unknown as Window, own, fire };
}

let stops: (() => void)[] = [];
let local: Map<string, string>;
const sent: { type: string; sessionId?: string; token?: string }[] = [];

function open() {
  const t = tab(local);
  const send = async (m: Parameters<typeof handleMessage>[0]) => {
    sent.push(m as never);
    return handleMessage(m, appSender, ctx); // proceso de fondo real
  };
  stops.push(startAppBridge({ win: t.win, send: send as never, consent: async () => true, version: '0.5.0' }));
  return t;
}

beforeEach(() => {
  fakeBrowser.reset();
  vi.clearAllMocks();
  local = new Map();
  sent.length = 0;
  api.fetchViewer.mockImplementation(async (token: string) => ({ id: token === 'tok-b' ? 2 : 1, name: token, avatar: null }));
});
afterEach(() => {
  for (const stop of stops) stop();
  stops = [];
});

describe('Recordarme en este dispositivo', () => {
  it('conecta con la sesión recordada si es la activa', async () => {
    local.set(APP_REMEMBERED_SESSION_KEY, JSON.stringify(session('sess_aaaaaaaa', 'tok-a')));
    local.set(APP_SESSION_ID_KEY, 'sess_aaaaaaaa');
    open();
    await vi.waitFor(async () => expect(await storage.getAuth()).toMatchObject({ token: 'tok-a', sessionId: 'sess_aaaaaaaa' }));
  });

  it('ignora la clave anterior y una recordada que no es la activa', async () => {
    local.set(APP_TOKEN_KEY, JSON.stringify(session('sess_viejaaaa', 'tok-viejo'))); // lo que leía la 0.4.0
    local.set(APP_REMEMBERED_SESSION_KEY, JSON.stringify(session('sess_aaaaaaaa', 'tok-a')));
    local.set(APP_SESSION_ID_KEY, 'sess_otraaaaa');
    open();
    await new Promise((r) => setTimeout(r, 20));
    expect(sent.filter((m) => m.type === 'app-session')).toEqual([]);
    expect(await storage.getAuth()).toBeNull();
  });

  it('la sesión de esta pestaña sigue funcionando sin recordar', async () => {
    local.set(APP_SESSION_ID_KEY, 'sess_aaaaaaaa');
    const t = tab(local);
    t.own.set(APP_TOKEN_KEY, JSON.stringify(session('sess_aaaaaaaa', 'tok-a')));
    stops.push(startAppBridge({ win: t.win, send: ((m: never) => handleMessage(m, appSender, ctx)) as never, consent: async () => true, version: '0.5.0' }));
    await vi.waitFor(async () => expect(await storage.getAuth()).toMatchObject({ token: 'tok-a' }));
  });

  it('sincroniza entre pestañas un inicio de sesión y una renovación del token recordado', async () => {
    const other = open(); // pestaña abierta sin sesión todavía
    local.set(APP_REMEMBERED_SESSION_KEY, JSON.stringify(session('sess_aaaaaaaa', 'tok-a')));
    local.set(APP_SESSION_ID_KEY, 'sess_aaaaaaaa');
    await other.fire('storage', { key: APP_SESSION_ID_KEY, oldValue: null, newValue: 'sess_aaaaaaaa' });
    await vi.waitFor(async () => expect(await storage.getAuth()).toMatchObject({ token: 'tok-a' }));

    local.set(APP_REMEMBERED_SESSION_KEY, JSON.stringify(session('sess_aaaaaaaa', 'tok-a2')));
    await other.fire('storage', { key: APP_REMEMBERED_SESSION_KEY, oldValue: '…', newValue: '…' });
    await vi.waitFor(async () => expect(await storage.getAuth()).toMatchObject({ token: 'tok-a2', sessionId: 'sess_aaaaaaaa' }));
  });

  it('cerrar sesión en otra pestaña desconecta', async () => {
    local.set(APP_REMEMBERED_SESSION_KEY, JSON.stringify(session('sess_aaaaaaaa', 'tok-a')));
    local.set(APP_SESSION_ID_KEY, 'sess_aaaaaaaa');
    const t = open();
    await vi.waitFor(async () => expect(await storage.getAuth()).not.toBeNull());
    local.delete(APP_SESSION_ID_KEY);
    local.delete(APP_REMEMBERED_SESSION_KEY);
    await t.fire('storage', { key: APP_SESSION_ID_KEY, oldValue: 'sess_aaaaaaaa', newValue: null });
    await vi.waitFor(async () => expect(await storage.getAuth()).toBeNull());
  });

  it('una sesión recordada desconectada desde el popup no se reactiva al sincronizar ni al volver el foco', async () => {
    local.set(APP_REMEMBERED_SESSION_KEY, JSON.stringify(session('sess_aaaaaaaa', 'tok-a')));
    local.set(APP_SESSION_ID_KEY, 'sess_aaaaaaaa');
    const t = open();
    await vi.waitFor(async () => expect(await storage.getAuth()).not.toBeNull());
    await handleMessage({ type: 'disconnect' }, popupSender, ctx);

    await t.fire('focus', {});
    local.set(APP_REMEMBERED_SESSION_KEY, JSON.stringify(session('sess_aaaaaaaa', 'tok-a3'))); // renovación del mismo id
    await t.fire('storage', { key: APP_REMEMBERED_SESSION_KEY, oldValue: '…', newValue: '…' });
    await new Promise((r) => setTimeout(r, 20));
    expect(await storage.getAuth()).toBeNull();

    // Un ingreso nuevo (otro id) sí vuelve a conectar.
    local.set(APP_REMEMBERED_SESSION_KEY, JSON.stringify(session('sess_bbbbbbbb', 'tok-b')));
    local.set(APP_SESSION_ID_KEY, 'sess_bbbbbbbb');
    await t.fire('storage', { key: APP_SESSION_ID_KEY, oldValue: 'sess_aaaaaaaa', newValue: 'sess_bbbbbbbb' });
    await vi.waitFor(async () => expect(await storage.getAuth()).toMatchObject({ sessionId: 'sess_bbbbbbbb' }));
  });

  it('mantiene el protocolo 2: los mensajes operativos usan el source nuevo', async () => {
    expect(BRIDGE_FROM_APP_V2).toBe('anime-tracker-app/2');
  });
});
