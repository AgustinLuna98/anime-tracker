import * as core from '@anime-tracker/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { logout, REMEMBERED_KEY, SESSION_ID_KEY } from '../auth.ts';
import {
  HOVER_OPEN_DELAY_MS,
  SEASON_CACHE_PREFIX,
  SEASON_CACHE_TTL_MS,
  clearSeasonCache,
  computeHoverCardPosition,
  episodeReleaseMark,
  formatDayLabel,
  formatEpisodeCode,
  formatWeekRangeLabel,
  listBadgeFor,
  pickEpisodeThumbnail,
  pickStreamingLink,
  readSeasonCache,
  synopsisPlainText,
  writeSeasonCache,
} from '../calendar.ts';
import { SessionContext } from '../session.tsx';
import Calendar from './Calendar.tsx';

vi.mock('@anime-tracker/core', async (original) => ({
  ...(await original<typeof core>()),
  fetchWatching: vi.fn(),
  fetchAiringSchedules: vi.fn(),
}));

// Jueves 3 dic 2026 15:00 UTC = 12:00 en Argentina (semana 30 nov – 6 dic 2026)
const NOW = new Date('2026-12-03T15:00:00Z');
const at = (iso: string) => Math.floor(Date.parse(iso) / 1000);

function makeEntry(mediaId: number, status: core.MediaListStatus = 'CURRENT', progress = 8): core.MediaListEntry {
  return {
    id: mediaId * 10,
    mediaId,
    status,
    progress,
    updatedAt: 1_700_000_000,
    media: {
      id: mediaId,
      title: { romaji: `Anime ${mediaId}`, english: null, native: null, userPreferred: `Anime ${mediaId}` },
      synonyms: [],
      format: 'TV',
      status: 'RELEASING',
      episodes: 12,
      seasonYear: 2026,
      coverImage: { extraLarge: null, large: `https://img.example/${mediaId}.jpg`, color: null },
      bannerImage: null,
      siteUrl: `https://anilist.co/anime/${mediaId}`,
      nextAiringEpisode: null,
      streamingEpisodes: [],
    },
  };
}

function makeAiring(
  id: number,
  mediaId: number,
  episode: number,
  isoUtc: string,
  extra: Partial<core.AiringItem['media']> = {},
): core.AiringItem {
  return {
    id,
    episode,
    airingAt: at(isoUtc),
    media: {
      id: mediaId,
      title: {
        romaji: `Serie ${mediaId}`,
        english: `Serie ${mediaId}`,
        native: `シリーズ ${mediaId}`,
        userPreferred: `Serie ${mediaId}`,
      },
      format: 'TV',
      episodes: 12,
      isAdult: false,
      coverImage: { large: `https://img.example/${mediaId}-cover.jpg`, color: '#ff5c8a' },
      bannerImage: null,
      synopsis: '<b>Sinopsis</b> de prueba<br>segunda línea.',
      genres: ['Action', 'Fantasy'],
      averageScore: 84,
      studios: ['MAPPA'],
      streamingEpisodes: [],
      siteUrl: `https://anilist.co/anime/${mediaId}`,
      mediaListEntry: null,
      externalLinks: [],
      ...extra,
    },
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

async function renderCalendar(now = NOW) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <SessionContext.Provider value={{ token: 'tok', viewer: { id: 7, name: 'Agustín', avatar: null } }}>
          <Calendar now={now} />
        </SessionContext.Provider>
      </QueryClientProvider>,
    );
  });
  await flush();
  return client;
}

