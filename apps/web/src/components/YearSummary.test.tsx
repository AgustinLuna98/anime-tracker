import * as core from '@anime-tracker/core';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { logout, REMEMBERED_KEY, SESSION_ID_KEY } from '../auth.ts';
import { closeAnime, openAnime, openSummary, parseSummaryHash, replaceSummaryYear } from '../hashRoute.ts';
import { SessionContext } from '../session.tsx';
import {
  clearSummaryStorage,
  readMediaCache,
  readYearCache,
  seasonalSummaryYear,
  writeMediaCache,
  writeYearCache,
} from '../summary.ts';
import Completed from './Completed.tsx';
import Header from './Header.tsx';
import YearSummary from './YearSummary.tsx';

vi.mock('@anime-tracker/core', async (original) => ({
  ...(await original<typeof core>()),
  fetchFirstActivityAt: vi.fn(),
  fetchYearEntries: vi.fn(),
  fetchSummaryMedia: vi.fn(),
  fetchLifetimeStats: vi.fn(),
  readYearActivities: vi.fn(),
  fetchCompleted: vi.fn(),
  fetchCurrentMediaIds: vi.fn(),
  checkAiredEpisodes: vi.fn(),
}));

const NOW_DEC = Date.UTC(2026, 11, 10, 15, 0, 0); // 10 dic 2026 12:00 ART
const JAN_10_2027 = Date.UTC(2027, 0, 10, 15, 0, 0); // 10 ene 2027 12:00 ART
const JUN_15_2026 = Date.UTC(2026, 5, 15, 15, 0, 0); // 15 jun 2026 12:00 ART

const MAR_2026_S = Math.floor(Date.UTC(2026, 2, 14, 20, 0, 0) / 1000);
const APR_2026_S = Math.floor(Date.UTC(2026, 3, 2, 20, 0, 0) / 1000);
const FIRST_2023_S = Math.floor(Date.UTC(2023, 4, 1, 15, 0, 0) / 1000);

function sampleActivities(): core.YearActivity[] {
  return [
    {
      id: 1,
      mediaId: 101,
      status: 'watched episode',
      progress: '1 - 5',
      createdAt: MAR_2026_S,
      episodes: 12,
      duration: 24,
      format: 'TV',
    },
    {
      id: 2,
      mediaId: 102,
      status: 'watched episode',
      progress: '1',
      createdAt: APR_2026_S,
      episodes: 12,
      duration: null, // fuerza duration aproximada (24 min)
      format: 'TV',
    },
    {
      id: 3,
      mediaId: 103,
      status: 'watched episode',
      progress: '1 - 24', // ráfaga (>= 13 eps)
      createdAt: APR_2026_S + 120,
      episodes: 24,
      duration: 24,
      format: 'TV',
    },
  ];
}

function sampleMedias(): core.SummaryMedia[] {
  return [
    {
      id: 101,
      title: { english: 'Frieren: Beyond Journey’s End', romaji: 'Sousou no Frieren' },
      cover: 'https://s4.anilist.co/frieren.jpg',
      color: '#60a5fa',
      genres: ['Adventure', 'Fantasy'],
      studios: ['MADHOUSE'],
      duration: 24,
    },
    {
      id: 102,
      title: { english: 'Bocchi the Rock!', romaji: 'Bocchi the Rock!' },
      cover: 'https://s4.anilist.co/bocchi.jpg',
      color: '#ff5c8a',
      genres: ['Comedy', 'Music'],
      studios: ['CloverWorks'],
      duration: null,
    },
    {
      id: 103,
      title: { english: 'Fullmetal Alchemist: Brotherhood', romaji: 'Hagane no Renkinjutsushi' },
      cover: 'https://s4.anilist.co/fma.jpg',
      color: '#fbbf24',
      genres: ['Action', 'Adventure'],
      studios: ['bones'],
      duration: 24,
    },
  ];
}

let host: HTMLDivElement;
let root: Root;

