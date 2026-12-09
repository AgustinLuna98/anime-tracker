import * as core from '@anime-tracker/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { logout, REMEMBERED_KEY, SESSION_ID_KEY } from '../auth.ts';
import {
  HOVER_OPEN_DELAY_MS,
  MAX_CACHED_WEEKS,
  SEASON_CACHE_PREFIX,
  SEASON_CACHE_TTL_MS,
  clearSeasonCache,
  compactAiringItem,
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
      coverImage: { extraLarge: null, large: `https://s4.anilist.co/file/anilistcdn/media/anime/cover/${mediaId}.jpg`, color: null },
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
      coverImage: { large: `https://s4.anilist.co/file/anilistcdn/media/anime/cover/${mediaId}.jpg`, color: '#ff5c8a' },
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
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('utilidades de calendario, allowlist de imágenes, marcas y caché compacta', () => {
  it('formatea rangos semanales y encabezados de día en español', () => {
    expect(formatWeekRangeLabel(['2026-11-30', '2026-12-06'])).toBe('30 nov – 6 dic');
    expect(formatWeekRangeLabel(['2026-12-07', '2026-12-13'])).toBe('7 – 13 dic');
    expect(formatWeekRangeLabel(['2026-12-28', '2027-01-03'])).toBe('28 dic 2026 – 3 ene 2027');
    expect(formatDayLabel('2026-12-03', 4)).toMatchObject({ fullDay: 'Jueves', shortDay: 'Jue', shortDate: '3 dic', heading: 'Jueves 3 dic' });
  });

  it('elige miniatura 16:9 solo desde hosts permitidos y cae al siguiente respaldo ante evil.example', () => {
    const exact = makeAiring(1, 10, 5, '2026-12-03T15:00:00Z', {
      bannerImage: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/10.jpg',
      streamingEpisodes: [
        { title: 'Episode 4 - Antes', thumbnail: 'https://img1.ak.crunchyroll.com/ep4.jpg', url: null, site: 'Crunchyroll' },
        { title: 'Episode 5 - Actual', thumbnail: 'https://img1.ak.crunchyroll.com/ep5.jpg', url: null, site: 'Crunchyroll' },
      ],
    });
    expect(pickEpisodeThumbnail(exact)).toEqual({ src: 'https://img1.ak.crunchyroll.com/ep5.jpg', kind: 'episode' });

    const latest = makeAiring(2, 10, 6, '2026-12-03T15:00:00Z', {
      bannerImage: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/10.jpg',
      streamingEpisodes: [
        { title: 'Episode 3', thumbnail: 'https://imgsrv.crunchyroll.com/ep3.jpg', url: null, site: 'Crunchyroll' },
        { title: 'Episode 5', thumbnail: 'https://img1.ak.crunchyroll.com/ep5.jpg', url: null, site: 'Crunchyroll' },
      ],
    });
    expect(pickEpisodeThumbnail(latest)).toEqual({ src: 'https://img1.ak.crunchyroll.com/ep5.jpg', kind: 'episode' });

    // evil.example en miniatura cae al banner de AniList
    const evilThumb = makeAiring(3, 10, 2, '2026-12-03T15:00:00Z', {
      bannerImage: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/10.jpg',
      streamingEpisodes: [
        { title: 'Episode 2', thumbnail: 'https://evil.example/tracker.png', url: null, site: 'Crunchyroll' },
      ],
    });
    expect(pickEpisodeThumbnail(evilThumb)).toEqual({
      src: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/10.jpg',
      kind: 'banner',
    });

    // evil.example en banner y puerto/credenciales en miniatura caen a coverImage de AniList
    const evilBanner = makeAiring(4, 10, 2, '2026-12-03T15:00:00Z', {
      bannerImage: 'https://evil.example/banner.png',
      coverImage: { large: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/10.jpg', color: '#7c5cff' },
      streamingEpisodes: [
        { title: 'Episode 2', thumbnail: 'https://img1.ak.crunchyroll.com:8443/ep2.jpg', url: null, site: 'Crunchyroll' },
      ],
    });
    expect(pickEpisodeThumbnail(evilBanner)).toEqual({
      src: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/10.jpg',
      kind: 'cover',
    });

    // evil.example en todas las fuentes devuelve null
    const allEvil = makeAiring(5, 10, 2, '2026-12-03T15:00:00Z', {
      bannerImage: 'https://evil.example/banner.png',
      coverImage: { large: 'https://evil.example/cover.png', color: null },
      streamingEpisodes: [{ title: 'Episode 2', thumbnail: 'https://evil.example/ep.png', url: null, site: null }],
    });
    expect(pickEpisodeThumbnail(allEvil)).toBeNull();
  });

  it('rechaza evil.example al leer la caché de localStorage', () => {
    const t0 = Date.parse('2026-12-03T15:00:00Z');
    const poisoned = makeAiring(1, 50, 4, '2026-12-03T16:30:00Z', {
      coverImage: { large: 'https://evil.example/cover.png', color: null },
    });
    localStorage.setItem(
      `${SEASON_CACHE_PREFIX}7`,
      JSON.stringify({ '2026-11-30': { at: t0, truncated: false, items: [poisoned] } }),
    );
    expect(readSeasonCache(7, '2026-11-30', t0)).toBeNull();

    const poisonedThumb = makeAiring(2, 51, 4, '2026-12-03T16:30:00Z', {
      streamingEpisodes: [{ title: 'Episode 4', thumbnail: 'https://evil.example/tracker.png', url: null, site: null }],
    });
    localStorage.setItem(
      `${SEASON_CACHE_PREFIX}7`,
      JSON.stringify({ '2026-11-30': { at: t0, truncated: false, items: [poisonedThumb] } }),
    );
    expect(readSeasonCache(7, '2026-11-30', t0)).toBeNull();
  });

  it('compacta 250 episodios por semana manteniéndolos muy por debajo de la cuota de localStorage', () => {
    const t0 = Date.parse('2026-12-03T15:00:00Z');
    const longSynopsis = '<b>Historia extensa</b> ' + 'Aventura en el palacio imperial. '.repeat(40);
    const items: core.AiringItem[] = Array.from({ length: 250 }, (_, i) =>
      makeAiring(i + 1, 1000 + i, (i % 12) + 1, '2026-12-03T16:30:00Z', {
        synopsis: longSynopsis,
        genres: ['Action', 'Adventure', 'Fantasy', 'Drama', 'Comedy', 'Sci-Fi'],
        studios: ['Studio A', 'Studio B'],
        streamingEpisodes: Array.from({ length: 12 }, (_, ep) => ({
          title: `Episode ${ep + 1} - Title ${ep + 1}`,
          thumbnail: `https://img1.ak.crunchyroll.com/series-${i}/ep-${ep + 1}.jpg`,
          url: `https://www.crunchyroll.com/watch/${i}-${ep + 1}`,
          site: 'Crunchyroll',
        })),
        externalLinks: Array.from({ length: 5 }, (_, k) => ({
          site: 'Crunchyroll',
          url: `https://www.crunchyroll.com/series/${i}-${k}`,
          type: 'STREAMING' as const,
          language: 'Japanese',
          notes: null,
          isDisabled: false,
          color: null,
          icon: null,
        })),
      }),
    );

    const compacted = compactAiringItem(items[0]!);
    expect(compacted.media.streamingEpisodes).toHaveLength(1);
    expect(compacted.media.externalLinks).toEqual([]);
    expect(compacted.media.genres).toHaveLength(4);
    expect(compacted.media.studios).toHaveLength(1);
    expect(compacted.media.synopsis!.length).toBeLessThanOrEqual(320);

    writeSeasonCache(7, '2026-11-30', { items, truncated: false }, t0);
    const stored = localStorage.getItem(`${SEASON_CACHE_PREFIX}7`) ?? '';
    // Con 250 episodios compactados debe pesar < 250 KB (antes > 1 200 KB)
    expect(stored.length).toBeLessThan(250_000);
    expect(readSeasonCache(7, '2026-11-30', t0)?.items).toHaveLength(250);

    // Respeta MAX_CACHED_WEEKS (desaloja la más vieja)
    writeSeasonCache(7, '2026-12-07', { items: [items[0]!], truncated: false }, t0 + 1000);
    writeSeasonCache(7, '2026-12-14', { items: [items[1]!], truncated: false }, t0 + 2000);
    expect(MAX_CACHED_WEEKS).toBe(2);
    expect(readSeasonCache(7, '2026-11-30', t0 + 3000)).toBeNull();
    expect(readSeasonCache(7, '2026-12-07', t0 + 3000)?.items).toHaveLength(1);
    expect(readSeasonCache(7, '2026-12-14', t0 + 3000)?.items).toHaveLength(1);
  });

  it('ante QuotaExceededError desaloja semanas antiguas, reintenta y nunca rompe si sigue sin entrar', () => {
    const t0 = Date.parse('2026-12-03T15:00:00Z');
    const itemA = makeAiring(1, 50, 4, '2026-12-03T16:30:00Z');
    const itemB = makeAiring(2, 51, 5, '2026-12-10T16:30:00Z');
    writeSeasonCache(7, '2026-11-30', { items: [itemA], truncated: false }, t0);

    const origSetItem = localStorage.setItem.bind(localStorage);
    let attempts = 0;
    const setSpy = vi.spyOn(localStorage, 'setItem').mockImplementation((k: string, v: string) => {
      attempts += 1;
      if (attempts === 1) throw new DOMException('Quota exceeded', 'QuotaExceededError');
      return origSetItem(k, v);
    });

    try {
      // Falla con 2 semanas, desaloja la más vieja y guarda la nueva
      writeSeasonCache(7, '2026-12-07', { items: [itemB], truncated: false }, t0 + 1000);
      expect(attempts).toBe(2);
      expect(readSeasonCache(7, '2026-11-30', t0 + 2000)).toBeNull();
      expect(readSeasonCache(7, '2026-12-07', t0 + 2000)?.items).toHaveLength(1);

      // Si siempre lanza QuotaExceededError, sigue sin caché sin arrojar error
      setSpy.mockImplementation(() => {
        throw new DOMException('Quota exceeded', 'QuotaExceededError');
      });
      expect(() => writeSeasonCache(7, '2026-12-14', { items: [itemA], truncated: false }, t0 + 3000)).not.toThrow();
      expect(readSeasonCache(7, '2026-12-14', t0 + 4000)).toBeNull();
    } finally {
      setSpy.mockRestore();
    }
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

  it('decodifica entidades HTML nombradas y numéricas (&#039;, &#8217;, &#x27;) sin inyectar HTML', () => {
    expect(
      synopsisPlainText('<b>Maomao&#039;s</b> case &#8217;secret&#x27;<br>Mundo &amp; amigos &mdash; fin'),
    ).toBe("Maomao's case ’secret' Mundo & amigos — fin");
  });

  it('limpia caché al vencer TTL y al cerrar sesión, manteniendo helpers compatibles', () => {
    const t0 = Date.parse('2026-12-03T15:00:00Z');
    const item = makeAiring(1, 50, 4, '2026-12-03T16:30:00Z');
    writeSeasonCache(7, '2026-11-30', { items: [item], truncated: false }, t0);
    expect(readSeasonCache(7, '2026-11-30', t0 + SEASON_CACHE_TTL_MS - 1000)?.items).toHaveLength(1);
    expect(readSeasonCache(7, '2026-11-30', t0 + SEASON_CACHE_TTL_MS)).toBeNull();
    clearSeasonCache();
    expect(readSeasonCache(7, '2026-11-30', t0)).toBeNull();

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
        streamingEpisodes: [{ title: 'Episode 1', thumbnail: 'https://img1.ak.crunchyroll.com/early-ep1.jpg', url: null, site: 'Crunchyroll' }],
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

    const thuLinks = [...dayCols[3]!.querySelectorAll('a')];
    expect(thuLinks).toHaveLength(2);
    expect(thuLinks[0]!.textContent).toContain('10:30');
    expect(thuLinks[0]!.textContent).toContain('Early Show Season 2');
    expect(thuLinks[0]!.textContent).toContain('T2 · Ep 1');
    expect(thuLinks[0]!.textContent).toContain('Estreno');
    expect(thuLinks[0]!.getAttribute('href')).toBe('#/anime/101');
    const bookmark = thuLinks[0]!.querySelector('[data-bookmarked="true"]');
    expect(bookmark?.getAttribute('role')).toBe('img');

    expect(thuLinks[1]!.textContent).toContain('15:00');
    expect(thuLinks[1]!.textContent).toContain('Final');
    expect(thuLinks[1]!.textContent).toContain('Ep 12');

    const nextBtn = host.querySelector<HTMLButtonElement>('button[aria-label="Semana siguiente"]')!;
    await act(async () => nextBtn.click());
    await flush();
    expect(host.querySelector('[data-testid="week-range"]')?.textContent).toBe('7 – 13 dic');

    const todayBtn = [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Hoy')!;
    await act(async () => todayBtn.click());
    await flush();
    expect(host.querySelector('[data-testid="week-range"]')?.textContent).toBe('30 nov – 6 dic');
  });

  it('abre hover card con 300 ms o con foco, ignora scroll del foco, y no usa evil.example en su portada', async () => {
    vi.useFakeTimers();
    try {
      const item = makeAiring(10, 101, 9, '2026-12-03T16:00:00Z', {
        title: { english: 'Apothecary Diaries Season 2', romaji: 'Kusuriya no Hitorigoto 2', native: '薬屋のひとりごと', userPreferred: 'Apothecary Diaries Season 2' },
        episodes: 24,
        averageScore: 89,
        genres: ['Drama', 'Mystery'],
        studios: ['OLM'],
        coverImage: { large: 'https://evil.example/tracker-cover.png', color: null },
        synopsis: '<i>Maomao&#039;s</i> mystery in palace.<br>Part 2.',
      });
      vi.mocked(core.fetchAiringSchedules).mockResolvedValueOnce({ items: [item], truncated: false });

      await renderCalendar();

      const desktopCard = host.querySelector<HTMLAnchorElement>('[data-testid="calendar-desktop-grid"] a[href="#/anime/101"]')!;
      expect(document.querySelector('[data-testid="calendar-hover-card"]')).toBeNull();

      await act(async () => {
        desktopCard.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
        await vi.advanceTimersByTimeAsync(HOVER_OPEN_DELAY_MS - 50);
      });
      expect(document.querySelector('[data-testid="calendar-hover-card"]')).toBeNull();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(60);
      });
      const hoverCard = document.querySelector('[data-testid="calendar-hover-card"]')!;
      expect(hoverCard).not.toBeNull();
      expect(hoverCard.textContent).toContain("Maomao's mystery in palace.");
      expect(hoverCard.textContent).toContain('Vas por el ep 8');
      // Portada de evil.example nunca se renderiza en <img>
      expect(hoverCard.querySelector('img[src*="evil.example"]')).toBeNull();

      await act(async () => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      });
      expect(document.querySelector('[data-testid="calendar-hover-card"]')).toBeNull();

      // CAL2-3: foco con teclado + scroll inmediato provocado por el propio foco no cierra el hover card
      await act(async () => {
        desktopCard.focus();
      });
      expect(document.querySelector('[data-testid="calendar-hover-card"]')).not.toBeNull();
      await act(async () => {
        window.dispatchEvent(new Event('scroll'));
      });
      expect(document.querySelector('[data-testid="calendar-hover-card"]')).not.toBeNull();

      await act(async () => {
        desktopCard.blur();
      });
      expect(document.querySelector('[data-testid="calendar-hover-card"]')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('CAL2-1: en dispositivos táctiles sin hover (hover: none) el hover card nunca se abre por foco ni por toque', async () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockImplementation((query: string) => ({
        matches: query.includes('hover: none') || query.includes('pointer: coarse'),
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    );
    const item = makeAiring(10, 101, 9, '2026-12-03T16:00:00Z');
    vi.mocked(core.fetchAiringSchedules).mockResolvedValueOnce({ items: [item], truncated: false });

    await renderCalendar();

    const desktopCard = host.querySelector<HTMLAnchorElement>('[data-testid="calendar-desktop-grid"] a[href="#/anime/101"]')!;
    await act(async () => {
      desktopCard.focus();
      desktopCard.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    });
    expect(document.querySelector('[data-testid="calendar-hover-card"]')).toBeNull();
  });

  it('CAL2-2 y ARIA: móvil hace scrollIntoView al día activo (domingo), vincula tabs/panel y navega con flechas', async () => {
    const scrollSpy = vi.fn();
    Element.prototype.scrollIntoView = scrollSpy;
    // Domingo 6 dic 2026 15:00 UTC = 12:00 en Argentina
    const sundayNow = new Date('2026-12-06T15:00:00Z');
    const items = [
      makeAiring(1, 101, 7, '2026-12-06T16:30:00Z', {
        title: { english: 'Sunday Anime', romaji: 'Sunday Anime', native: null, userPreferred: 'Sunday Anime' },
      }),
      makeAiring(2, 102, 4, '2026-12-05T18:00:00Z', {
        title: { english: 'Saturday Anime', romaji: 'Saturday Anime', native: null, userPreferred: 'Saturday Anime' },
      }),
    ];
    vi.mocked(core.fetchAiringSchedules).mockResolvedValueOnce({ items, truncated: false });

    await renderCalendar(sundayNow);

    const mobile = host.querySelector('[data-testid="calendar-mobile-view"]')!;
    const tabs = [...mobile.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
    expect(tabs).toHaveLength(7);
    expect(tabs[6]!.getAttribute('aria-selected')).toBe('true');
    expect(tabs[6]!.getAttribute('aria-controls')).toBe('cal-panel-2026-12-06');
    expect(mobile.querySelector('[role="tabpanel"]')?.getAttribute('aria-labelledby')).toBe('cal-tab-2026-12-06');
    expect(scrollSpy).toHaveBeenCalledWith({ inline: 'center', block: 'nearest' });

    // Navegación por teclado en tablist: ArrowLeft pasa de domingo (6) a sábado (5)
    await act(async () => {
      tabs[6]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    });
    expect(tabs[5]!.getAttribute('aria-selected')).toBe('true');
    expect(mobile.querySelector('[role="tabpanel"]')?.textContent).toContain('Saturday Anime');
  });

  it('onError en <img> pasa automáticamente al siguiente respaldo (episodio → banner → portada → ícono)', async () => {
    const item = makeAiring(30, 101, 2, '2026-12-03T16:30:00Z', {
      streamingEpisodes: [{ title: 'Episode 2', thumbnail: 'https://img1.ak.crunchyroll.com/broken.jpg', url: null, site: 'Crunchyroll' }],
      bannerImage: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/broken.jpg',
      coverImage: { large: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/ok.jpg', color: null },
    });
    vi.mocked(core.fetchAiringSchedules).mockResolvedValueOnce({ items: [item], truncated: false });

    await renderCalendar();

    const card = host.querySelector('[data-testid="calendar-desktop-grid"] a[href="#/anime/101"]')!;
    const img1 = card.querySelector('img')!;
    expect(img1.getAttribute('src')).toBe('https://img1.ak.crunchyroll.com/broken.jpg');
    expect(img1.getAttribute('decoding')).toBe('async');
    expect(img1.getAttribute('referrerpolicy')).toBe('no-referrer');

    await act(async () => {
      img1.dispatchEvent(new Event('error'));
    });
    const img2 = card.querySelector('img')!;
    expect(img2.getAttribute('src')).toBe('https://s4.anilist.co/file/anilistcdn/media/anime/banner/broken.jpg');

    await act(async () => {
      img2.dispatchEvent(new Event('error'));
    });
    const imgsCover = card.querySelectorAll('img');
    expect(imgsCover).toHaveLength(2);
    expect(imgsCover[1]!.getAttribute('src')).toBe('https://s4.anilist.co/file/anilistcdn/media/anime/cover/ok.jpg');

    await act(async () => {
      imgsCover[1]!.dispatchEvent(new Event('error'));
    });
    expect(card.querySelectorAll('img')).toHaveLength(0);
  });

  it('Filtro devuelve foco al botón al cerrar con Escape y muestra marcador vacío fuera de lista', async () => {
    const seasonalItem = makeAiring(99, 555, 3, '2026-12-03T16:00:00Z', {
      title: { english: 'New Seasonal Show', romaji: 'New Seasonal Show', native: null, userPreferred: 'New Seasonal Show' },
      mediaListEntry: null,
    });
    vi.mocked(core.fetchAiringSchedules)
      .mockResolvedValueOnce({ items: [], truncated: false })
      .mockResolvedValueOnce({ items: [seasonalItem], truncated: false });

    await renderCalendar();
    const filterBtn = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('Filtro'))!;
    await act(async () => filterBtn.click());
    expect(host.querySelector('[role="menu"]')).not.toBeNull();
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(host.querySelector('[role="menu"]')).toBeNull();
    expect(document.activeElement).toBe(filterBtn);

    await openFilterAndPick('Toda la temporada');
    const desktopCard = host.querySelector('[data-testid="calendar-desktop-grid"] a[href="#/anime/555"]')!;
    expect(desktopCard.querySelector('[data-bookmarked="false"]')?.getAttribute('role')).toBe('img');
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