async function openFilterAndPick(label: string) {
  const filterBtn = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('Filtro'))!;
  await act(async () => filterBtn.click());
  const option = [...host.querySelectorAll('[role="menuitemradio"]')].find((b) => b.textContent?.includes(label)) as HTMLButtonElement;
  await act(async () => option.click());
  await flush();
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.clearAllMocks();
  localStorage.clear();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  vi.mocked(core.fetchWatching).mockResolvedValue([makeEntry(101, 'CURRENT', 8), makeEntry(102, 'PAUSED', 4)]);
  vi.mocked(core.fetchAiringSchedules).mockResolvedValue({ items: [], truncated: false });
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe('utilidades de calendario, miniaturas, marcas y caché', () => {
  it('formatea rangos semanales y encabezados de día en español', () => {
    expect(formatWeekRangeLabel(['2026-11-30', '2026-12-06'])).toBe('30 nov – 6 dic');
    expect(formatWeekRangeLabel(['2026-12-07', '2026-12-13'])).toBe('7 – 13 dic');
    expect(formatWeekRangeLabel(['2026-12-28', '2027-01-03'])).toBe('28 dic 2026 – 3 ene 2027');
    expect(formatDayLabel('2026-12-03', 4)).toMatchObject({ fullDay: 'Jueves', shortDay: 'Jue', shortDate: '3 dic', heading: 'Jueves 3 dic' });
  });

  it('elige la miniatura 16:9 en orden: episodio exacto → más reciente → banner → portada (solo HTTPS)', () => {
    const exact = makeAiring(1, 10, 5, '2026-12-03T15:00:00Z', {
      bannerImage: 'https://img.example/banner.jpg',
      streamingEpisodes: [
        { title: 'Episode 4 - Antes', thumbnail: 'https://img.example/ep4.jpg', url: null, site: 'Crunchyroll' },
        { title: 'Episode 5 - Actual', thumbnail: 'https://img.example/ep5.jpg', url: null, site: 'Crunchyroll' },
      ],
    });
    expect(pickEpisodeThumbnail(exact)).toEqual({ src: 'https://img.example/ep5.jpg', kind: 'episode' });

    const latest = makeAiring(2, 10, 6, '2026-12-03T15:00:00Z', {
      bannerImage: 'https://img.example/banner.jpg',
      streamingEpisodes: [
        { title: 'Episode 3', thumbnail: 'https://img.example/ep3.jpg', url: null, site: 'Crunchyroll' },
        { title: 'Episode 5', thumbnail: 'https://img.example/ep5.jpg', url: null, site: 'Crunchyroll' },
      ],
    });
    expect(pickEpisodeThumbnail(latest)).toEqual({ src: 'https://img.example/ep5.jpg', kind: 'episode' });

    const banner = makeAiring(3, 10, 2, '2026-12-03T15:00:00Z', {
      bannerImage: 'https://img.example/banner.jpg',
      streamingEpisodes: [{ title: 'Episode 2', thumbnail: 'http://insecure.example/ep2.jpg', url: null, site: null }],
    });
    expect(pickEpisodeThumbnail(banner)).toEqual({ src: 'https://img.example/banner.jpg', kind: 'banner' });

    const cover = makeAiring(4, 10, 2, '2026-12-03T15:00:00Z', {
      bannerImage: 'javascript:alert(1)',
      coverImage: { large: 'https://img.example/cover.jpg', color: '#7c5cff' },
      streamingEpisodes: [],
    });
    expect(pickEpisodeThumbnail(cover)).toEqual({ src: 'https://img.example/cover.jpg', kind: 'cover' });
  });

  it('arma "T2 · Ep 10" si hay temporada en el título y "Ep 10" si no', () => {
    const s2 = makeAiring(1, 10, 10, '2026-12-03T15:00:00Z', {
      title: { english: "Frieren: Beyond Journey's End Season 2", romaji: 'Sousou no Frieren 2nd Season', native: null, userPreferred: null },
    });
    const plain = makeAiring(2, 11, 10, '2026-12-03T15:00:00Z', {
      title: { english: 'Dandadan', romaji: 'Dandadan', native: null, userPreferred: 'Dandadan' },
    });
    expect(formatEpisodeCode(s2)).toBe('T2 · Ep 10');
    expect(formatEpisodeCode(plain)).toBe('Ep 10');
  });

  it('marca Estreno en episodio 1 y Final en el último episodio conocido', () => {
    expect(episodeReleaseMark(makeAiring(1, 10, 1, '2026-12-03T15:00:00Z', { episodes: 12 }))).toEqual({
      kind: 'premiere',
      label: 'Estreno',
    });
    expect(episodeReleaseMark(makeAiring(2, 10, 12, '2026-12-03T15:00:00Z', { episodes: 12 }))).toEqual({
      kind: 'finale',
      label: 'Final',
    });
    expect(episodeReleaseMark(makeAiring(3, 10, 6, '2026-12-03T15:00:00Z', { episodes: 12 }))).toBeNull();
    expect(episodeReleaseMark(makeAiring(4, 10, 12, '2026-12-03T15:00:00Z', { episodes: null }))).toBeNull();
  });

  it('posiciona el hover card sin salirse del viewport (derecha o izquierda según espacio)', () => {
    const leftSide = computeHoverCardPosition(
      { top: 180, left: 100, right: 260, bottom: 380, width: 160, height: 200 },
      { width: 1280, height: 800 },
      { width: 340, height: 260 },
    );
    expect(leftSide.side).toBe('right');
    expect(leftSide.left).toBe(272);

    const rightEdge = computeHoverCardPosition(
      { top: 680, left: 1080, right: 1250, bottom: 780, width: 170, height: 100 },
      { width: 1280, height: 800 },
      { width: 340, height: 260 },
    );
    expect(rightEdge.side).toBe('left');
    expect(rightEdge.left).toBeLessThan(1080);
    expect(rightEdge.top + 260).toBeLessThanOrEqual(800 - 12);
  });

  it('convierte sinopsis saneada a texto plano limpio', () => {
    expect(synopsisPlainText('<b>Hola</b><br>Mundo &amp; amigos')).toBe('Hola Mundo & amigos');
  });

  it('guarda "Toda la temporada" por 6 horas, descarta corruptos y limpia al cerrar sesión', () => {
    const t0 = Date.parse('2026-12-03T15:00:00Z');
    const item = makeAiring(1, 50, 4, '2026-12-03T16:30:00Z');
    writeSeasonCache(7, '2026-11-30', { items: [item], truncated: false }, t0);
    expect(readSeasonCache(7, '2026-11-30', t0 + SEASON_CACHE_TTL_MS - 1000)?.items).toHaveLength(1);
    expect(readSeasonCache(7, '2026-11-30', t0 + SEASON_CACHE_TTL_MS)).toBeNull();

    localStorage.setItem(`${SEASON_CACHE_PREFIX}7`, JSON.stringify({ '2026-11-30': { at: t0, truncated: false, items: [null] } }));
    expect(readSeasonCache(7, '2026-11-30', t0)).toBeNull();

    writeSeasonCache(7, '2026-11-30', { items: [item], truncated: false }, t0);
    clearSeasonCache();
    expect(readSeasonCache(7, '2026-11-30', t0)).toBeNull();

    // Compatibilidad con helpers existentes
    expect(listBadgeFor(item, new Map([[50, 'CURRENT']]))).toEqual({ label: 'Sigo', tone: 'accent' });
    expect(
      pickStreamingLink([
        { site: 'Crunchyroll', url: 'https://www.crunchyroll.com/series/ok', type: 'STREAMING', language: null, notes: null, isDisabled: false, color: null, icon: null },
      ]),
    ).toEqual({ site: 'Crunchyroll', url: 'https://www.crunchyroll.com/series/ok' });
    localStorage.setItem(SESSION_ID_KEY, 's1');
    localStorage.setItem(REMEMBERED_KEY, '1');
    logout('s1');
  });
});