async function flush(turns = 6) {
  for (let i = 0; i < turns; i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
  }
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  window.history.replaceState(null, '', '/');
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);

  vi.mocked(core.fetchCurrentMediaIds).mockResolvedValue([]);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('caché del resumen, QuotaExceededError, fechas y limpieza de sesión', () => {
  it('maneja QuotaExceededError al guardar caché de año y medias sin lanzar excepciones', () => {
    const oldCache: core.YearCache = {
      kind: 'totals',
      year: 2022,
      savedAt: NOW_DEC,
      totals: { year: 2022, rows: [], completedAt: {}, activities: 0 },
    };
    writeYearCache(7, 2022, oldCache);
    expect(readYearCache(7, 2022)?.kind).toBe('totals');

    const newCache: core.YearCache = {
      kind: 'totals',
      year: 2025,
      savedAt: NOW_DEC,
      totals: { year: 2025, rows: [], completedAt: {}, activities: 2 },
    };

    const originalSetItem = localStorage.setItem.bind(localStorage);
    let calls = 0;
    const setItemSpy = vi.spyOn(localStorage, 'setItem').mockImplementation((k: string, v: string) => {
      calls++;
      if (calls === 1) throw new DOMException('Quota exceeded', 'QuotaExceededError');
      return originalSetItem(k, v);
    });

    try {
      // Desaloja el año viejo (2022) y logra guardar 2025
      expect(writeYearCache(7, 2025, newCache)).toBe(true);
      expect(readYearCache(7, 2022)).toBeNull();
      expect(readYearCache(7, 2025)?.kind).toBe('totals');

      // Si el navegador rechaza todo (cuota totalmente llena), degrada sin romper
      setItemSpy.mockImplementation(() => {
        throw new DOMException('Quota exceeded', 'QuotaExceededError');
      });
      expect(writeYearCache(7, 2026, newCache)).toBe(false);
      expect(writeMediaCache(7, { items: {} })).toBe(false);
    } finally {
      setItemSpy.mockRestore();
    }
  });

  it('limpia todas las claves anime-tracker.resumen.* al cerrar sesión sin tocar otras claves', () => {
    localStorage.setItem('anime-tracker.client-id', '9999');
    localStorage.setItem(SESSION_ID_KEY, 's-1');
    localStorage.setItem(REMEMBERED_KEY, JSON.stringify({ token: 'tok', expiresAt: Date.now() + 60_000, sessionId: 's-1' }));
    writeYearCache(7, 2026, {
      kind: 'totals',
      year: 2026,
      savedAt: NOW_DEC,
      totals: { year: 2026, rows: [], completedAt: {}, activities: 1 },
    });
    writeMediaCache(7, {
      items: { 101: { media: sampleMedias()[0]!, at: NOW_DEC } },
    });
    localStorage.setItem('anime-tracker.resumen.v1.99.2025', '{"v":1}');

    logout('s-1');

    expect(readYearCache(7, 2026)).toBeNull();
    expect(readMediaCache(7, NOW_DEC).items).toEqual({});
    expect(localStorage.getItem('anime-tracker.resumen.v1.99.2025')).toBeNull();
    expect(localStorage.getItem('anime-tracker.client-id')).toBe('9999');
    expect(clearSummaryStorage()).toBe(0);
  });

  it('resuelve tarjeta estacional solo en diciembre/enero y hash #/resumen/{año} con vuelta desde ficha', () => {
    expect(seasonalSummaryYear(NOW_DEC)).toBe(2026);
    expect(seasonalSummaryYear(JAN_10_2027)).toBe(2026);
    expect(seasonalSummaryYear(JUN_15_2026)).toBeNull();

    // Del 1 al 15 de enero, #/resumen sin año abre el año anterior
    expect(parseSummaryHash('#/resumen', JAN_10_2027)).toBe(2026);
    expect(parseSummaryHash('#/resumen/2025', NOW_DEC)).toBe(2025);
    expect(parseSummaryHash('#/resumen/2026', NOW_DEC)).toBe(2026);
    expect(parseSummaryHash('#/resumen/1999', NOW_DEC)).toBeNull();
    // Acota años futuros al año actual en Argentina
    expect(parseSummaryHash('#/resumen/2027', NOW_DEC)).toBeNull();
    expect(parseSummaryHash('#/resumen/9999', NOW_DEC)).toBeNull();

    openSummary(2027, NOW_DEC);
    expect(window.location.hash).toBe('');
    openSummary(9999, NOW_DEC);
    expect(window.location.hash).toBe('');

    openSummary(2026, NOW_DEC);
    expect(window.location.hash).toBe('#/resumen/2026');
    replaceSummaryYear(2027, NOW_DEC);
    expect(window.location.hash).toBe('#/resumen/2026');
    replaceSummaryYear(9999, NOW_DEC);
    expect(window.location.hash).toBe('#/resumen/2026');
    replaceSummaryYear(2025, NOW_DEC);
    expect(window.location.hash).toBe('#/resumen/2025');
    openSummary(2026, NOW_DEC);
    expect(window.location.hash).toBe('#/resumen/2026');
    openAnime(101);
    expect(window.location.hash).toBe('#/anime/101');
    closeAnime();
    expect(window.location.hash).toBe('#/resumen/2026');
  });

  it('desaloja más de 4 años viejos y luego medias del mismo usuario ante QuotaExceededError', () => {
    for (const oldYear of [2019, 2020, 2021, 2022, 2023, 2024]) {
      writeYearCache(7, oldYear, {
        kind: 'totals',
        year: oldYear,
        savedAt: NOW_DEC,
        totals: { year: oldYear, rows: [], completedAt: {}, activities: 1 },
      });
    }
    writeMediaCache(7, {
      items: { 101: { media: sampleMedias()[0]!, at: NOW_DEC } },
    });
    localStorage.setItem('anime-tracker.resumen.v1.99.2020', '{"v":1}');

    const originalSetItem = localStorage.setItem.bind(localStorage);
    let calls = 0;
    const setItemSpy = vi.spyOn(localStorage, 'setItem').mockImplementation((k: string, v: string) => {
      calls++;
      // Falla los primeros 7 intentos (requiere desalojar 6 años viejos + medias) y entra en el 8.º
      if (calls <= 7) throw new DOMException('Quota exceeded', 'QuotaExceededError');
      return originalSetItem(k, v);
    });

    try {
      const target: core.YearCache = {
        kind: 'totals',
        year: 2026,
        savedAt: NOW_DEC,
        totals: { year: 2026, rows: [], completedAt: {}, activities: 3 },
      };
      expect(writeYearCache(7, 2026, target)).toBe(true);
      for (const oldYear of [2019, 2020, 2021, 2022, 2023, 2024]) {
        expect(readYearCache(7, oldYear)).toBeNull();
      }
      expect(readMediaCache(7, NOW_DEC).items).toEqual({});
      expect(readYearCache(7, 2026)?.kind).toBe('totals');
      // No toca claves de otras cuentas
      expect(localStorage.getItem('anime-tracker.resumen.v1.99.2020')).toBe('{"v":1}');
    } finally {
      setItemSpy.mockRestore();
    }
  });
});

