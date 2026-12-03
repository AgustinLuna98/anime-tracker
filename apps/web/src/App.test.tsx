import * as core from '@anime-tracker/core';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from './App.tsx';
import { SESSION_ID_KEY } from './auth.ts';

vi.mock('@anime-tracker/core', async (original) => ({
  ...(await original<typeof core>()), fetchViewer: vi.fn(), abortAniListRequests: vi.fn(),
}));

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let client: QueryClient;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  host = document.createElement('div');
  root = createRoot(host);
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});
afterEach(() => { act(() => root.unmount()); client.clear(); onlineManager.setOnline(true); vi.unstubAllGlobals(); });
function session() {
  localStorage.setItem(SESSION_ID_KEY, 'sesion-prueba');
  sessionStorage.setItem('anime-tracker.token', JSON.stringify({ token: 'ficticio', expiresAt: Date.now() + 50000, sessionId: 'sesion-prueba' }));
}
async function render() {
  await act(async () => root.render(<QueryClientProvider client={client}><App /></QueryClientProvider>));
}

it('muestra el error y el reintento aunque la consulta esté pausada sin conexión', async () => {
  session();
  onlineManager.setOnline(false);
  await render();
  expect(host.querySelector('[role=alert]')?.textContent).toContain('Sin conexión');
  expect(host.textContent).toContain('Reintentar');
  expect(core.fetchViewer).not.toHaveBeenCalled();
});

it('permite reintentar un 429 y refleja el cierre desde otra pestaña', async () => {
  session();
  vi.mocked(core.fetchViewer).mockRejectedValue(new core.AniListError('Pausa', 429));
  await render();
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
  expect(host.textContent).toContain('AniList limitó las consultas');
  await act(async () => host.querySelector('button')!.click());
  expect(core.fetchViewer).toHaveBeenCalledTimes(2);
  localStorage.removeItem(SESSION_ID_KEY);
  act(() => window.dispatchEvent(new StorageEvent('storage', { key: SESSION_ID_KEY })));
  expect(host.textContent).toContain('Anime Tracker');
  expect(core.abortAniListRequests).toHaveBeenCalledWith('ficticio');
});

it('muestra la pausa de cuota mientras el perfil sigue pendiente y el token vence en la pestaña abierta', async () => {
  vi.useFakeTimers();
  try {
    session();
    let notify!: (pause: core.RateLimitPause | null) => void;
    vi.spyOn(core, 'onRateLimitPause').mockImplementation(listener => {
      notify = listener;
      return () => {};
    });
    vi.mocked(core.fetchViewer).mockImplementationOnce(() => new Promise(() => {}));
    await render();
    expect(host.textContent).toContain('Conectando');
    act(() => notify({ reason: 'rate-limit', until: Date.now() + 60_000 }));
    expect(host.querySelector('[role=alert]')?.textContent).toContain('limitó las consultas');
    expect(host.textContent).toContain('Reintentar');
    await act(async () => vi.advanceTimersByTimeAsync(50_001));
    expect(host.textContent).toContain('Anime Tracker');
    expect(sessionStorage.getItem('anime-tracker.token')).toBeNull();
    expect(core.abortAniListRequests).toHaveBeenCalledWith('ficticio');
  } finally {
    vi.useRealTimers();
  }
});

it('solo cierra la sesión que recibió el 401 aunque provenga de otra consulta', async () => {
  session();
  core.configureAniListClient({ minIntervalMs: 0 });
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 401 })));
  vi.mocked(core.fetchViewer).mockImplementationOnce(() => new Promise(() => {}));
  await render();
  await act(async () => {
    await expect(core.fetchListProgress('otra-sesion', 1)).rejects.toMatchObject({ status: 401 });
  });
  expect(host.textContent).toContain('Conectando');
  await act(async () => {
    await expect(core.fetchListProgress('ficticio', 1)).rejects.toMatchObject({ status: 401 });
  });
  expect(host.textContent).toContain('Anime Tracker');
  expect(sessionStorage.getItem('anime-tracker.token')).toBeNull();
  expect(core.abortAniListRequests).toHaveBeenCalledWith('ficticio');
});

it('explica por qué un Client ID inválido no se guarda', async () => {
  await render();
  const input = host.querySelector('input')!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'abc');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
  expect(host.querySelector('[role=alert]')?.textContent).toContain('solo números');
  expect(localStorage.getItem('anime-tracker.client-id')).toBeNull();
});

it('muestra cómo retirar la extensión anterior incluso después de cerrar sesión', async () => {
  await render();
  act(() => window.dispatchEvent(new MessageEvent('message', { source: window, origin: location.origin,
    data: { source: core.BRIDGE_FROM_EXT, type: 'hello', version: '0.4.0' } })));
  const notice = host.querySelector('aside')!;
  expect(notice.querySelector('summary')?.textContent).toBe('Actualizá la extensión');
  expect(notice.textContent).toContain('Desconectar');
  expect(notice.textContent).toContain('revocá el acceso');
  expect(notice.querySelector('a[download]')?.getAttribute('href')).toContain('anime-tracker-extension.zip');
});
