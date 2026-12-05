import * as core from '@anime-tracker/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { subscribeExtension } from '../extension.ts';
import { SessionContext } from '../session.tsx';
import { clearTmdbToken, isTmdbTokenInvalid, saveTmdbToken } from '../tmdb.ts';
import AnimeDetailSheet from './AnimeDetailSheet.tsx';

vi.mock('@anime-tracker/core', async (original) => ({
  ...(await original<typeof core>()),
  fetchMediaDetail: vi.fn(),
  fetchSeasonChain: vi.fn(),
  addToPlanning: vi.fn(),
  saveEntry: vi.fn(),
  loadWhereToWatch: vi.fn(),
  searchTmdb: vi.fn(),
}));

function makeCard(id: number, title: string): core.MediaCard {
  return {
    id,
    title: { romaji: title, english: title, native: null, userPreferred: title },
    format: 'TV',
    status: 'FINISHED',
    episodes: 12,
    season: 'SPRING',
    seasonYear: 2024,
    coverImage: { extraLarge: null, large: `https://img.example/${id}.jpg`, color: null },
    averageScore: 81,
    genres: ['Fantasy'],
    isAdult: false,
    siteUrl: `https://anilist.co/anime/${id}`,
    nextAiringEpisode: null,
    mediaListEntry: null,
  };
}

function makeDetail(extra: Partial<core.MediaDetail> = {}): core.MediaDetail {
  return {
    id: 100,
    type: 'ANIME',
    title: { romaji: 'Sousou no Frieren', english: 'Frieren: Beyond Journey’s End', native: '葬送のフリーレン', userPreferred: 'Frieren: Beyond Journey’s End' },
    format: 'TV',
    status: 'FINISHED',
    episodes: 28,
    season: 'FALL',
    seasonYear: 2023,
    coverImage: { extraLarge: 'https://img.example/frieren.jpg', large: 'https://img.example/frieren-l.jpg', color: '#7c5cff' },
    bannerImage: 'https://img.example/frieren-banner.jpg',
    averageScore: 91,
    genres: ['Adventure', 'Drama', 'Fantasy'],
    isAdult: false,
    siteUrl: 'https://anilist.co/anime/100',
    nextAiringEpisode: null,
    mediaListEntry: null,
    synopsis: 'Tras vencer al <b>Rey Demonio</b>, <i>Frieren</i> emprende un nuevo viaje.<br>Un relato tranquilo.',
    studios: ['MADHOUSE'],
    trailerUrl: 'https://www.youtube.com/watch?v=abc123456',
    externalLinks: [
      { site: 'Crunchyroll', url: 'https://www.crunchyroll.com/series/frieren', type: 'STREAMING', language: null, notes: null, isDisabled: false, color: null, icon: null },
      { site: 'Hulu', url: 'https://www.hulu.com/series/frieren', type: 'STREAMING', language: null, notes: null, isDisabled: false, color: null, icon: null },
      { site: 'Netflix', url: 'https://malo.example/frieren', type: 'STREAMING', language: null, notes: null, isDisabled: false, color: null, icon: null },
    ],
    relations: [
      {
        relationType: 'SEQUEL',
        node: {
          id: 101,
          type: 'ANIME',
          format: 'TV',
          title: { romaji: 'Frieren 2', english: 'Frieren Season 2', native: null, userPreferred: 'Frieren Season 2' },
          season: 'WINTER',
          seasonYear: 2026,
          status: 'RELEASING',
          episodes: 12,
          coverImage: { large: 'https://img.example/101.jpg' },
          siteUrl: 'https://anilist.co/anime/101',
          mediaListEntry: { status: 'CURRENT', progress: 3 },
        },
      },
      {
        relationType: 'SIDE_STORY',
        node: {
          id: 202,
          type: 'ANIME',
          format: 'ONA',
          title: { romaji: 'Marumaru no Mahou', english: 'Mini Frieren', native: null, userPreferred: 'Mini Frieren' },
          season: null,
          seasonYear: 2023,
          status: 'FINISHED',
          episodes: 11,
          coverImage: { large: 'https://img.example/202.jpg' },
          siteUrl: 'https://anilist.co/anime/202',
          mediaListEntry: null,
        },
      },
      {
        relationType: 'SOURCE',
        node: {
          id: 303,
          type: 'MANGA',
          format: 'MANGA',
          title: { romaji: 'Sousou no Frieren (Manga)', english: null, native: null, userPreferred: 'Sousou no Frieren (Manga)' },
          season: null,
          seasonYear: 2020,
          status: 'RELEASING',
          episodes: null,
          coverImage: { large: 'https://img.example/303.jpg' },
          siteUrl: 'https://anilist.co/manga/303',
          mediaListEntry: null,
        },
      },
    ],
    recommendations: [makeCard(401, 'Dungeon Meshi'), makeCard(402, 'Violet Evergarden')],
    ...extra,
  };
}