describe('pantalla YearSummary', () => {
  it('muestra barra de progreso, gráficos SVG, horas aprox., notas propias, Desde siempre e interruptor de ráfagas', async () => {
    let finishRead!: (res: core.YearReadResult) => void;
    vi.mocked(core.fetchFirstActivityAt).mockResolvedValue(FIRST_2023_S);
    vi.mocked(core.fetchYearEntries).mockResolvedValue([
      { mediaId: 101, status: 'COMPLETED', score: 95, completedAt: { year: 2026, month: 3, day: 20 } },
      { mediaId: 102, status: 'COMPLETED', score: 85, completedAt: { year: 2026, month: 4, day: 10 } },
    ]);
    vi.mocked(core.fetchSummaryMedia).mockResolvedValue(sampleMedias());
    vi.mocked(core.fetchLifetimeStats).mockResolvedValue({
      count: 140,
      minutesWatched: 60_000,
      episodesWatched: 2_500,
    });
    vi.mocked(core.readYearActivities).mockImplementationOnce(async (_tok, _uid, _year, opts) => {
      opts?.onPage?.({ activities: sampleActivities().slice(0, 1), progress: 0.45, requests: 18 });
      return new Promise<core.YearReadResult>((resolve) => {
        finishRead = resolve;
      });
    });

    const onSelectYear = vi.fn();
    const onBack = vi.fn();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <SessionContext.Provider value={{ token: 'tok', viewer: { id: 7, name: 'Agustín', avatar: null } }}>
            <YearSummary year={2026} onSelectYear={onSelectYear} onBack={onBack} />
          </SessionContext.Provider>
        </QueryClientProvider>,
      );
    });
    await flush(2);

    // Barra de progreso visible en la primera carga
    expect(host.querySelector('[role="progressbar"]')).not.toBeNull();
    expect(host.textContent).toContain('Leyendo tu año… 18/40');

    // Resolver lectura
    await act(async () => {
      finishRead({ activities: sampleActivities(), cursor: { at: APR_2026_S + 120, ids: [3] }, done: true, requests: 18 });
    });
    await flush();

    expect(host.textContent).toContain('Tu 2026 en anime');
    expect(host.textContent).toContain('hasta hoy');
    expect(host.textContent).toContain('aprox.');

    // Selector de años desde 2023 hasta 2026
    const yearButtons = [...host.querySelectorAll('nav[aria-label="Elegir año"] button')].map((b) => b.textContent);
    expect(yearButtons).toEqual(['2026', '2025', '2024', '2023']);

    // Gráficos SVG propios con tablas envueltas en div.sr-only (nunca table.sr-only, que desborda en móvil)
    const charts = host.querySelectorAll('svg[role="img"]');
    expect(charts.length).toBe(3); // BarChart + Géneros HBarChart + Estudios HBarChart
    expect(host.querySelectorAll('table.sr-only').length).toBe(0);
    expect(host.querySelectorAll('div.sr-only > table').length).toBe(3);
    expect(host.textContent).toContain('Mes más activo: Marzo');
    expect(host.textContent).toContain('MADHOUSE');
    expect(host.textContent).toContain('Adventure');

    // Notas propias (95/100 y 85/100)
    expect(host.textContent).toContain('95/100');
    expect(host.textContent).toContain('85/100');

    // Desde siempre
    expect(host.textContent).toContain('Desde siempre');
    expect(host.textContent).toContain('1.000 h');
    expect(host.textContent).toContain('2.500');

    // Interruptor de ráfagas apagado por defecto: muestra 6 eps (5 + 1) y 24 excluidos aparte
    const burstSwitch = host.querySelector<HTMLButtonElement>('#summary-include-bursts')!;
    expect(burstSwitch.getAttribute('aria-checked')).toBe('false');
    expect(host.textContent).toContain('Además marcaste 24 episodios de golpe');

    // Al encender el interruptor, suma los 24 episodios sin hacer pedidos extra
    const readCallsBefore = vi.mocked(core.readYearActivities).mock.calls.length;
    await act(async () => burstSwitch.click());
    expect(burstSwitch.getAttribute('aria-checked')).toBe('true');
    expect(host.textContent).toContain('Incluyendo 24 episodios marcados de golpe');
    expect(host.textContent).toContain('30'); // 5 + 1 + 24
    expect(vi.mocked(core.readYearActivities).mock.calls.length).toBe(readCallsBefore);

    // Clic en chip de otro año y en Atrás
    const btn2024 = [...host.querySelectorAll<HTMLButtonElement>('nav[aria-label="Elegir año"] button')].find(
      (b) => b.textContent === '2024',
    )!;
    await act(async () => btn2024.click());
    expect(onSelectYear).toHaveBeenCalledWith(2024);

    const backBtn = [...host.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
      b.textContent?.includes('Atrás'),
    )!;
    await act(async () => backBtn.click());
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('muestra aviso cuando no hay notas propias y mensaje claro cuando un año no tiene actividad', async () => {
    vi.mocked(core.fetchFirstActivityAt).mockResolvedValue(FIRST_2023_S);
    vi.mocked(core.fetchYearEntries).mockResolvedValue([
      { mediaId: 101, status: 'COMPLETED', score: 0, completedAt: { year: 2024, month: 5, day: 1 } },
    ]);
    vi.mocked(core.fetchSummaryMedia).mockResolvedValue(sampleMedias().slice(0, 1));
    vi.mocked(core.fetchLifetimeStats).mockResolvedValue(null);
    vi.mocked(core.readYearActivities).mockResolvedValueOnce({
      activities: [],
      cursor: null,
      done: true,
      requests: 1,
    });

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <SessionContext.Provider value={{ token: 'tok', viewer: { id: 7, name: 'Agustín', avatar: null } }}>
            <YearSummary year={2024} onSelectYear={vi.fn()} onBack={vi.fn()} />
          </SessionContext.Provider>
        </QueryClientProvider>,
      );
    });
    await flush();

    expect(host.textContent).toContain('AniList no tiene actividad de este año');
    expect(host.textContent).toContain('Ponele nota en Mi lista para ver tus favoritos');
    expect(host.textContent).not.toContain('hasta hoy');
  });

  it('muestra resultado parcial y permite Seguir leyendo si se llega al tope de pedidos', async () => {
    vi.mocked(core.fetchFirstActivityAt).mockResolvedValue(FIRST_2023_S);
    vi.mocked(core.fetchYearEntries).mockResolvedValue([]);
    vi.mocked(core.fetchSummaryMedia).mockResolvedValue(sampleMedias());
    vi.mocked(core.fetchLifetimeStats).mockResolvedValue(null);
    vi.mocked(core.readYearActivities)
      .mockResolvedValueOnce({
        activities: sampleActivities().slice(0, 1),
        cursor: { at: MAR_2026_S, ids: [1] },
        done: false,
        requests: 40,
      })
      .mockResolvedValueOnce({
        activities: sampleActivities().slice(1, 2),
        cursor: { at: APR_2026_S, ids: [2] },
        done: true,
        requests: 2,
      });

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <SessionContext.Provider value={{ token: 'tok', viewer: { id: 7, name: 'Agustín', avatar: null } }}>
            <YearSummary year={2026} onSelectYear={vi.fn()} onBack={vi.fn()} />
          </SessionContext.Provider>
        </QueryClientProvider>,
      );
    });
    await flush();

    const continueBtn = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('Seguir leyendo'))!;
    expect(continueBtn).toBeDefined();

    await act(async () => continueBtn.click());
    await flush();

    expect(core.readYearActivities).toHaveBeenCalledTimes(2);
    expect(vi.mocked(core.readYearActivities).mock.calls[1]?.[3]?.cursor).toEqual({ at: MAR_2026_S, ids: [1] });
    expect([...host.querySelectorAll('button')].find((b) => b.textContent?.includes('Seguir leyendo'))).toBeUndefined();
  });

  it('reanuda desde el ref en memoria al pulsar Seguir leyendo si localStorage lanza QuotaExceededError', async () => {
    vi.mocked(core.fetchFirstActivityAt).mockResolvedValue(FIRST_2023_S);
    vi.mocked(core.fetchYearEntries).mockResolvedValue([]);
    vi.mocked(core.fetchSummaryMedia).mockResolvedValue(sampleMedias());
    vi.mocked(core.fetchLifetimeStats).mockResolvedValue(null);
    vi.mocked(core.readYearActivities)
      .mockResolvedValueOnce({
        activities: sampleActivities().slice(0, 1), // 5 episodios
        cursor: { at: MAR_2026_S, ids: [1] },
        done: false,
        requests: 40,
      })
      .mockResolvedValueOnce({
        activities: sampleActivities().slice(1, 2), // +1 episodio = 6
        cursor: { at: APR_2026_S, ids: [2] },
        done: true,
        requests: 2,
      });

    const setItemSpy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    });

    try {
      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      await act(async () => {
        root.render(
          <QueryClientProvider client={client}>
            <SessionContext.Provider value={{ token: 'tok', viewer: { id: 7, name: 'Agustín', avatar: null } }}>
              <YearSummary year={2026} onSelectYear={vi.fn()} onBack={vi.fn()} />
            </SessionContext.Provider>
          </QueryClientProvider>,
        );
      });
      await flush();

      // No se pudo persistir en localStorage, pero el estado parcial quedó en memoria
      expect(readYearCache(7, 2026)).toBeNull();
      const continueBtn = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('Seguir leyendo'))!;
      expect(continueBtn).toBeDefined();

      await act(async () => continueBtn.click());
      await flush();

      expect(core.readYearActivities).toHaveBeenCalledTimes(2);
      expect(vi.mocked(core.readYearActivities).mock.calls[1]?.[3]?.cursor).toEqual({ at: MAR_2026_S, ids: [1] });
      expect(host.textContent).toContain('6'); // 5 de la primera tanda + 1 de la segunda
      expect([...host.querySelectorAll('button')].find((b) => b.textContent?.includes('Seguir leyendo'))).toBeUndefined();
    } finally {
      setItemSpy.mockRestore();
    }
  });

  it('propaga y aborta signal en las 3 queries auxiliares al desmontar la pantalla', async () => {
    const signals: (AbortSignal | undefined)[] = [];
    const pending = <T,>() => new Promise<T>(() => {});

    vi.mocked(core.fetchFirstActivityAt).mockImplementation((_tok, _uid, opts) => {
      signals.push(opts?.signal);
      return pending();
    });
    vi.mocked(core.fetchYearEntries).mockImplementation((_tok, _uid, opts) => {
      signals.push(opts?.signal);
      return pending();
    });
    vi.mocked(core.fetchLifetimeStats).mockImplementation((_tok, _uid, opts) => {
      signals.push(opts?.signal);
      return pending();
    });
    vi.mocked(core.readYearActivities).mockImplementation(() => pending());

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <SessionContext.Provider value={{ token: 'tok', viewer: { id: 7, name: 'Agustín', avatar: null } }}>
            <YearSummary year={2026} onSelectYear={vi.fn()} onBack={vi.fn()} />
          </SessionContext.Provider>
        </QueryClientProvider>,
      );
    });
    await flush(2);

    expect(signals).toHaveLength(3);
    for (const signal of signals) {
      expect(signal).toBeInstanceOf(AbortSignal);
      expect(signal?.aborted).toBe(false);
    }

    await act(async () => root.unmount());
    await flush(2);

    for (const signal of signals) {
      expect(signal?.aborted).toBe(true);
    }
    // Re-crear root para el afterEach
    root = createRoot(host);
  });

  it('impide aplicar sr-only directamente sobre <table> en los componentes web (SUMW-1)', () => {
    const srcRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
    const collectTsx = (dir: string): string[] => {
      const files: string[] = [];
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) files.push(...collectTsx(full));
        else if (entry.name.endsWith('.tsx') && !entry.name.endsWith('.test.tsx')) files.push(full);
      }
      return files;
    };

    const offending: string[] = [];
    for (const file of collectTsx(srcRoot)) {
      const content = readFileSync(file, 'utf8');
      if (/<table\b[^>]*\bsr-only\b/i.test(content)) {
        offending.push(file);
      }
    }
    expect(offending).toEqual([]);
  });
});

