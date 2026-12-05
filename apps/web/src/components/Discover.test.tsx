import * as core from '@anime-tracker/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildFallbackWatchPlatforms, detailToDubRequest, hexToRgba, safeHexColor, seasonLabel, streamingPlatformsAr } from '../discover.ts';
import { animeHref, closeAnime, openAnime, parseAnimeHash } from '../hashRoute.ts';
import { SessionContext } from '../session.tsx';
import Discover from './Discover.tsx';

vi.mock('@anime-tracker/core', async (original) => ({
  ...(await original<typeof core>()),
  fetchDiscoverHome: vi.fn(),
  searchMedia: vi.fn(),
  fetchProfile: vi.fn(),
  fetchGenreRows: vi.fn(),
  fetchRecommendationsFor: vi.fn(),
  fetchSpanishVoices: vi.fn(),
}));

function makeCard(id: number, extra: Partial<core.MediaCard> = {}): core.MediaCard {
  return {
    id,
    title: { romaji: `Anime ${id}`, english: `Anime ${id}`, native: null, userPreferred: `Anime ${id}` },
    format: 'TV',
    status: 'RELEASING',
    episodes: 12,
    season: 'FALL',
    seasonYear: 2026,
    coverImage: { extraLarge: null, large: `https://img.example/${id}.jpg`, color: '#ff5c8a' },
    averageScore: 84,
    genres: ['Action'],
    isAdult: false,
    siteUrl: `https://anilist.co/anime/${id}`,
    nextAiringEpisode: null,
    mediaListEntry: null,
    ...extra,
  };
}

let host: HTMLDivElement;
let root: Root;

async function flush() {
  for (let i = 0; i < 4; i++) {
    await act(async () => {
      if (vi.isFakeTimers()) await vi.advanceTimersByTimeAsync(10);
      else await new Promise((r) => setTimeout(r, 0));
    });
  }
}

async function renderDiscover() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <SessionContext.Provider value={{ token: 'tok', viewer: { id: 7, name: 'Agustín', avatar: null } }}>
          <Discover />
        </SessionContext.Provider>
      </QueryClientProvider>,
    );
  });
  await flush();
  return client;
}

