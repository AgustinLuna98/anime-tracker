import * as core from '@anime-tracker/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { logout, REMEMBERED_KEY, SESSION_ID_KEY } from '../auth.ts';
import {
  SEASON_CACHE_PREFIX,
  SEASON_CACHE_TTL_MS,
  clearSeasonCache,
  formatDayLabel,
  formatWeekRangeLabel,
  listBadgeFor,
  pickStreamingLink,
  readSeasonCache,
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

function makeEntry(mediaId: number, status: core.MediaListStatus = 'CURRENT'): core.MediaListEntry {
  return {
    id: mediaId * 10,
    mediaId,
    status,
    progress: 3,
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
      title: { romaji: `Serie ${mediaId}`, english: `Serie ${mediaId}`, native: null, userPreferred: `Serie ${mediaId}` },
      format: 'TV',
      isAdult: false,
      coverImage: { large: `https://img.example/${mediaId}.jpg`, color: '#ff5c8a' },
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

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.clearAllMocks();
  localStorage.clear();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  vi.mocked(core.fetchWatching).mockResolvedValue([makeEntry(101, 'CURRENT'), makeEntry(102, 'PAUSED')]);
  vi.mocked(core.fetchAiringSchedules).mockResolvedValue({ items: [], truncated: false });
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe('utilidades de calendario y caché', () => {
  it('formatea rangos semanales y encabezados de día en español', () => {
    expect(formatWeekRangeLabel(['2026-11-30', '2026-12-06'])).toBe('30 nov – 6 dic');
    expect(formatWeekRangeLabel(['2026-12-07', '2026-12-13'])).toBe('7 – 13 dic');
    expect(formatWeekRangeLabel(['2026-12-28', '2027-01-03'])).toBe('28 dic 2026 – 3 ene 2027');
    expect(formatDayLabel('2026-12-03', 4)).toMatchObject({ fullDay: 'Jueves', shortDay: 'Jue', heading: 'Jueves 3 dic' });
  });

  it('elige el mejor enlace de streaming válido para Argentina y descarta no disponibles', () => {
    const links: core.ExternalLink[] = [
      { site: 'Hulu', url: 'https://www.hulu.com/series/a', type: 'STREAMING', language: null, notes: null, isDisabled: false, color: null, icon: null },
      { site: 'YouTube', url: 'https://www.youtube.com/watch?v=123', type: 'STREAMING', language: null, notes: 'Muse Asia', isDisabled: false, color: null, icon: null },
      { site: 'Netflix', url: 'https://www.netflix.com/title/1', type: 'STREAMING', language: null, notes: null, isDisabled: false, color: null, icon: null },
      { site: 'Crunchyroll', url: 'https://malo.example/fake', type: 'STREAMING', language: null, notes: null, isDisabled: false, color: null, icon: null },
      { site: 'Crunchyroll', url: 'https://www.crunchyroll.com/series/ok', type: 'STREAMING', language: null, notes: null, isDisabled: false, color: null, icon: null },
    ];
    expect(pickStreamingLink(links)).toEqual({ site: 'Crunchyroll', url: 'https://www.crunchyroll.com/series/ok' });
    expect(pickStreamingLink([links[0]!, links[1]!])).toBeNull();
  });

  it('guarda "Toda la temporada" por 6 horas y la descarta al vencer', () => {
    const t0 = Date.parse('2026-12-03T15:00:00Z');
    const item = makeAiring(1, 50, 4, '2026-12-03T16:30:00Z');
    writeSeasonCache(7, '2026-11-30', { items: [item], truncated: false }, t0);
    expect(readSeasonCache(7, '2026-11-30', t0 + SEASON_CACHE_TTL_MS - 1000)?.items).toHaveLength(1);
    expect(readSeasonCache(7, '2026-11-30', t0 + SEASON_CACHE_TTL_MS)).toBeNull();
    localStorage.setItem('anime-tracker.calendar.season.v1.7', '{invalido');
    expect(readSeasonCache(7, '2026-11-30', t0)).toBeNull();
  });

  it('asigna la marca correcta según el estado en la lista', () => {
    const base = makeAiring(1, 10, 1, '2026-12-03T16:30:00Z');
    expect(listBadgeFor(base, new Map([[10, 'CURRENT']]))).toEqual({ label: 'Sigo', tone: 'accent' });
    expect(listBadgeFor(base, new Map([[10, 'PAUSED']]))).toEqual({ label: 'En pausa', tone: 'warning' });
    expect(listBadgeFor({ ...base, media: { ...base.media, mediaListEntry: { status: 'PLANNING', progress: 0 } } })).toEqual({
      label: 'Pendiente',
      tone: 'muted',
    });
    expect(listBadgeFor(base)).toBeNull();
  });

  it('rechaza hosts falsificados en todas las plataformas admitidas y acepta subdominios oficiales', () => {
    const platforms = [
      'Crunchyroll',
      'Netflix',
      'Amazon Prime Video',
      'Prime Video',
      'Disney Plus',
      'Disney+',
      'Max',
      'HBO Max',
      'Anime Onegai',
      'Pluto TV',
      'YouTube',
    ];
    for (const site of platforms) {
      expect(
        pickStreamingLink([
          { site, url: 'https://evil.example/login', type: 'STREAMING', language: null, notes: null, isDisabled: false, color: null, icon: null },
        ]),
      ).toBeNull();
    }
    expect(
      pickStreamingLink([
        { site: 'Max', url: 'https://play.max.com/show/abc', type: 'STREAMING', language: null, notes: null, isDisabled: false, color: null, icon: null },
      ]),
    ).toEqual({ site: 'Max', url: 'https://play.max.com/show/abc' });
    expect(
      pickStreamingLink([
        { site: 'Disney+', url: 'https://www.disneyplus.com/series/medalist', type: 'STREAMING', language: null, notes: null, isDisabled: false, color: null, icon: null },
      ]),
    ).toEqual({ site: 'Disney+', url: 'https://www.disneyplus.com/series/medalist' });
  });

  it('descarta entradas de caché con elementos corruptos, URLs inválidas o claves de prototipo', () => {
    const t0 = Date.parse('2026-12-03T15:00:00Z');
    const valid = makeAiring(1, 50, 4, '2026-12-03T16:30:00Z');
    const badEntries = [
      [null],
      [{ id: '1', episode: 1, airingAt: 10, media: valid.media }],
      [{ ...valid, media: { ...valid.media, title: null } }],
      [{ ...valid, media: { ...valid.media, siteUrl: 'javascript:alert(1)' } }],
      [{ ...valid, media: { ...valid.media, coverImage: { large: 'http://inseguro.example/a.jpg', color: null } } }],
      [{ ...valid, media: { ...valid.media, externalLinks: [{ site: 'Crunchyroll', url: 'javascript:alert(1)', type: 'STREAMING', isDisabled: false, language: null, notes: null, color: null, icon: null }] } }],
    ];
    for (const items of badEntries) {
      localStorage.setItem(`${SEASON_CACHE_PREFIX}7`, JSON.stringify({ '2026-11-30': { at: t0, truncated: false, items } }));
      expect(readSeasonCache(7, '2026-11-30', t0 + 1000)).toBeNull();
    }
    localStorage.setItem(`${SEASON_CACHE_PREFIX}7`, JSON.stringify({ '2026-11-30': { at: t0, truncated: false, items: [valid] } }));
    expect(readSeasonCache(7, 'constructor', t0 + 1000)).toBeNull();
    expect(readSeasonCache(7, '__proto__', t0 + 1000)).toBeNull();
  });

  it('borra todo el caché del calendario al llamar logout() y clearSeasonCache()', () => {
    const t0 = Date.parse('2026-12-03T15:00:00Z');
    const valid = makeAiring(1, 50, 4, '2026-12-03T16:30:00Z');
    writeSeasonCache(7, '2026-11-30', { items: [valid], truncated: false }, t0);
    writeSeasonCache(99, '2026-11-30', { items: [valid], truncated: false }, t0);
    localStorage.setItem(SESSION_ID_KEY, 'sesion-12345678');
    localStorage.setItem(REMEMBERED_KEY, JSON.stringify({ token: 'tok', sessionId: 'sesion-12345678', expiresAt: t0 + 60_000 }));
    localStorage.setItem('anime-tracker.client-id', '12345');

    logout('sesion-12345678');

    expect(localStorage.getItem(`${SEASON_CACHE_PREFIX}7`)).toBeNull();
    expect(localStorage.getItem(`${SEASON_CACHE_PREFIX}99`)).toBeNull();
    expect(localStorage.getItem('anime-tracker.client-id')).toBe('12345');

    writeSeasonCache(7, '2026-11-30', { items: [valid], truncated: false }, t0);
    clearSeasonCache();
    expect(localStorage.getItem(`${SEASON_CACHE_PREFIX}7`)).toBeNull();
  });
});

describe('Calendar UI', () => {
  it('muestra estado de carga con texto claro mientras espera a AniList', async () => {
    vi.mocked(core.fetchWatching).mockImplementation(() => new Promise(() => {}));
    await renderCalendar();
    expect(host.querySelector('[role="status"]')?.textContent).toContain('Cargando los estrenos de tu lista');
  });

  it('muestra "Lo que sigo" con hora local AR, portada, Ep N, Sale en Japón, marca de lista y hoy destacado', async () => {
    const items = [
      // Jueves 3 dic 13:30 AR (futuro respecto a 12:00 AR)
      makeAiring(1, 101, 7, '2026-12-03T16:30:00Z', {
        title: { romaji: 'Dandadan', english: 'DAN DA DAN', native: null, userPreferred: 'DAN DA DAN' },
        externalLinks: [
          { site: 'Crunchyroll', url: 'https://www.crunchyroll.com/series/dandadan', type: 'STREAMING', language: null, notes: null, isDisabled: false, color: null, icon: null },
        ],
      }),
      // Jueves 3 dic 09:00 AR (pasado respecto a 12:00 AR)
      makeAiring(2, 102, 12, '2026-12-03T12:00:00Z', {
        title: { romaji: 'Frieren', english: 'Frieren', native: null, userPreferred: 'Frieren' },
      }),
    ];
    vi.mocked(core.fetchAiringSchedules).mockResolvedValueOnce({ items, truncated: false });

    await renderCalendar();

    expect(core.fetchAiringSchedules).toHaveBeenCalledWith(
      expect.objectContaining({ mediaIds: [101, 102] }),
      'tok',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(host.textContent).toContain('30 nov – 6 dic');
    expect(host.textContent).toContain('Hora de Argentina · Sale en Japón');

    const todaySection = host.querySelector('section[data-today="true"]');
    expect(todaySection).not.toBeNull();
    expect(todaySection?.textContent).toContain('Jueves 3 dic');
    expect(todaySection?.textContent).toContain('Hoy');
    expect(todaySection?.textContent).toContain('13:30');
    expect(todaySection?.textContent).toContain('Ep 7');
    expect(todaySection?.textContent).toContain('Sale en Japón');
    expect(todaySection?.textContent).toContain('Salió en Japón');
    expect(todaySection?.textContent).toContain('DAN DA DAN');
    expect(todaySection?.textContent).toContain('Sigo');
    expect(todaySection?.textContent).toContain('En pausa');

    const watchLink = todaySection?.querySelector('a[href="https://www.crunchyroll.com/series/dandadan"]');
    expect(watchLink?.textContent).toContain('Ver');

    const titleLink = todaySection?.querySelector<HTMLAnchorElement>('h3 a[href="#/anime/101"]');
    expect(titleLink).not.toBeNull();
    expect(titleLink?.className).toContain('min-h-6');
  });

  it('navega a semana siguiente y anterior y vuelve a la actual con "Hoy"', async () => {
    vi.mocked(core.fetchAiringSchedules).mockResolvedValue({
      items: [makeAiring(1, 101, 8, '2026-12-03T16:30:00Z')],
      truncated: false,
    });
    await renderCalendar();
    expect(host.textContent).toContain('30 nov – 6 dic');

    const nextBtn = host.querySelector<HTMLButtonElement>('button[aria-label="Semana siguiente"]')!;
    await act(async () => nextBtn.click());
    await flush();
    expect(host.textContent).toContain('7 – 13 dic');

    const prevBtn = host.querySelector<HTMLButtonElement>('button[aria-label="Semana anterior"]')!;
    await act(async () => prevBtn.click());
    await act(async () => prevBtn.click());
    expect(host.textContent).toContain('23 – 29 nov');

    const todayBtn = [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Hoy')!;
    await act(async () => todayBtn.click());
    await flush();
    expect(host.textContent).toContain('30 nov – 6 dic');
  });

  it('cambia a "Toda la temporada", reutiliza caché de 6 h y avisa si se truncó', async () => {
    const seasonItem = makeAiring(9, 200, 3, '2026-12-04T18:00:00Z', {
      title: { romaji: 'Nuevo Estreno', english: null, native: null, userPreferred: 'Nuevo Estreno' },
      mediaListEntry: { status: 'PLANNING', progress: 0 },
    });
    vi.mocked(core.fetchAiringSchedules)
      .mockResolvedValueOnce({ items: [], truncated: false })
      .mockResolvedValueOnce({ items: [seasonItem], truncated: true });

    await renderCalendar();

    const seasonBtn = [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Toda la temporada')!;
    await act(async () => seasonBtn.click());
    await flush();

    expect(core.fetchAiringSchedules).toHaveBeenCalledTimes(2);
    expect(core.fetchAiringSchedules).toHaveBeenLastCalledWith(
      expect.not.objectContaining({ mediaIds: expect.anything() }),
      'tok',
      expect.any(Object),
    );
    expect(host.textContent).toContain('Nuevo Estreno');
    expect(host.textContent).toContain('Pendiente');
    expect(host.textContent).toContain('se muestran los primeros 1 episodios');

    // Al volver a montar con otro QueryClient, lee desde la caché de 6 h en localStorage sin consultar AniList
    act(() => root.unmount());
    root = createRoot(host);
    vi.mocked(core.fetchAiringSchedules).mockClear();
    await renderCalendar();
    const seasonBtn2 = [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Toda la temporada')!;
    await act(async () => seasonBtn2.click());
    await flush();
    // Solo se llamó 1 vez (para "Lo que sigo" inicial), 0 veces para "Toda la temporada"
    expect(core.fetchAiringSchedules).toHaveBeenCalledTimes(1);
    expect(host.textContent).toContain('Nuevo Estreno');
  });

  it('muestra estado vacío cuando no seguís animes y permite pasar a Toda la temporada', async () => {
    vi.mocked(core.fetchWatching).mockResolvedValueOnce([]);
    await renderCalendar();
    expect(host.textContent).toContain('Todavía no estás siguiendo animes');
    const switchBtn = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('Ver toda la temporada'))!;
    await act(async () => switchBtn.click());
    await flush();
    expect(core.fetchAiringSchedules).toHaveBeenCalled();
  });

  it('muestra error con Reintentar y respeta la pausa por límite de cuota', async () => {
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
      const retryBtn = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('Reintentando'))!;
      expect(retryBtn.disabled).toBe(true);
      expect(retryBtn.textContent).toBe('Reintentando en 10 s');

      await act(async () => vi.advanceTimersByTimeAsync(10_000));
      expect(retryBtn.disabled).toBe(false);
      expect(retryBtn.textContent).toBe('Reintentar');

      await act(async () => retryBtn.click());
      await flush();
      expect(host.textContent).toContain('Ep 5');
    } finally {
      vi.useRealTimers();
    }
  });

  it('permite elegir otro día o ver toda la semana desde la barra de días en el celular', async () => {
    const items = [
      makeAiring(1, 101, 7, '2026-12-03T16:30:00Z'), // jueves (hoy)
      makeAiring(2, 102, 4, '2026-12-05T18:00:00Z'), // sábado
    ];
    vi.mocked(core.fetchAiringSchedules).mockResolvedValueOnce({ items, truncated: false });
    await renderCalendar();

    const thuSection = host.querySelector('section[aria-labelledby="cal-day-2026-12-03"]')!;
    const satSection = host.querySelector('section[aria-labelledby="cal-day-2026-12-05"]')!;
    expect(thuSection.className).toContain('block');
    expect(satSection.className).toContain('hidden');

    const satBtn = host.querySelector<HTMLButtonElement>('button[aria-label^="Sábado 5 dic"]')!;
    await act(async () => satBtn.click());
    expect(satSection.className).not.toContain('hidden');
    expect(thuSection.className).toContain('hidden');

    const allBtn = [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Semana')!;
    await act(async () => allBtn.click());
    expect(thuSection.className).not.toContain('hidden');
    expect(satSection.className).not.toContain('hidden');
  });

  it('recarga desde AniList si el caché de Toda la temporada está corrupto y oculta "Ver" ante hosts inválidos', async () => {
    localStorage.setItem(`${SEASON_CACHE_PREFIX}7`, JSON.stringify({ '2026-11-30': { at: Date.now(), truncated: false, items: [null] } }));
    const spoofed = makeAiring(15, 300, 2, '2026-12-03T16:30:00Z', {
      title: { romaji: 'Anime Seguro', english: null, native: null, userPreferred: 'Anime Seguro' },
      coverImage: { large: 'http://inseguro.example/portada.jpg', color: null },
      externalLinks: [
        { site: 'Disney Plus', url: 'https://evil.example/login', type: 'STREAMING', language: null, notes: null, isDisabled: false, color: null, icon: null },
      ],
    });
    vi.mocked(core.fetchAiringSchedules)
      .mockResolvedValueOnce({ items: [], truncated: false })
      .mockResolvedValueOnce({ items: [spoofed], truncated: false });

    await renderCalendar();
    const seasonBtn = [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Toda la temporada')!;
    await act(async () => seasonBtn.click());
    await flush();

    expect(core.fetchAiringSchedules).toHaveBeenCalledTimes(2);
    expect(host.textContent).toContain('Anime Seguro');
    expect(host.querySelector('a[href*="evil.example"]')).toBeNull();
    expect(host.querySelector('img[src*="inseguro.example"]')).toBeNull();
  });
});