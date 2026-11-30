import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';

let crGet: typeof import('../lib/crunchyroll-api.ts').crGet;

const FOUR_MIN = 4 * 60 * 1000;

beforeEach(async () => {
  fakeBrowser.reset();
  // El token vive en una variable del módulo: cada test arranca con el módulo nuevo.
  vi.resetModules();
  ({ crGet } = await import('../lib/crunchyroll-api.ts'));
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{"data":[]}', { status: 200 })));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('crGet sin permiso para abrir pestañas', () => {
  it('sin token reciente devuelve null y no abre nada', async () => {
    const create = vi.spyOn(fakeBrowser.tabs, 'create');
    await fakeBrowser.storage.session.set({ crAuth: { token: 'x', capturedAt: Date.now() - FOUR_MIN - 1, accountId: null } });
    expect(await crGet('https://www.crunchyroll.com/content/v2/x', { allowOpenTab: false })).toBeNull();
    expect(create).not.toHaveBeenCalled();
  });

  it('nunca abre una pestaña aunque el token venza justo en el medio', async () => {
    const create = vi.spyOn(fakeBrowser.tabs, 'create');
    const t0 = 1_000_000_000;
    await fakeBrowser.storage.session.set({ crAuth: { token: 'x', capturedAt: t0 - FOUR_MIN + 1, accountId: null } });
    // El primer chequeo ve el token fresco; un instante después ya venció.
    let calls = 0;
    vi.spyOn(Date, 'now').mockImplementation(() => (calls++ === 0 ? t0 : t0 + 10));
    const result = await crGet('https://www.crunchyroll.com/content/v2/x', { allowOpenTab: false });
    expect(create).not.toHaveBeenCalled();
    expect(result).toEqual({ status: 200, body: { data: [] } });
  });

  it('con un 401 devuelve null sin abrir pestañas', async () => {
    const create = vi.spyOn(fakeBrowser.tabs, 'create');
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 401 })));
    await fakeBrowser.storage.session.set({ crAuth: { token: 'x', capturedAt: Date.now(), accountId: null } });
    expect(await crGet('https://www.crunchyroll.com/content/v2/x', { allowOpenTab: false })).toBeNull();
    expect(create).not.toHaveBeenCalled();
  });
});
