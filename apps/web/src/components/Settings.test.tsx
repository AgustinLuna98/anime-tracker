import * as core from '@anime-tracker/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hasKnownProviderDomains } from '../providerLink.ts';
import { SessionContext } from '../session.tsx';
import {
  clearTmdbToken,
  filterSafeAnilistLinks,
  getTmdbToken,
  isTmdbTokenInvalid,
  markTmdbTokenInvalid,
  safeTmdbImageUrl,
  safeWatchChipUrl,
  saveTmdbToken,
  TMDB_TOKEN_INVALID_KEY,
} from '../tmdb.ts';
import Settings from './Settings.tsx';

vi.mock('@anime-tracker/core', async (original) => ({
  ...(await original<typeof core>()),
  testTmdbToken: vi.fn(),
}));

const VALID_TOKEN = 'eyJhbGciOiJIUzI1NiJ9.tmdb_token_de_prueba_1234567890';

let host: HTMLDivElement;
let root: Root;

function setInputValue(input: HTMLInputElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

async function renderSettings() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <SessionContext.Provider value={{ token: 'tok', viewer: { id: 7, name: 'Agustín', avatar: null } }}>
          <Settings />
        </SessionContext.Provider>
      </QueryClientProvider>,
    );
  });
  return client;
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.clearAllMocks();
  localStorage.clear();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  vi.mocked(core.testTmdbToken).mockResolvedValue(true);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe('utilidades de almacenamiento y seguridad de TMDB', () => {
  it('guarda y limpia el token sin borrar los emparejamientos en caché', () => {
    localStorage.setItem(core.TMDB_CACHE_KEY, JSON.stringify({ v: 1, entries: [] }));
    expect(saveTmdbToken('corto')).toBe(false);
    expect(getTmdbToken()).toBeNull();

    expect(saveTmdbToken(`  ${VALID_TOKEN}  `)).toBe(true);
    expect(localStorage.getItem(core.TMDB_TOKEN_STORAGE_KEY)).toBe(VALID_TOKEN);
    expect(getTmdbToken()).toBe(VALID_TOKEN);

    markTmdbTokenInvalid(true);
    expect(isTmdbTokenInvalid()).toBe(true);
    expect(localStorage.getItem(TMDB_TOKEN_INVALID_KEY)).toBe('1');

    clearTmdbToken();
    expect(getTmdbToken()).toBeNull();
    expect(isTmdbTokenInvalid()).toBe(false);
    // Spec §4.4: quitar el token no borra los emparejamientos guardados.
    expect(localStorage.getItem(core.TMDB_CACHE_KEY)).not.toBeNull();
  });

  it('bloquea dominios no registrados (evil.example), alinea PLATAFORMAS_AR y valida imágenes de TMDB', () => {
    const filtered = filterSafeAnilistLinks([
      { site: 'Crunchyroll', url: 'https://evil.example/fake', type: 'STREAMING', language: null, notes: null, isDisabled: false, color: null, icon: null },
      { site: 'Funimation', url: 'https://evil.example/phish-funi', type: 'STREAMING', language: null, notes: null, isDisabled: false, color: null, icon: 'https://evil.example/tracker.png' },
      { site: 'Amazon', url: 'https://evil.example/phish-amazon', type: 'STREAMING', language: null, notes: null, isDisabled: false, color: null, icon: null },
      { site: 'YouTube', url: 'https://www.youtube.com/watch?v=1', type: 'STREAMING', language: null, notes: 'Muse Asia', isDisabled: false, color: null, icon: null },
      { site: 'Netflix', url: 'https://www.netflix.com/title/1', type: 'STREAMING', language: null, notes: null, isDisabled: false, color: null, icon: 'https://evil.example/icon.png' },
      { site: 'Hulu', url: 'https://www.hulu.com/series/a', type: 'STREAMING', language: null, notes: null, isDisabled: false, color: null, icon: null },
    ]);
    expect(filtered.map((l) => [l.site, l.icon])).toEqual([['Netflix', null]]);

    // Todos los aliases de PLATAFORMAS_AR deben estar registrados en PROVIDER_DOMAINS
    for (const p of core.PLATAFORMAS_AR) {
      for (const alias of p.aliases) {
        expect(hasKnownProviderDomains(alias)).toBe(true);
      }
    }

    expect(safeWatchChipUrl('https://www.themoviedb.org/tv/1/watch?locale=AR', 'Funimation')).toBe(
      'https://www.themoviedb.org/tv/1/watch?locale=AR',
    );
    expect(safeWatchChipUrl('https://themoviedb.org/tv/1/watch?locale=AR', 'Funimation')).toBe(
      'https://themoviedb.org/tv/1/watch?locale=AR',
    );
    expect(safeWatchChipUrl('https://evil.example/phish-funi', 'Funimation')).toBeNull();
    expect(safeWatchChipUrl('https://evil.example/fake', 'Netflix')).toBeNull();

    // Restricción estricta de imágenes a https://image.tmdb.org/t/p/<size>/<archivo>
    expect(safeTmdbImageUrl('https://image.tmdb.org/t/p/w92/ok_logo.png')).toBe('https://image.tmdb.org/t/p/w92/ok_logo.png');
    expect(safeTmdbImageUrl('https://image.tmdb.org/t/p/../../evil?x=1')).toBeNull();
    expect(safeTmdbImageUrl('https://evil.example/tracker.png')).toBeNull();
    expect(safeTmdbImageUrl('https://image.tmdb.org/t/p/w92/ok.png?x=1')).toBeNull();
  });
});

