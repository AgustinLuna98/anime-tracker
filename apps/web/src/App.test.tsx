import * as core from '@anime-tracker/core';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from './App.tsx';
import { REMEMBERED_KEY, SESSION_ID_KEY } from './auth.ts';
import { SEASON_CACHE_PREFIX } from './calendar.ts';

vi.mock('@anime-tracker/core', async (original) => ({
  ...(await original<typeof core>()),
  fetchViewer: vi.fn(),
  abortAniListRequests: vi.fn(),
  fetchWatching: vi.fn(),
  fetchMediaDetail: vi.fn(),
  fetchFirstActivityAt: vi.fn(),
  fetchYearEntries: vi.fn(),
  fetchSummaryMedia: vi.fn(),
  fetchLifetimeStats: vi.fn(),
  readYearActivities: vi.fn(),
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
  localStorage.setItem(REMEMBERED_KEY, JSON.stringify({ token: 'ficticio', expiresAt: Date.now() + 50000, sessionId: 'sesion-prueba' }));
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
    expect(host.querySelector('button')?.textContent).toBe('Reintentando en 60 s');
    expect(host.querySelector('button')?.disabled).toBe(true);
    await act(async () => vi.advanceTimersByTimeAsync(50_001));
    expect(host.textContent).toContain('Anime Tracker');
    expect(localStorage.getItem(REMEMBERED_KEY)).toBeNull();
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
  expect(localStorage.getItem(REMEMBERED_KEY)).toBeNull();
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
  expect(notice.querySelector('summary')?.textContent).toContain('Actualizá la extensión');
  expect(notice.textContent).toContain('Desconectar');
  expect(notice.textContent).toContain('revocá el acceso');
  expect(notice.querySelector('a[download]')?.getAttribute('href')).toContain('anime-tracker-extension.zip');
});

it('una pestaña abierta adopta el ingreso y el cambio de cuenta de otra pestaña', async () => {
  vi.mocked(core.fetchViewer).mockImplementation(() => new Promise(() => {}));
  await render();
  expect(host.textContent).toContain('Anime Tracker');
  session();
  await act(async () => window.dispatchEvent(new StorageEvent('storage', { key: SESSION_ID_KEY })));
  expect(core.fetchViewer).toHaveBeenCalledWith('ficticio');
  localStorage.setItem(REMEMBERED_KEY, JSON.stringify({ token: 'segunda', sessionId: 'sesion-nueva', expiresAt: Date.now() + 60_000 }));
  localStorage.setItem(SESSION_ID_KEY, 'sesion-nueva');
  await act(async () => window.dispatchEvent(new StorageEvent('storage', { key: REMEMBERED_KEY })));
  expect(core.abortAniListRequests).toHaveBeenCalledWith('ficticio');
  expect(core.fetchViewer).toHaveBeenCalledWith('segunda');
  localStorage.clear();
  await act(async () => window.dispatchEvent(new StorageEvent('storage', { key: null })));
  expect(host.textContent).toContain('Anime Tracker');
});

it.each(['rate-limit', 'network'] as const)('bloquea el reintento durante la pausa %s y lo habilita al vencer', async reason => {
  vi.useFakeTimers();
  try {
    session();
    let notify!: (pause: core.RateLimitPause | null) => void;
    vi.spyOn(core, 'onRateLimitPause').mockImplementation(listener => { notify = listener; return () => {}; });
    vi.mocked(core.fetchViewer).mockRejectedValue(new core.AniListError('Esperando', reason === 'network' ? 0 : 429));
    await render();
    await act(async () => vi.advanceTimersByTimeAsync(10));
    act(() => notify({ reason, until: Date.now() + 45_000 }));
    const retry = host.querySelector('button')!;
    expect(retry.textContent).toBe('Reintentando en 45 s');
    expect(retry.disabled).toBe(true);
    await act(async () => { retry.click(); await vi.advanceTimersByTimeAsync(44_000); });
    expect(retry.textContent).toBe('Reintentando en 1 s');
    expect(core.fetchViewer).toHaveBeenCalledTimes(1);
    await act(async () => vi.advanceTimersByTimeAsync(1000));
    expect(retry.disabled).toBe(false);
    expect(retry.textContent).toBe('Reintentar');
    await act(async () => retry.click());
    expect(core.fetchViewer).toHaveBeenCalledTimes(2);
  } finally { vi.useRealTimers(); }
});

it('borra el caché del calendario ante un 401 y ante un cierre o cambio de cuenta en otra pestaña', async () => {
  session();
  localStorage.setItem(`${SEASON_CACHE_PREFIX}7`, JSON.stringify({ '2026-11-30': { at: Date.now(), truncated: false, items: [] } }));
  core.configureAniListClient({ minIntervalMs: 0 });
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 401 })));
  vi.mocked(core.fetchViewer).mockImplementation(() => new Promise(() => {}));
  await render();
  await act(async () => {
    await expect(core.fetchListProgress('ficticio', 1)).rejects.toMatchObject({ status: 401 });
  });
  expect(localStorage.getItem(`${SEASON_CACHE_PREFIX}7`)).toBeNull();

  // Reingreso y cierre desde otra pestaña (sin pasar por logout() local)
  session();
  await act(async () => window.dispatchEvent(new StorageEvent('storage', { key: SESSION_ID_KEY })));
  localStorage.setItem(`${SEASON_CACHE_PREFIX}7`, JSON.stringify({ '2026-11-30': { at: Date.now(), truncated: false, items: [] } }));
  localStorage.removeItem(SESSION_ID_KEY);
  localStorage.removeItem(REMEMBERED_KEY);
  await act(async () => window.dispatchEvent(new StorageEvent('storage', { key: SESSION_ID_KEY })));
  expect(localStorage.getItem(`${SEASON_CACHE_PREFIX}7`)).toBeNull();
});