function setInputValue(input: HTMLInputElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.clearAllMocks();
  localStorage.clear();
  window.history.replaceState(null, '', '/');
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  vi.mocked(core.fetchDiscoverHome).mockResolvedValue({
    season: { season: 'FALL', year: 2026 },
    seasonal: [makeCard(10, { title: { romaji: 'Frieren 2', english: 'Frieren 2', native: null, userPreferred: 'Frieren 2' } })],
    trending: [makeCard(20, { title: { romaji: 'Dandadan', english: 'DAN DA DAN', native: null, userPreferred: 'DAN DA DAN' }, mediaListEntry: { status: 'CURRENT', progress: 4 } })],
  });
  vi.mocked(core.searchMedia).mockResolvedValue({ items: [], hasNextPage: false });
  vi.mocked(core.fetchProfile).mockResolvedValue([]);
  vi.mocked(core.fetchGenreRows).mockResolvedValue({});
  vi.mocked(core.fetchRecommendationsFor).mockResolvedValue([]);
  vi.mocked(core.fetchSpanishVoices).mockResolvedValue(new Set());
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('utilidades de Descubrir, rutas hash y Dónde verlo', () => {
  it('parsea y navega rutas #/anime/{id} rechazando valores inválidos', () => {
    expect(parseAnimeHash('#/anime/154587')).toBe(154587);
    expect(parseAnimeHash('#/anime/0')).toBeNull();
    expect(parseAnimeHash('#/anime/-3')).toBeNull();
    expect(parseAnimeHash('#/anime/abc')).toBeNull();
    expect(parseAnimeHash('#access_token=abc')).toBeNull();
    expect(animeHref(42)).toBe('#/anime/42');

    openAnime(42);
    expect(window.location.hash).toBe('#/anime/42');
    closeAnime();
    expect(window.location.hash).toBe('');
  });

  it('filtra links STREAMING para Argentina, descarta hosts falsos y suma confirmación de Crunchyroll', () => {
    const links: core.ExternalLink[] = [
      { site: 'Hulu', url: 'https://www.hulu.com/series/x', type: 'STREAMING', language: null, notes: null, isDisabled: false, color: null, icon: null },
      { site: 'YouTube', url: 'https://www.youtube.com/watch?v=123', type: 'STREAMING', language: null, notes: 'Muse Asia', isDisabled: false, color: null, icon: null },
      { site: 'Netflix', url: 'https://netflix.com.evil.example/title/1', type: 'STREAMING', language: null, notes: null, isDisabled: false, color: null, icon: null },
      { site: 'Amazon Prime Video', url: 'https://www.primevideo.com/detail/1', type: 'STREAMING', language: null, notes: null, isDisabled: false, color: null, icon: null },
      { site: 'Prime Video', url: 'https://www.primevideo.com/detail/2', type: 'STREAMING', language: null, notes: null, isDisabled: false, color: null, icon: null },
      { site: 'Crunchyroll', url: 'https://www.crunchyroll.com/series/abc', type: 'STREAMING', language: null, notes: null, isDisabled: false, color: null, icon: null },
      { site: 'Max', url: 'https://play.max.com/show/1', type: 'INFO', language: null, notes: null, isDisabled: false, color: null, icon: null },
    ];

    expect(streamingPlatformsAr(links).map((p) => p.label)).toEqual(['Crunchyroll', 'Prime Video']);

    const confirmed = buildFallbackWatchPlatforms(links, { onCrunchyroll: true, latam: true, spain: false, level: 'season' }, 'Frieren');
    expect(confirmed[0]).toMatchObject({
      id: 'crunchyroll',
      confirmedInAccount: true,
      dubNote: 'Doblaje latino',
      url: 'https://www.crunchyroll.com/series/abc',
    });

    // Si AniList no tenía Crunchyroll pero la extensión lo confirmó, se agrega igual
    const onlyExtension = buildFallbackWatchPlatforms([], { onCrunchyroll: true, latam: false, spain: true, level: 'series' }, 'Frieren');
    expect(onlyExtension).toHaveLength(1);
    expect(onlyExtension[0]).toMatchObject({
      id: 'crunchyroll',
      confirmedInAccount: true,
      dubNote: 'Doblaje España (serie)',
      url: 'https://www.crunchyroll.com/search?q=Frieren',
    });

    expect(seasonLabel('FALL', 2026)).toBe('Otoño 2026');
  });

  it('arma el pedido de Crunchyroll usando solo URLs oficiales del proveedor', () => {
    const detail: core.MediaDetail = {
      ...makeCard(55),
      type: 'ANIME',
      bannerImage: null,
      synopsis: '',
      studios: [],
      trailerUrl: null,
      externalLinks: [
        { site: 'Crunchyroll', url: 'https://evil.example/cr', type: 'STREAMING', language: null, notes: null, isDisabled: false, color: null, icon: null },
        { site: 'Crunchyroll', url: 'https://www.crunchyroll.com/series/G55', type: 'STREAMING', language: null, notes: null, isDisabled: false, color: null, icon: null },
      ],
      relations: [],
      recommendations: [],
    };
    expect(detailToDubRequest(detail, 2)).toMatchObject({
      anilistId: 55,
      crunchyrollUrl: 'https://www.crunchyroll.com/series/G55',
      seasonIndex: 2,
    });
  });

  it('normaliza colores hex cortos de 3 dígitos y aplica respaldo ante valores inválidos', () => {
    expect(safeHexColor('#f0A')).toBe('#ff00aa');
    expect(safeHexColor(' #7C5cff ')).toBe('#7c5cff');
    expect(safeHexColor('#12345')).toBeNull();
    expect(safeHexColor('red')).toBeNull();
    expect(safeHexColor(null)).toBeNull();

    expect(hexToRgba('#f0a', 0.22)).toBe('rgba(255, 0, 170, 0.22)');
    expect(hexToRgba('invalido', 0.22)).toBe('rgba(124, 92, 255, 0.22)');
  });
});

describe('Discover UI', () => {
  it('muestra Temporada actual, Tendencias y Recomendaciones debajo sin el placeholder viejo', async () => {
    await renderDiscover();

    expect(host.textContent).not.toContain('Próximamente');
    expect(host.textContent).toContain('Temporada actual');
    expect(host.textContent).toContain('Otoño 2026');
    expect(host.textContent).toContain('Frieren 2');
    expect(host.textContent).toContain('Tendencias');
    expect(host.textContent).toContain('DAN DA DAN');
    expect(host.textContent).toContain('Siguiendo');
    expect(host.textContent).toContain('Recomendaciones');

    const link = host.querySelector<HTMLAnchorElement>('a[href="#/anime/10"]');
    expect(link).not.toBeNull();
  });

  it('espera 2 letras y aplica debounce de 400 ms antes de buscar, respetando filtros de formato y estado', async () => {
    vi.useFakeTimers();
    vi.mocked(core.searchMedia).mockResolvedValue({
      items: [
        makeCard(301, {
          title: { romaji: 'Kimetsu no Yaiba', english: 'Demon Slayer', native: null, userPreferred: 'Demon Slayer' },
          format: 'MOVIE',
          status: 'FINISHED',
          mediaListEntry: { status: 'COMPLETED', progress: 1 },
        }),
      ],
      hasNextPage: false,
    });

    await renderDiscover();
    const input = host.querySelector<HTMLInputElement>('input[role="searchbox"]')!;

    // 1 letra: no consulta AniList y orienta al usuario
    act(() => setInputValue(input, 'f'));
    await act(async () => vi.advanceTimersByTimeAsync(500));
    expect(core.searchMedia).not.toHaveBeenCalled();
    expect(host.textContent).toContain('al menos 2 letras');

    // 2+ letras: espera 400 ms antes de consultar
    act(() => setInputValue(input, 'de'));
    await act(async () => vi.advanceTimersByTimeAsync(300));
    expect(core.searchMedia).not.toHaveBeenCalled();

    await act(async () => vi.advanceTimersByTimeAsync(150));
    await flush();
    expect(core.searchMedia).toHaveBeenCalledWith(
      'de',
      { format: null, status: null, page: 1, perPage: 20 },
      'tok',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(host.textContent).toContain('Demon Slayer');
    expect(host.textContent).toContain('Completado');
    expect(host.querySelector('a[href="#/anime/301"]')).not.toBeNull();

    // Aplicar filtros de formato (Película) y estado (Terminado)
    const movieBtn = [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Película')!;
    const finishedBtn = [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Terminado')!;
    await act(async () => {
      movieBtn.click();
      finishedBtn.click();
    });
    await flush();
    expect(core.searchMedia).toHaveBeenLastCalledWith(
      'de',
      { format: 'MOVIE', status: 'FINISHED', page: 1, perPage: 20 },
      'tok',
      expect.any(Object),
    );

    // Limpiar búsqueda vuelve a Temporada actual y Tendencias
    const clearBtn = host.querySelector<HTMLButtonElement>('button[aria-label="Limpiar búsqueda"]')!;
    await act(async () => clearBtn.click());
    expect(input.value).toBe('');
    expect(host.textContent).toContain('Temporada actual');
  });

  it('muestra estado vacío con botón para limpiar filtros y error con Reintentar', async () => {
    vi.useFakeTimers();
    vi.mocked(core.searchMedia)
      .mockRejectedValueOnce(new Error('Falla de red'))
      .mockResolvedValueOnce({ items: [], hasNextPage: false });

    await renderDiscover();
    const input = host.querySelector<HTMLInputElement>('input[role="searchbox"]')!;
    const tvBtn = [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'TV')!;
    act(() => {
      tvBtn.click();
      setInputValue(input, 'xyz');
    });
    await act(async () => vi.advanceTimersByTimeAsync(450));
    await flush();

    expect(host.querySelector('[role="alert"]')?.textContent).toContain('Falla de red');
    const retryBtn = [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Reintentar')!;
    await act(async () => retryBtn.click());
    await flush();

    expect(host.textContent).toContain('Sin resultados para «xyz»');
    const clearFiltersBtn = [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Limpiar filtros')!;
    expect(clearFiltersBtn).toBeDefined();
  });
});