let host: HTMLDivElement;
let root: Root;

async function flush() {
  for (let i = 0; i < 4; i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
  }
}

async function renderSheet(animeId = 100, onClose = vi.fn()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <SessionContext.Provider value={{ token: 'tok', viewer: { id: 7, name: 'Agustín', avatar: null } }}>
          <AnimeDetailSheet animeId={animeId} onClose={onClose} />
        </SessionContext.Provider>
      </QueryClientProvider>,
    );
  });
  await flush();
  return { client, onClose };
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.clearAllMocks();
  localStorage.clear();
  clearTmdbToken();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  vi.mocked(core.fetchMediaDetail).mockResolvedValue(makeDetail());
  vi.mocked(core.addToPlanning).mockResolvedValue({ mediaId: 100, status: 'PLANNING', progress: 0 });
  vi.mocked(core.saveEntry).mockResolvedValue({ mediaId: 100, status: 'CURRENT', progress: 0 });
  vi.mocked(core.searchTmdb).mockResolvedValue([]);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe('AnimeDetailSheet', () => {
  it('muestra banner, portada, sinopsis saneada, estudio, tráiler, Dónde verlo, temporadas, relacionados y recomendaciones', async () => {
    await renderSheet(100);

    const dialog = host.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.textContent).toContain('Frieren: Beyond Journey’s End');
    expect(dialog?.textContent).toContain('MADHOUSE');
    expect(dialog?.textContent).toContain('★ 91');
    expect(dialog?.querySelector('b')?.textContent).toBe('Rey Demonio');
    expect(dialog?.querySelector('i')?.textContent).toBe('Frieren');

    // Tráiler de YouTube solo como link (sin iframe)
    expect(dialog?.querySelector('iframe')).toBeNull();
    const trailerLink = dialog?.querySelector<HTMLAnchorElement>('a[href="https://www.youtube.com/watch?v=abc123456"]');
    expect(trailerLink?.textContent).toContain('Ver tráiler en YouTube');

    // Dónde verlo: solo Crunchyroll válido; descarta Hulu y Netflix con host falso
    const watchSection = dialog?.querySelector('section[aria-label="Dónde verlo"]');
    expect(watchSection?.getAttribute('data-watch-source')).toBe('anilist-fallback');
    expect(watchSection?.querySelector('a[href="https://www.crunchyroll.com/series/frieren"]')).not.toBeNull();
    expect(watchSection?.querySelector('a[href*="hulu"]')).toBeNull();
    expect(watchSection?.querySelector('a[href*="malo.example"]')).toBeNull();
    expect(watchSection?.textContent).toContain('Según AniList; puede no estar disponible en Argentina');

    // Temporadas con enlace a la secuela y botón "Ver toda la cadena"
    const seasons = dialog?.querySelector('section[aria-label="Temporadas"]');
    expect(seasons?.textContent).toContain('Estás acá');
    expect(seasons?.querySelector('a[href="#/anime/101"]')).not.toBeNull();
    expect(seasons?.textContent).toContain('Ver toda la cadena');

    // Relacionados agrupados: anime clicable, manga sin link ni acciones
    const relations = dialog?.querySelector('section[aria-label="Relacionados"]');
    expect(relations?.textContent).toContain('Historia paralela');
    expect(relations?.querySelector('a[href="#/anime/202"]')).not.toBeNull();
    expect(relations?.textContent).toContain('Fuente original');
    expect(relations?.textContent).toContain('Sousou no Frieren (Manga)');
    expect(relations?.querySelector('a[href*="303"]')).toBeNull();

    // Recomendaciones clicables hacia #/anime/{id}
    const recs = dialog?.querySelector('section[aria-label="Recomendaciones similares"]');
    expect(recs?.querySelector('a[href="#/anime/401"]')).not.toBeNull();
    expect(recs?.querySelector('a[href="#/anime/402"]')).not.toBeNull();
  });

  it('extiende la cadena de temporadas al tocar "Ver toda la cadena"', async () => {
    const detail = makeDetail();
    vi.mocked(core.fetchMediaDetail).mockResolvedValueOnce(detail);
    vi.mocked(core.fetchSeasonChain).mockResolvedValueOnce({
      items: [
        core.detailAsChainMedia(detail),
        detail.relations[0]!.node,
        {
          id: 102,
          type: 'ANIME',
          format: 'TV',
          title: { romaji: 'Frieren 3', english: 'Frieren Season 3', native: null, userPreferred: 'Frieren Season 3' },
          season: 'FALL',
          seasonYear: 2027,
          status: 'NOT_YET_RELEASED',
          episodes: null,
          coverImage: { large: null },
          siteUrl: null,
          mediaListEntry: null,
        },
      ],
      currentIndex: 0,
      pendingIds: [],
    });

    await renderSheet(100);
    const expandBtn = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('Ver toda la cadena'))!;
    await act(async () => expandBtn.click());
    await flush();

    expect(core.fetchSeasonChain).toHaveBeenCalledOnce();
    expect(host.textContent).toContain('Frieren Season 3');
    expect(host.querySelector('a[href="#/anime/102"]')).not.toBeNull();
  });

  it('permite marcar "Quiero verlo" y editar progreso cuando ya está en la lista', async () => {
    await renderSheet(100);
    const planBtn = [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Quiero verlo')!;
    await act(async () => planBtn.click());
    await flush();

    expect(core.addToPlanning).toHaveBeenCalledWith('tok', 100);
    expect(host.textContent).toContain('Pendiente');

    // Ahora probamos una ficha que ya está en Siguiendo
    act(() => root.unmount());
    root = createRoot(host);
    vi.mocked(core.fetchMediaDetail).mockResolvedValueOnce(
      makeDetail({ mediaListEntry: { status: 'CURRENT', progress: 5 } }),
    );
    vi.mocked(core.saveEntry).mockResolvedValueOnce({ mediaId: 100, status: 'CURRENT', progress: 6 });

    await renderSheet(100);
    expect(host.textContent).toContain('5 / 28 eps');
    const incBtn = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('Vi el ep 6'))!;
    await act(async () => incBtn.click());
    await flush();

    expect(core.saveEntry).toHaveBeenCalledWith('tok', { mediaId: 100, status: 'CURRENT', progress: 6 });
    expect(host.textContent).toContain('6 / 28 eps');
  });

  it('muestra la confirmación de Crunchyroll de la extensión en "Dónde verlo"', async () => {
    const unsub = subscribeExtension(() => {});
    const onMsg = (event: MessageEvent) => {
      if (event.data?.source === core.BRIDGE_FROM_APP_V2 && event.data?.type === 'dub-info') {
        window.dispatchEvent(
          new MessageEvent('message', {
            source: window,
            origin: location.origin,
            data: {
              source: core.BRIDGE_FROM_EXT_V2,
              type: 'dub-info-result',
              requestId: event.data.requestId,
              ok: true,
              results: { 100: { onCrunchyroll: true, latam: true, spain: false, level: 'season' } },
            },
          }),
        );
      }
    };
    window.addEventListener('message', onMsg);

    try {
      act(() => {
        window.dispatchEvent(
          new MessageEvent('message', {
            source: window,
            origin: location.origin,
            data: {
              source: core.BRIDGE_FROM_EXT,
              type: 'hello',
              version: '0.5.1',
              protocol: core.BRIDGE_PROTOCOL,
            },
          }),
        );
      });

      await renderSheet(100);
      await flush();

      const watchSection = host.querySelector('section[aria-label="Dónde verlo"]');
      expect(watchSection?.textContent).toContain('Confirmado en tu cuenta');
      expect(watchSection?.textContent).toContain('Doblaje latino');
    } finally {
      window.removeEventListener('message', onMsg);
      unsub();
    }
  });

  it('se cierra con Escape o al tocar el botón de cierre', async () => {
    const { onClose } = await renderSheet(100);
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    });
    expect(onClose).toHaveBeenCalledTimes(1);

    const closeBtn = host.querySelector<HTMLButtonElement>('button[aria-label="Cerrar ficha"]')!;
    act(() => closeBtn.click());
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('descarta la cadena de temporadas si el usuario cambia de ficha antes de que responda AniList', async () => {
    const detailA = makeDetail({ id: 100 });
    const detailB = makeDetail({
      id: 200,
      title: { romaji: 'Otra Serie', english: 'Otra Serie', native: null, userPreferred: 'Otra Serie' },
      relations: [],
    });

    vi.mocked(core.fetchMediaDetail).mockImplementation(async (id) => (id === 100 ? detailA : detailB));

    let resolveChain!: (value: core.SeasonChain) => void;
    let capturedSignal: AbortSignal | undefined;
    vi.mocked(core.fetchSeasonChain).mockImplementationOnce((_detail, _token, opts) => {
      capturedSignal = opts?.signal;
      return new Promise<core.SeasonChain>((resolve) => {
        resolveChain = resolve;
      });
    });

    const { client, onClose } = await renderSheet(100);
    const expandBtn = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('Ver toda la cadena'))!;
    act(() => expandBtn.click());
    expect(capturedSignal?.aborted).toBe(false);

    // El usuario cambia rápido a la ficha 200 antes de que termine fetchSeasonChain de 100
    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <SessionContext.Provider value={{ token: 'tok', viewer: { id: 7, name: 'Agustín', avatar: null } }}>
            <AnimeDetailSheet animeId={200} onClose={onClose} />
          </SessionContext.Provider>
        </QueryClientProvider>,
      );
    });
    await flush();

    expect(capturedSignal?.aborted).toBe(true);
    expect(host.textContent).toContain('Otra Serie');

    // Aunque la promesa vieja resuelva después, no pisa la ficha actual
    await act(async () => {
      resolveChain({
        items: [
          core.detailAsChainMedia(detailA),
          {
            id: 999,
            type: 'ANIME',
            format: 'TV',
            title: { romaji: 'Temporada Vieja 999', english: 'Temporada Vieja 999', native: null, userPreferred: 'Temporada Vieja 999' },
            season: null,
            seasonYear: 2027,
            status: 'FINISHED',
            episodes: 12,
            coverImage: { large: null },
            siteUrl: null,
            mediaListEntry: null,
          },
        ],
        currentIndex: 0,
        pendingIds: [],
      });
      await new Promise((r) => setTimeout(r, 0));
    });

    expect(host.textContent).toContain('Otra Serie');
    expect(host.textContent).not.toContain('Temporada Vieja 999');
  });

  it('arma un degradado válido con hex de 3 dígitos y usa respaldo si coverImage.color es inválido', async () => {
    vi.mocked(core.fetchMediaDetail).mockResolvedValueOnce(
      makeDetail({
        id: 100,
        bannerImage: null,
        coverImage: { extraLarge: null, large: null, color: '#f0a' },
      }),
    );

    await renderSheet(100);
    const heroShortHex = host.querySelector<HTMLElement>('[data-hero-fallback]')!;
    expect(heroShortHex.getAttribute('style')).toContain('rgba(255, 0, 170, 0.22)');
    expect(heroShortHex.getAttribute('style')).not.toContain('#f0a38');

    act(() => root.unmount());
    root = createRoot(host);
    vi.mocked(core.fetchMediaDetail).mockResolvedValueOnce(
      makeDetail({
        id: 101,
        bannerImage: null,
        coverImage: { extraLarge: null, large: null, color: 'not-a-hex' },
      }),
    );

    await renderSheet(101);
    const heroFallback = host.querySelector<HTMLElement>('[data-hero-fallback]')!;
    expect(heroFallback.getAttribute('style')).toContain('rgba(124, 92, 255, 0.22)');
  });

  it('muestra RateLimitNotice durante la carga de la ficha ante una pausa 429', async () => {
    vi.useFakeTimers();
    try {
      const listeners: ((pause: core.RateLimitPause | null) => void)[] = [];
      vi.spyOn(core, 'onRateLimitPause').mockImplementation((listener) => {
        listeners.push(listener);
        return () => {};
      });
      vi.mocked(core.fetchMediaDetail).mockImplementationOnce(() => new Promise(() => {}));

      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      await act(async () => {
        root.render(
          <QueryClientProvider client={client}>
            <SessionContext.Provider value={{ token: 'tok', viewer: { id: 7, name: 'Agustín', avatar: null } }}>
              <AnimeDetailSheet animeId={100} onClose={vi.fn()} />
            </SessionContext.Provider>
          </QueryClientProvider>,
        );
      });

      const pause: core.RateLimitPause = { reason: 'rate-limit', until: Date.now() + 45_000 };
      act(() => {
        for (const fn of listeners) fn(pause);
      });
      expect(host.textContent).toContain('Cargando ficha del anime');
      expect(host.textContent).toContain('AniList pidió una pausa por exceso de consultas');
      expect(host.textContent).toContain('45 s');
    } finally {
      vi.useRealTimers();
    }
  });

  it('Escape con ProgressEditor abierto cierra solo el editor y mantiene la ficha abierta', async () => {
    vi.mocked(core.fetchMediaDetail).mockResolvedValueOnce(
      makeDetail({ mediaListEntry: { status: 'CURRENT', progress: 5 } }),
    );
    const { onClose } = await renderSheet(100);

    const editBtn = host.querySelector<HTMLButtonElement>('button[aria-label="Editar progreso"]')!;
    await act(async () => editBtn.click());
    const input = host.querySelector<HTMLInputElement>('form input[type="number"]')!;
    expect(input).not.toBeNull();

    // Presionar Escape desde adentro del editor: cierra solo el editor, no la ficha
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    });
    expect(host.querySelector('form input[type="number"]')).toBeNull();
    expect(onClose).not.toHaveBeenCalled();

    // Un segundo Escape con el editor ya cerrado sí cierra la ficha
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('muestra TMDB región AR (suscripción, gratis, alquiler/compra y atribución JustWatch) con token válido', async () => {
    saveTmdbToken('eyJhbGciOiJIUzI1NiJ9.tmdb_token_de_prueba_1234567890');
    vi.mocked(core.loadWhereToWatch).mockResolvedValueOnce({
      sources: {
        source: 'tmdb',
        included: [
          {
            key: 'crunchyroll',
            name: 'Crunchyroll',
            logoUrl: 'https://image.tmdb.org/t/p/w92/cr.png',
            url: 'https://www.crunchyroll.com/series/frieren',
            confirmedInAccount: false,
          },
          {
            key: 'netflix',
            name: 'Netflix',
            logoUrl: 'https://image.tmdb.org/t/p/w92/nf.png',
            url: 'https://www.themoviedb.org/tv/209867/watch?locale=AR',
            confirmedInAccount: false,
          },
        ],
        free: [
          {
            key: 'pluto-tv',
            name: 'Pluto TV',
            logoUrl: null,
            url: 'https://www.themoviedb.org/tv/209867/watch?locale=AR',
            confirmedInAccount: false,
          },
        ],
        rentOrBuy: [
          {
            key: 'apple-tv',
            name: 'Apple TV+',
            logoUrl: null,
            url: 'https://www.themoviedb.org/tv/209867/watch?locale=AR',
            confirmedInAccount: false,
          },
        ],
        otherRegions: [],
        notice: null,
        attribution: { ...core.JUSTWATCH_ATTRIBUTION },
        wholeSeries: true,
      },
      cache: new Map(),
      match: { kind: 'auto', mediaType: 'tv', tmdbId: 209867, name: 'Frieren', year: 2023 },
      candidates: [],
      tokenInvalid: false,
      requests: 2,
    });

    await renderSheet(100);
    const watch = host.querySelector('section[aria-label="Dónde verlo"]')!;
    expect(watch.getAttribute('data-watch-source')).toBe('tmdb');
    expect(watch.textContent).toContain('(la serie)');
    expect(watch.textContent).toContain('Incluido en');
    expect(watch.textContent).toContain('Crunchyroll');
    expect(watch.textContent).toContain('Netflix');
    expect(watch.textContent).toContain('Gratis / con anuncios');
    expect(watch.textContent).toContain('Pluto TV');
    expect(watch.textContent).toContain('Alquiler o compra (1)');
    expect(watch.textContent).toContain('Datos de disponibilidad: JustWatch');
    expect(watch.querySelector('a[href="https://www.justwatch.com/"]')).not.toBeNull();
    expect(watch.textContent).toContain('No es este');
  });

  it('permite elegir entre candidatos ambiguos con "¿Es alguno de estos?" y corrige con "No es este"', async () => {
    saveTmdbToken('eyJhbGciOiJIUzI1NiJ9.tmdb_token_de_prueba_1234567890');
    const hxh2011: core.TmdbCandidate = {
      mediaType: 'tv',
      id: 46298,
      name: 'Hunter x Hunter',
      originalName: 'HUNTER×HUNTER',
      originalLanguage: 'ja',
      genreIds: [16],
      year: 2011,
      posterUrl: 'https://image.tmdb.org/t/p/w185/hxh2011.jpg',
    };
    const hxh1999: core.TmdbCandidate = {
      mediaType: 'tv',
      id: 46297,
      name: 'Hunter x Hunter (1999)',
      originalName: 'ハンター×ハンター',
      originalLanguage: 'ja',
      genreIds: [16],
      year: 1999,
      posterUrl: null,
    };

    vi.mocked(core.loadWhereToWatch)
      .mockResolvedValueOnce({
        sources: {
          source: 'anilist',
          included: [],
          free: [],
          rentOrBuy: [],
          otherRegions: [],
          notice: core.ANILIST_NOTICE,
          attribution: { ...core.ANILIST_ATTRIBUTION },
          wholeSeries: false,
        },
        cache: new Map(),
        match: { kind: 'ambiguous', candidates: [hxh2011, hxh1999] },
        candidates: [hxh2011, hxh1999],
        tokenInvalid: false,
        requests: 2,
      })
      .mockImplementationOnce(async (input) => ({
        sources: {
          source: 'tmdb',
          included: [
            {
              key: 'netflix',
              name: 'Netflix',
              logoUrl: null,
              url: 'https://www.themoviedb.org/tv/46298/watch?locale=AR',
              confirmedInAccount: false,
            },
          ],
          free: [],
          rentOrBuy: [],
          otherRegions: [],
          notice: null,
          attribution: { ...core.JUSTWATCH_ATTRIBUTION },
          wholeSeries: false,
        },
        cache: input.cache,
        match: { kind: 'manual', mediaType: 'tv', tmdbId: 46298, name: 'Hunter x Hunter', year: 2011 },
        candidates: [],
        tokenInvalid: false,
        requests: 1,
      }));

    await renderSheet(100);
    const toggleBtn = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('¿Es alguno de estos?'))!;
    await act(async () => toggleBtn.click());
    expect(host.textContent).toContain('Hunter x Hunter (1999)');

    const pick2011 = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('2011'))!;
    await act(async () => pick2011.click());
    await flush();

    // Se guardó como emparejamiento manual y recargó proveedores AR
    const savedCache = core.parseTmdbCache(localStorage.getItem(core.TMDB_CACHE_KEY));
    expect(savedCache.get(100)?.match).toMatchObject({ kind: 'manual', tmdbId: 46298 });
    expect(host.querySelector('section[aria-label="Dónde verlo"]')?.getAttribute('data-watch-source')).toBe('tmdb');

    // Corregir con "No es este": borra el emparejamiento y abre el buscador manual
    vi.mocked(core.searchTmdb).mockResolvedValueOnce([hxh1999]);
    const wrongBtn = [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'No es este')!;
    await act(async () => wrongBtn.click());
    await flush();

    const afterForget = core.parseTmdbCache(localStorage.getItem(core.TMDB_CACHE_KEY));
    expect(afterForget.has(100)).toBe(false);
    expect(host.textContent).toContain('Elegir coincidencia en TMDB');
    expect(host.textContent).toContain('Hunter x Hunter (1999)');
  });

  it('cae a AniList y marca token inválido si TMDB devuelve 401', async () => {
    saveTmdbToken('eyJhbGciOiJIUzI1NiJ9.tmdb_token_vencido_1234567890');
    vi.mocked(core.loadWhereToWatch).mockResolvedValueOnce({
      sources: {
        source: 'anilist',
        included: [],
        free: [],
        rentOrBuy: [],
        otherRegions: [],
        notice: core.ANILIST_NOTICE,
        attribution: { ...core.ANILIST_ATTRIBUTION },
        wholeSeries: false,
      },
      cache: new Map(),
      match: null,
      candidates: [],
      tokenInvalid: true,
      requests: 1,
    });

    await renderSheet(100);
    expect(isTmdbTokenInvalid()).toBe(true);
    const watch = host.querySelector('section[aria-label="Dónde verlo"]')!;
    expect(watch.getAttribute('data-watch-source')).toBe('anilist-fallback');
    expect(watch.textContent).toContain('Token de TMDB inválido');
    expect(watch.querySelector('a[href="https://www.crunchyroll.com/series/frieren"]')).not.toBeNull();
  });

  it('no renderiza links ni imágenes de hosts arbitrarios (evil.example / traversal) y usa singular con 1 candidato', async () => {
    saveTmdbToken('eyJhbGciOiJIUzI1NiJ9.tmdb_token_de_prueba_1234567890');
    vi.mocked(core.loadWhereToWatch).mockResolvedValueOnce({
      sources: {
        source: 'tmdb',
        included: [
          {
            key: 'x:funimation',
            name: 'Funimation',
            logoUrl: 'https://evil.example/tracker.png',
            url: 'https://evil.example/phish-funi',
            confirmedInAccount: false,
          },
        ],
        free: [],
        rentOrBuy: [],
        otherRegions: [],
        notice: null,
        attribution: { ...core.JUSTWATCH_ATTRIBUTION },
        wholeSeries: false,
      },
      cache: new Map(),
      match: { kind: 'auto', mediaType: 'tv', tmdbId: 1, name: 'Test', year: 2024 },
      candidates: [],
      tokenInvalid: false,
      requests: 1,
    });

    await renderSheet(100);
    const watch = host.querySelector('section[aria-label="Dónde verlo"]')!;
    expect(watch.textContent).toContain('Funimation');
    expect(watch.querySelector('a[href*="evil.example"]')).toBeNull();
    expect(watch.querySelector('img[src*="evil.example"]')).toBeNull();

    // Con 1 solo candidato ambiguo: texto singular y póster con traversal descartado
    act(() => root.unmount());
    root = createRoot(host);
    vi.mocked(core.loadWhereToWatch).mockResolvedValueOnce({
      sources: {
        source: 'anilist',
        included: [],
        free: [],
        rentOrBuy: [],
        otherRegions: [],
        notice: core.ANILIST_NOTICE,
        attribution: { ...core.ANILIST_ATTRIBUTION },
        wholeSeries: false,
      },
      cache: new Map(),
      match: {
        kind: 'ambiguous',
        candidates: [
          {
            mediaType: 'tv',
            id: 42,
            name: 'Candidato Único',
            originalName: 'Candidato Único',
            originalLanguage: 'ja',
            genreIds: [16],
            year: 2024,
            posterUrl: 'https://image.tmdb.org/t/p/../../evil?x=1',
          },
        ],
      },
      candidates: [
        {
          mediaType: 'tv',
          id: 42,
          name: 'Candidato Único',
          originalName: 'Candidato Único',
          originalLanguage: 'ja',
          genreIds: [16],
          year: 2024,
          posterUrl: 'https://image.tmdb.org/t/p/../../evil?x=1',
        },
      ],
      tokenInvalid: false,
      requests: 1,
    });

    await renderSheet(100);
    const watchSingle = host.querySelector('section[aria-label="Dónde verlo"]')!;
    expect(watchSingle.textContent).toContain('Hay un resultado parecido en TMDB.');
    expect(watchSingle.textContent).not.toContain('Hay varios resultados');
    const toggle = [...watchSingle.querySelectorAll('button')].find((b) => b.textContent?.trim() === '¿Es este?')!;
    await act(async () => toggle.click());
    expect(watchSingle.textContent).toContain('Candidato Único');
    expect(watchSingle.querySelector('img[src*="evil"]')).toBeNull();
  });

  it('reintenta TMDB al reabrir la ficha tras un error temporal o 429 sin quedar cacheado 5 minutos', async () => {
    saveTmdbToken('eyJhbGciOiJIUzI1NiJ9.tmdb_token_de_prueba_1234567890');
    vi.mocked(core.loadWhereToWatch)
      .mockResolvedValueOnce({
        sources: {
          source: 'anilist',
          included: [],
          free: [],
          rentOrBuy: [],
          otherRegions: [],
          notice: core.ANILIST_NOTICE,
          attribution: { ...core.ANILIST_ATTRIBUTION },
          wholeSeries: false,
        },
        cache: new Map(),
        match: null,
        candidates: [],
        tokenInvalid: false,
        requests: 1,
      })
      .mockResolvedValueOnce({
        sources: {
          source: 'tmdb',
          included: [
            {
              key: 'netflix',
              name: 'Netflix',
              logoUrl: null,
              url: 'https://www.themoviedb.org/tv/209867/watch?locale=AR',
              confirmedInAccount: false,
            },
          ],
          free: [],
          rentOrBuy: [],
          otherRegions: [],
          notice: null,
          attribution: { ...core.JUSTWATCH_ATTRIBUTION },
          wholeSeries: false,
        },
        cache: new Map(),
        match: { kind: 'auto', mediaType: 'tv', tmdbId: 209867, name: 'Frieren', year: 2023 },
        candidates: [],
        tokenInvalid: false,
        requests: 2,
      });

    const { client } = await renderSheet(100);
    expect(host.querySelector('section[aria-label="Dónde verlo"]')?.getAttribute('data-watch-source')).toBe('anilist-fallback');

    // Simular cierre y reapertura de la misma ficha con el MISMO QueryClient
    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <SessionContext.Provider value={{ token: 'tok', viewer: { id: 7, name: 'Agustín', avatar: null } }}>
            <div />
          </SessionContext.Provider>
        </QueryClientProvider>,
      );
    });
    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <SessionContext.Provider value={{ token: 'tok', viewer: { id: 7, name: 'Agustín', avatar: null } }}>
            <AnimeDetailSheet animeId={100} onClose={vi.fn()} />
          </SessionContext.Provider>
        </QueryClientProvider>,
      );
    });
    await flush();

    expect(core.loadWhereToWatch).toHaveBeenCalledTimes(2);
    expect(host.querySelector('section[aria-label="Dónde verlo"]')?.getAttribute('data-watch-source')).toBe('tmdb');
  });
});