it('abre la ficha con #/anime/{id} y limpia el hash al cerrarla', async () => {
  session();
  vi.mocked(core.fetchViewer).mockResolvedValueOnce({ id: 7, name: 'Agustín', avatar: null });
  vi.mocked(core.fetchWatching).mockResolvedValueOnce([]);
  vi.mocked(core.fetchMediaDetail).mockResolvedValueOnce({
    id: 77,
    type: 'ANIME',
    title: { romaji: 'Bocchi the Rock!', english: 'BOCCHI THE ROCK!', native: null, userPreferred: 'BOCCHI THE ROCK!' },
    format: 'TV',
    status: 'FINISHED',
    episodes: 12,
    season: 'FALL',
    seasonYear: 2022,
    coverImage: { extraLarge: null, large: null, color: null },
    bannerImage: null,
    averageScore: 88,
    genres: ['Comedy', 'Music'],
    isAdult: false,
    siteUrl: 'https://anilist.co/anime/77',
    nextAiringEpisode: null,
    mediaListEntry: null,
    synopsis: 'Una guitarrista tímida se suma a una banda.',
    studios: ['CloverWorks'],
    trailerUrl: null,
    externalLinks: [],
    relations: [],
    recommendations: [],
  });
  window.history.replaceState(null, '', '/#/anime/77');

  await render();
  for (let i = 0; i < 6; i++) {
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 10)); });
    if (host.textContent?.includes('BOCCHI THE ROCK!')) break;
  }

  expect(host.querySelector('[role="dialog"]')?.textContent).toContain('BOCCHI THE ROCK!');
  expect(host.textContent).toContain('CloverWorks');

  const closeBtn = host.querySelector<HTMLButtonElement>('button[aria-label="Cerrar ficha"]')!;
  await act(async () => closeBtn.click());
  expect(host.querySelector('[role="dialog"]')).toBeNull();
  expect(window.location.hash).toBe('');
});

it('limpia el hash #/anime/{id} cuando se cierra sesión desde otra pestaña', async () => {
  session();
  vi.mocked(core.fetchViewer).mockResolvedValueOnce({ id: 7, name: 'Agustín', avatar: null });
  vi.mocked(core.fetchWatching).mockResolvedValueOnce([]);
  vi.mocked(core.fetchMediaDetail).mockImplementationOnce(() => new Promise(() => {}));
  window.history.replaceState(null, '', '/#/anime/77');

  await render();
  for (let i = 0; i < 6; i++) {
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 10)); });
    if (host.querySelector('[role="dialog"]')) break;
  }
  expect(host.querySelector('[role="dialog"]')).not.toBeNull();
  expect(window.location.hash).toBe('#/anime/77');

  localStorage.removeItem(SESSION_ID_KEY);
  localStorage.removeItem(REMEMBERED_KEY);
  await act(async () => window.dispatchEvent(new StorageEvent('storage', { key: SESSION_ID_KEY })));

  expect(host.querySelector('[role="dialog"]')).toBeNull();
  expect(host.textContent).toContain('Anime Tracker');
  expect(window.location.hash).toBe('');
});

it('abre #/resumen/{año} y limpia hash y caché anime-tracker.resumen.* al cambiar o cerrar sesión', async () => {
  session();
  localStorage.setItem('anime-tracker.resumen.v1.7.2026', JSON.stringify({
    v: 1,
    kind: 'totals',
    year: 2026,
    savedAt: Date.now(),
    totals: { year: 2026, rows: [], completedAt: {}, activities: 0 },
  }));
  vi.mocked(core.fetchViewer).mockResolvedValueOnce({ id: 7, name: 'Agustín', avatar: null });
  vi.mocked(core.fetchFirstActivityAt).mockResolvedValueOnce(null);
  vi.mocked(core.fetchYearEntries).mockResolvedValueOnce([]);
  vi.mocked(core.fetchLifetimeStats).mockResolvedValueOnce(null);
  vi.mocked(core.readYearActivities).mockResolvedValueOnce({ activities: [], cursor: null, done: true, requests: 1 });
  window.history.replaceState(null, '', '/#/resumen/2026');

  await render();
  for (let i = 0; i < 6; i++) {
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 10)); });
    if (host.textContent?.includes('Tu 2026 en anime')) break;
  }
  expect(host.textContent).toContain('Tu 2026 en anime');
  expect(window.location.hash).toBe('#/resumen/2026');

  localStorage.removeItem(SESSION_ID_KEY);
  localStorage.removeItem(REMEMBERED_KEY);
  await act(async () => window.dispatchEvent(new StorageEvent('storage', { key: SESSION_ID_KEY })));

  expect(localStorage.getItem('anime-tracker.resumen.v1.7.2026')).toBeNull();
  expect(window.location.hash).toBe('');
});