describe('Settings UI (Conectar TMDB y Acerca de)', () => {
  it('usa input de contraseña, guarda y prueba el token, no expone el secreto y permite desconectar', async () => {
    await renderSettings();

    const input = host.querySelector<HTMLInputElement>('input[type="password"]')!;
    expect(input).not.toBeNull();
    expect(host.textContent).toContain(core.TMDB_NOTICE);

    // Token con formato inválido
    act(() => setInputValue(input, 'invalido'));
    await act(async () => {
      host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('formato válido');
    expect(localStorage.getItem(core.TMDB_TOKEN_STORAGE_KEY)).toBeNull();

    // Guardar token válido: limpia el input y nunca vuelve a mostrar el token en el DOM
    act(() => setInputValue(input, VALID_TOKEN));
    await act(async () => {
      host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(localStorage.getItem(core.TMDB_TOKEN_STORAGE_KEY)).toBe(VALID_TOKEN);
    expect(input.value).toBe('');
    expect(host.textContent).toContain('Conectado ✓');
    expect(host.textContent).not.toContain(VALID_TOKEN);

    // Probar el token guardado
    const testBtn = [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Probar')!;
    await act(async () => testBtn.click());
    expect(core.testTmdbToken).toHaveBeenCalledWith(VALID_TOKEN);
    expect(host.textContent).toContain('válido y conectado');

    // Desconectar
    const disconnectBtn = [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Desconectar')!;
    await act(async () => disconnectBtn.click());
    expect(localStorage.getItem(core.TMDB_TOKEN_STORAGE_KEY)).toBeNull();
    expect(host.textContent).toContain('TMDB desconectado');
  });

  it('marca "Token de TMDB inválido" cuando TMDB rechaza el token guardado con 401', async () => {
    saveTmdbToken(VALID_TOKEN);
    vi.mocked(core.testTmdbToken).mockResolvedValueOnce(false);
    await renderSettings();

    const testBtn = [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Probar')!;
    await act(async () => testBtn.click());

    expect(isTmdbTokenInvalid()).toBe(true);
    expect(host.textContent).toContain('Token de TMDB inválido');
  });

  it('informa error si al probar un token válido el navegador no permite guardarlo en localStorage', async () => {
    await renderSettings();
    const input = host.querySelector<HTMLInputElement>('input[type="password"]')!;
    act(() => setInputValue(input, VALID_TOKEN));

    const setItemSpy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    try {
      const testBtn = [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Probar')!;
      await act(async () => testBtn.click());
      expect(host.querySelector('[role="alert"]')?.textContent).toContain('no pudo guardarlo');
      expect(host.textContent).not.toContain('Token de TMDB válido y conectado');
    } finally {
      setItemSpy.mockRestore();
    }
  });
});