describe('Calendar v2', () => {
  it('muestra grilla de 7 columnas lunes–domingo, marca Hoy, ordena por hora 24h y muestra "Sin episodios"', async () => {
    const items = [
      makeAiring(2, 102, 12, '2026-12-03T18:00:00Z', {
        title: { english: 'Late Show', romaji: 'Late Show', native: null, userPreferred: 'Late Show' },
        episodes: 12,
      }),
      makeAiring(1, 101, 1, '2026-12-03T13:30:00Z', {
        title: { english: 'Early Show Season 2', romaji: 'Early Show 2', native: 'アーリー', userPreferred: 'Early Show Season 2' },
        episodes: 24,
        streamingEpisodes: [{ title: 'Episode 1', thumbnail: 'https://img.example/early-ep1.jpg', url: null, site: 'Crunchyroll' }],
      }),
    ];
    vi.mocked(core.fetchAiringSchedules).mockResolvedValueOnce({ items, truncated: false });

    await renderCalendar();

    expect(host.textContent).toContain('Horarios en hora de Argentina (GMT-3)');
    expect(host.querySelector('[data-testid="week-range"]')?.textContent).toBe('30 nov – 6 dic');

    const desktopGrid = host.querySelector('[data-testid="calendar-desktop-grid"]')!;
    const dayCols = [...desktopGrid.querySelectorAll(':scope > section')];
    expect(dayCols).toHaveLength(7);
    expect(dayCols[3]!.getAttribute('data-today')).toBe('true');
    expect(dayCols[0]!.textContent).toContain('Sin episodios');

    // Jueves ordenado por hora: 10:30 antes que 15:00
    const thuLinks = [...dayCols[3]!.querySelectorAll('a')];
    expect(thuLinks).toHaveLength(2);
    expect(thuLinks[0]!.textContent).toContain('10:30');
    expect(thuLinks[0]!.textContent).toContain('Early Show Season 2');
    expect(thuLinks[0]!.textContent).toContain('T2 · Ep 1');
    expect(thuLinks[0]!.textContent).toContain('Estreno');
    expect(thuLinks[0]!.getAttribute('href')).toBe('#/anime/101');
    expect(thuLinks[0]!.querySelector('[data-bookmarked="true"]')).not.toBeNull();

    expect(thuLinks[1]!.textContent).toContain('15:00');
    expect(thuLinks[1]!.textContent).toContain('Final');
    expect(thuLinks[1]!.textContent).toContain('Ep 12');

    // Navegación semanal y volver a Hoy
    const nextBtn = host.querySelector<HTMLButtonElement>('button[aria-label="Semana siguiente"]')!;
    await act(async () => nextBtn.click());
    await flush();
    expect(host.querySelector('[data-testid="week-range"]')?.textContent).toBe('7 – 13 dic');

    const todayBtn = [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Hoy')!;
    await act(async () => todayBtn.click());
    await flush();
    expect(host.querySelector('[data-testid="week-range"]')?.textContent).toBe('30 nov – 6 dic');
  });

  it('abre el hover card con retardo de 300 ms o con foco del teclado, y muestra detalles y progreso', async () => {
    vi.useFakeTimers();
    try {
      const item = makeAiring(10, 101, 9, '2026-12-03T16:00:00Z', {
        title: { english: 'Apothecary Diaries Season 2', romaji: 'Kusuriya no Hitorigoto 2', native: '薬屋のひとりごと', userPreferred: 'Apothecary Diaries Season 2' },
        episodes: 24,
        averageScore: 89,
        genres: ['Drama', 'Mystery'],
        studios: ['OLM'],
        synopsis: '<i>Maomao</i> investiga un misterio en palacio.<br>Segunda parte.',
      });
      vi.mocked(core.fetchAiringSchedules).mockResolvedValueOnce({ items: [item], truncated: false });

      await renderCalendar();

      const desktopCard = host.querySelector<HTMLAnchorElement>('[data-testid="calendar-desktop-grid"] a[href="#/anime/101"]')!;
      expect(document.querySelector('[data-testid="calendar-hover-card"]')).toBeNull();

      // Mouseenter: no aparece antes de 300 ms
      await act(async () => {
        desktopCard.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
        await vi.advanceTimersByTimeAsync(HOVER_OPEN_DELAY_MS - 50);
      });
      expect(document.querySelector('[data-testid="calendar-hover-card"]')).toBeNull();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(60);
      });
      const hoverCard = document.querySelector('[data-testid="calendar-hover-card"]');
      expect(hoverCard).not.toBeNull();
      expect(hoverCard!.textContent).toContain('Apothecary Diaries Season 2');
      expect(hoverCard!.textContent).toContain('薬屋のひとりごと');
      expect(hoverCard!.textContent).toContain('89%');
      expect(hoverCard!.textContent).toContain('Drama');
      expect(hoverCard!.textContent).toContain('OLM');
      expect(hoverCard!.textContent).toContain('24 eps');
      expect(hoverCard!.textContent).toContain('Viendo');
      expect(hoverCard!.textContent).toContain('Vas por el ep 8');
      expect(hoverCard!.textContent).toContain('Maomao investiga un misterio en palacio.');

      // Escape lo cierra
      await act(async () => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      });
      expect(document.querySelector('[data-testid="calendar-hover-card"]')).toBeNull();

      // Foco del teclado abre el hover card por accesibilidad
      await act(async () => {
        desktopCard.focus();
      });
      const focusCard = document.querySelector('[data-testid="calendar-hover-card"]');
      expect(focusCard).not.toBeNull();
      expect(desktopCard.getAttribute('aria-describedby')).toBe(focusCard!.id);

      await act(async () => {
        desktopCard.blur();
      });
      expect(document.querySelector('[data-testid="calendar-hover-card"]')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('vista de celular: abre en el día de hoy, cambia de día desde la tira y no abre hover card', async () => {
    const items = [
      makeAiring(1, 101, 7, '2026-12-03T16:30:00Z', {
        title: { english: 'Thursday Anime', romaji: 'Thursday Anime', native: null, userPreferred: 'Thursday Anime' },
      }),
      makeAiring(2, 102, 4, '2026-12-05T18:00:00Z', {
        title: { english: 'Saturday Anime', romaji: 'Saturday Anime', native: null, userPreferred: 'Saturday Anime' },
      }),
    ];
    vi.mocked(core.fetchAiringSchedules).mockResolvedValueOnce({ items, truncated: false });

    await renderCalendar();

    const mobile = host.querySelector('[data-testid="calendar-mobile-view"]')!;
    const tabs = [...mobile.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
    expect(tabs).toHaveLength(7);
    // Jueves (índice 3) es Hoy y arranca seleccionado
    expect(tabs[3]!.getAttribute('aria-selected')).toBe('true');
    expect(mobile.querySelector('[role="tabpanel"]')?.textContent).toContain('Thursday Anime');
    expect(mobile.querySelector('[role="tabpanel"]')?.textContent).not.toContain('Saturday Anime');

    // Al tocar el enlace móvil no aparece hover card
    const mobileLink = mobile.querySelector<HTMLAnchorElement>('a[href="#/anime/101"]')!;
    await act(async () => mobileLink.focus());
    expect(document.querySelector('[data-testid="calendar-hover-card"]')).toBeNull();

    // Cambiar al sábado (índice 5)
    await act(async () => tabs[5]!.click());
    expect(tabs[5]!.getAttribute('aria-selected')).toBe('true');
    expect(mobile.querySelector('[role="tabpanel"]')?.textContent).toContain('Saturday Anime');

    // Día sin episodios (lunes, índice 0)
    await act(async () => tabs[0]!.click());
    expect(mobile.querySelector('[role="tabpanel"]')?.textContent).toContain('Sin episodios');
  });

  it('cambia entre Lo que sigo y Toda la temporada desde el botón Filtro y muestra marcador vacío si no está en lista', async () => {
    const seasonalItem = makeAiring(99, 555, 3, '2026-12-03T16:00:00Z', {
      title: { english: 'New Seasonal Show', romaji: 'New Seasonal Show', native: null, userPreferred: 'New Seasonal Show' },
      mediaListEntry: null,
    });
    vi.mocked(core.fetchAiringSchedules)
      .mockResolvedValueOnce({ items: [], truncated: false })
      .mockResolvedValueOnce({ items: [seasonalItem], truncated: false });

    await renderCalendar();
    await openFilterAndPick('Toda la temporada');

    expect(core.fetchAiringSchedules).toHaveBeenCalledTimes(2);
    const desktopCard = host.querySelector('[data-testid="calendar-desktop-grid"] a[href="#/anime/555"]')!;
    expect(desktopCard.textContent).toContain('New Seasonal Show');
    expect(desktopCard.querySelector('[data-bookmarked="false"]')).not.toBeNull();
  });

  it('muestra error con Reintentar y RateLimitNotice ante pausa por 429', async () => {
    vi.useFakeTimers();
    try {
      let notify!: (pause: core.RateLimitPause | null) => void;
      vi.spyOn(core, 'onRateLimitPause').mockImplementation((listener) => {
        notify = listener;
        return () => {};
      });
      vi.mocked(core.fetchAiringSchedules)
        .mockRejectedValueOnce(new core.AniListError('Límite alcanzado', 429))
        .mockResolvedValueOnce({ items: [makeAiring(1, 101, 5, '2026-12-03T16:30:00Z')], truncated: false });

      await renderCalendar();
      expect(host.querySelector('[role="alert"]')?.textContent).toContain('Límite alcanzado');

      act(() => notify({ reason: 'rate-limit', until: Date.now() + 10_000 }));
      expect(host.textContent).toContain('10 s');

      const retryBtn = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('Reintentando'))!;
      expect(retryBtn.disabled).toBe(true);

      await act(async () => vi.advanceTimersByTimeAsync(10_000));
      expect(retryBtn.disabled).toBe(false);
      await act(async () => retryBtn.click());
      await flush();
      expect(host.textContent).toContain('Ep 5');
    } finally {
      vi.useRealTimers();
    }
  });
});