describe('accesos: menú del avatar y tarjeta estacional en Mi lista', () => {
  it('incluye "Tu año en anime" en el menú del avatar', async () => {
    const onOpenSummary = vi.fn();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <SessionContext.Provider value={{ token: 'tok', viewer: { id: 7, name: 'Agustín', avatar: null } }}>
            <Header tab="watching" onTab={vi.fn()} onOpenSummary={onOpenSummary} onLogout={vi.fn()} />
          </SessionContext.Provider>
        </QueryClientProvider>,
      );
    });

    const avatarBtn = host.querySelector<HTMLButtonElement>('button[aria-label="Menú de Agustín"]')!;
    await act(async () => avatarBtn.click());

    const summaryBtn = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('Tu año en anime'))!;
    expect(summaryBtn).toBeDefined();

    await act(async () => summaryBtn.click());
    expect(onOpenSummary).toHaveBeenCalledTimes(1);
  });

  it('muestra la tarjeta de resumen en Mi lista solo en diciembre y enero', async () => {
    vi.mocked(core.fetchCompleted).mockResolvedValue([]);
    writeYearCache(7, 2026, {
      kind: 'totals',
      year: 2026,
      savedAt: NOW_DEC,
      totals: {
        year: 2026,
        rows: [{ mediaId: 101, month: 3, episodes: 420, minutes: 10_080, approximate: false, burst: false }],
        completedAt: {},
        activities: 100,
      },
    });

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    // Diciembre: muestra "Tu 2026: 420 episodios · Ver resumen"
    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <SessionContext.Provider value={{ token: 'tok', viewer: { id: 7, name: 'Agustín', avatar: null } }}>
            <Completed now={NOW_DEC} />
          </SessionContext.Provider>
        </QueryClientProvider>,
      );
    });
    await flush();
    const decLink = host.querySelector<HTMLAnchorElement>('a[href="#/resumen/2026"]');
    expect(decLink?.textContent).toContain('Tu 2026: 420 episodios · Ver resumen');

    // Enero: muestra el resumen del año anterior (2026)
    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <SessionContext.Provider value={{ token: 'tok', viewer: { id: 7, name: 'Agustín', avatar: null } }}>
            <Completed now={JAN_10_2027} />
          </SessionContext.Provider>
        </QueryClientProvider>,
      );
    });
    await flush();
    expect(host.querySelector<HTMLAnchorElement>('a[href="#/resumen/2026"]')).not.toBeNull();

    // Junio: oculta la tarjeta estacional
    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <SessionContext.Provider value={{ token: 'tok', viewer: { id: 7, name: 'Agustín', avatar: null } }}>
            <Completed now={JUN_15_2026} />
          </SessionContext.Provider>
        </QueryClientProvider>,
      );
    });
    await flush();
    expect(host.querySelector('a[href^="#/resumen/"]')).toBeNull();
  });
});
