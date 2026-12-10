import * as core from '@anime-tracker/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { logout, REMEMBERED_KEY, SESSION_ID_KEY } from '../auth.ts';
import { readNovedadesState } from '../novedades.ts';
import {
  RADAR_OWNED_TTL_MS,
  clearRadarCache,
  planFromRadar,
  radarNoticeToNovedad,
  radarQueryKey,
  readOwnedIdsForRadar,
  readRadarCache,
  runRadarScan,
  sanitizeRadarItem,
  saveOwnedIdsForRadar,
  writeRadarCache,
} from '../radar.ts';
import { SessionContext } from '../session.tsx';
import { recsCacheKey } from '../recsSync.ts';
import { useRecommendations } from '../recommendations.ts';
import { useRadarBackgroundScan } from '../useRadar.ts';
import NovedadesBell from './NovedadesBell.tsx';
import RadarSection from './RadarSection.tsx';

vi.mock('@anime-tracker/core', async (original) => ({
  ...(await original<typeof core>()),
  scanRadar: vi.fn(),
  addToPlanning: vi.fn(),
  fetchCurrentMediaIds: vi.fn(),
  checkAiredEpisodes: vi.fn(),
}));

const NOW = new Date('2026-12-09T15:00:00Z');
const NOW_MS = NOW.getTime();
const DAY_MS = 24 * 60 * 60 * 1000;

function makeRadarItem(overrides: Partial<core.RadarItem> & { id: number; title: string }): core.RadarItem {
  return {
    format: 'TV',
    status: 'anunciada',
    relation: 'SEQUEL',
    source: { id: 100, title: 'Frieren' },
    startDate: { year: 2027, month: 1, day: 16 },
    nextAiringEpisode: null,
    cover: `https://s4.anilist.co/cover-${overrides.id}.jpg`,
    color: '#60a5fa',
    ...overrides,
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

async function renderRadar(opts: { client?: QueryClient; now?: Date; withBell?: boolean } = {}) {
  const client = opts.client ?? new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <SessionContext.Provider value={{ token: 'tok', viewer: { id: 7, name: 'Agustín', avatar: null } }}>
          {opts.withBell && <NovedadesBell onOpenCalendar={vi.fn()} now={opts.now ?? NOW} />}
          <RadarSection now={opts.now ?? NOW} />
        </SessionContext.Provider>
      </QueryClientProvider>,
    );
  });
  await flush();
  return { client };
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.clearAllMocks();
  localStorage.clear();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  vi.mocked(core.addToPlanning).mockResolvedValue({ mediaId: 401, status: 'PLANNING', progress: 0 });
  vi.mocked(core.fetchCurrentMediaIds).mockResolvedValue([]);
  vi.mocked(core.checkAiredEpisodes).mockResolvedValue({
    notification: null,
    state: { lastCheckedAt: NOW_MS, notified: [] },
    queried: false,
  });
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('capa de caché y sincronización del radar', () => {
  it('valida portadas con allowlist, descarta IDs inválidos, tolera QuotaExceededError y limpia al cerrar sesión', () => {
    localStorage.setItem(
      core.radarCacheKey(7),
      JSON.stringify({
        escaneadoEn: NOW_MS,
        items: [
          makeRadarItem({ id: 301, title: 'Frieren S3', cover: 'https://evil.example/x.png', color: 'javascript:alert(1)' }),
          makeRadarItem({ id: -5, title: 'ID negativo' }),
          makeRadarItem({ id: 0, title: 'ID cero' }),
        ],
        vistos: { 301: { etapa: 'anunciada', avisadoEn: NOW_MS } },
        ocultos: [301, -2, 0],
      }),
    );

    const parsed = readRadarCache(7);
    expect(parsed.items).toHaveLength(1);
    expect(parsed.items[0]!.id).toBe(301);
    expect(parsed.items[0]!.cover).toBeNull();
    expect(parsed.items[0]!.color).toBeNull();
    expect(parsed.ocultos).toEqual([301]);

    // QuotaExceededError al escribir no rompe
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    });
    try {
      expect(() => writeRadarCache(7, parsed)).not.toThrow();
    } finally {
      spy.mockRestore();
    }

    // logout limpia caché del radar y de owned IDs
    const client = new QueryClient();
    saveOwnedIdsForRadar(client, 7, [100, 200], NOW_MS);
    writeRadarCache(7, parsed);
    localStorage.setItem(SESSION_ID_KEY, 's1');
    localStorage.setItem(REMEMBERED_KEY, '1');
    logout('s1');
    expect(readRadarCache(7).items).toEqual([]);
    expect(readOwnedIdsForRadar(new QueryClient(), 7, NOW_MS)).toBeNull();
    clearRadarCache();
  });

  it('reutiliza owned de fetchProfile (<12 h), respeta intervalo de 24 h y guarda escaneos parciales', async () => {
    const client = new QueryClient();
    saveOwnedIdsForRadar(client, 7, [10, 20, 30], NOW_MS - 2 * 60 * 60 * 1000);

    // 1. Escaneo parcial: guarda `pendiente` y no pisa `escaneadoEn`
    const partialItem = makeRadarItem({ id: 301, title: 'Dandadan S2' });
    vi.mocked(core.scanRadar).mockResolvedValueOnce({
      done: false,
      partial: { offset: 100, perChunk: 100, items: [partialItem], startedAt: NOW_MS },
      requests: 6,
    });
    const r1 = await runRadarScan(7, 'tok', client, { now: NOW_MS });
    expect(r1.done).toBe(false);
    expect(core.scanRadar).toHaveBeenCalledWith(
      'tok',
      7,
      expect.objectContaining({ owned: [10, 20, 30], partial: null }),
    );
    expect(readRadarCache(7).pendiente?.offset).toBe(100);

    // 2. Reanuda el parcial y cierra el primer escaneo (silencioso: 0 avisos)
    vi.mocked(core.scanRadar).mockResolvedValueOnce({
      done: true,
      items: [partialItem],
      requests: 2,
    });
    const r2 = await runRadarScan(7, 'tok', client, { now: NOW_MS + 60_000 });
    expect(r2.done).toBe(true);
    expect(r2.notices).toEqual([]);
    expect(readRadarCache(7).pendiente).toBeNull();
    expect(readNovedadesState(7, NOW_MS + 60_000).items).toEqual([]);

    // 3. Dentro de 24 h no vuelve a escanear
    const r3 = await runRadarScan(7, 'tok', client, { now: NOW_MS + 5 * 60 * 60 * 1000 });
    expect(r3.scanned).toBe(false);
    expect(core.scanRadar).toHaveBeenCalledTimes(2);

    // 4. Después de 12 h sin perfil nuevo, owned expira y pasa null
    expect(readOwnedIdsForRadar(new QueryClient(), 7, NOW_MS + RADAR_OWNED_TTL_MS)).toBeNull();
  });

  it('alimenta la campanita con avisos secuela una vez por etapa y nunca avisa por Te falta', async () => {
    const client = new QueryClient();
    const s3 = makeRadarItem({
      id: 305,
      title: 'Frieren Season 3',
      status: 'anunciada',
      startDate: { year: 2027, month: null, day: null },
    });
    const missing = makeRadarItem({
      id: 306,
      title: 'Frieren Movie',
      format: 'MOVIE',
      status: 'te-falta',
      relation: 'SIDE_STORY',
      startDate: { year: 2025, month: 5, day: 1 },
    });

    // Primer escaneo: silencioso
    vi.mocked(core.scanRadar).mockResolvedValueOnce({ done: true, items: [s3, missing], requests: 2 });
    await runRadarScan(7, 'tok', client, { now: NOW_MS });
    expect(readNovedadesState(7, NOW_MS).items).toEqual([]);

    // 24 h después: s3 obtiene día exacto (pasa a etapa con-fecha) y aparece un spin-off nuevo
    const day2 = NOW_MS + DAY_MS + 1000;
    const s3Dated = { ...s3, startDate: { year: 2027, month: 1, day: 16 } };
    const spinoff = makeRadarItem({
      id: 307,
      title: 'Fern Gaiden',
      relation: 'SPIN_OFF',
      status: 'anunciada',
      startDate: null,
    });
    vi.mocked(core.scanRadar).mockResolvedValueOnce({
      done: true,
      items: [s3Dated, spinoff, missing],
      requests: 2,
    });
    const r2 = await runRadarScan(7, 'tok', client, { now: day2 });
    expect(r2.notices).toHaveLength(2);

    const novedades = readNovedadesState(7, day2);
    expect(novedades.items).toHaveLength(2);
    expect(novedades.items.every((i) => i.kind === 'secuela')).toBe(true);
    expect(novedades.items.map((i) => i.animeId).sort()).toEqual([305, 307]);
    const datedNotice = novedades.items.find((i) => i.animeId === 305)!;
    expect(datedNotice.title).toBe('Frieren Season 3 ya tiene fecha');
    expect(datedNotice.subtitle).toBe('Secuela de Frieren');
    if (datedNotice.kind === 'secuela') expect(datedNotice.dateLabel).toBe('16 ene 2027');

    // Un día más sin cambios de etapa no repite avisos
    const day3 = day2 + DAY_MS + 1000;
    vi.mocked(core.scanRadar).mockResolvedValueOnce({
      done: true,
      items: [s3Dated, spinoff, missing],
      requests: 2,
    });
    const r3 = await runRadarScan(7, 'tok', client, { now: day3 });
    expect(r3.notices).toEqual([]);

    // Contempla describeRadarNotice devolviendo null ante un ID inválido
    expect(
      radarNoticeToNovedad({ item: makeRadarItem({ id: -1, title: 'Inválido' }), etapa: 'anunciada', at: NOW_MS }, NOW_MS),
    ).toBeNull();
  });

  it('reusa radarColor del core, rechaza mediaId inválido en planFromRadar y no persiste si el signal se abortó', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    expect(sanitizeRadarItem(makeRadarItem({ id: 600, title: 'Color 5', color: '#12345' }))?.color).toBeNull();
    expect(sanitizeRadarItem(makeRadarItem({ id: 600, title: 'Color 7', color: '#1234567' }))?.color).toBeNull();
    expect(sanitizeRadarItem(makeRadarItem({ id: 600, title: 'Color 6', color: '#4fa3ff' }))?.color).toBe('#4fa3ff');

    await expect(planFromRadar('tok', 7, 0, client, NOW_MS)).rejects.toThrow();
    await expect(planFromRadar('tok', 7, -5, client, NOW_MS)).rejects.toThrow();
    await expect(planFromRadar('tok', 7, 1.5, client, NOW_MS)).rejects.toThrow();
    expect(core.addToPlanning).not.toHaveBeenCalled();

    const controller = new AbortController();
    const item = makeRadarItem({ id: 601, title: 'Aborted Sequel' });
    vi.mocked(core.scanRadar).mockImplementationOnce(async () => {
      controller.abort();
      return { done: true, items: [item], requests: 1 };
    });

    const result = await runRadarScan(7, 'tok', client, { now: NOW_MS, signal: controller.signal });
    expect(result.scanned).toBe(false);
    expect(readRadarCache(7).items).toEqual([]);
    expect(readNovedadesState(7, NOW_MS).items).toEqual([]);
  });
});

describe('RadarSection UI y escaneo automático', () => {
  it('se oculta si está vacía', async () => {
    await renderRadar();
    expect(host.querySelector('[data-testid="radar-section"]')).toBeNull();
  });

  it('muestra Vuelven con Anunciadas/En emisión y Te falta, permite Pendientes, No me interesa, Deshacer y Ocultas', async () => {
    const airing = makeRadarItem({
      id: 401,
      title: 'Dandadan Season 2',
      status: 'en-emision',
      relation: 'SEQUEL',
      source: { id: 101, title: 'Dandadan' },
      nextAiringEpisode: { episode: 3, airingAt: Math.floor((NOW_MS + 2 * DAY_MS) / 1000) },
    });
    const announced = makeRadarItem({
      id: 402,
      title: 'Frieren Season 3',
      status: 'anunciada',
      relation: 'SEQUEL',
      source: { id: 102, title: 'Frieren' },
      startDate: { year: 2027, month: 1, day: 16 },
    });
    const missing = makeRadarItem({
      id: 403,
      title: 'Bocchi Movie',
      format: 'MOVIE',
      status: 'te-falta',
      relation: 'SIDE_STORY',
      source: { id: 103, title: 'Bocchi the Rock!' },
      startDate: { year: 2024, month: 6, day: 7 },
    });

    writeRadarCache(7, {
      escaneadoEn: NOW_MS,
      items: [airing, announced, missing],
      vistos: {},
      ocultos: [],
      pendiente: null,
    });

    const { client } = await renderRadar();
    const section = host.querySelector('[data-testid="radar-section"]')!;
    expect(section).not.toBeNull();
    expect(section.textContent).toContain('Vuelven');
    expect(section.textContent).toContain('Anunciadas y en emisión');
    expect(section.textContent).toContain('Te falta');
    expect(section.textContent).toContain('Ep 3 sale en 2 días');
    expect(section.textContent).toContain('16 ene 2027');
    expect(section.textContent).toContain('Historia paralela de Bocchi the Rock!');
    expect(section.textContent).toContain('Película');
    expect(section.querySelector<HTMLAnchorElement>('[data-testid="radar-card-401"] a')?.getAttribute('href')).toBe('#/anime/401');

    // Agregar a Pendientes llama addToPlanning y saca la tarjeta en el momento
    const card401 = section.querySelector('[data-testid="radar-card-401"]')!;
    const planBtn = [...card401.querySelectorAll('button')].find((b) => b.textContent?.includes('Agregar a Pendientes'))!;
    await act(async () => planBtn.click());
    await flush();
    expect(core.addToPlanning).toHaveBeenCalledWith('tok', 401);
    expect(section.querySelector('[data-testid="radar-card-401"]')).toBeNull();
    expect(client.getQueryData<core.RadarCache>(radarQueryKey(7))?.items.some((i) => i.id === 401)).toBe(false);

    // No me interesa -> desaparece, muestra Deshacer, Deshacer la restaura
    const card402 = section.querySelector('[data-testid="radar-card-402"]')!;
    const hideBtn = [...card402.querySelectorAll('button')].find((b) => b.textContent?.includes('No me interesa'))!;
    await act(async () => hideBtn.click());
    expect(section.querySelector('[data-testid="radar-card-402"]')).toBeNull();
    const undoBanner = section.querySelector('[data-testid="radar-undo-banner"]')!;
    expect(undoBanner.textContent).toContain('Frieren Season 3');
    const undoBtn = [...undoBanner.querySelectorAll('button')].find((b) => b.textContent?.includes('Deshacer'))!;
    await act(async () => undoBtn.click());
    expect(section.querySelector('[data-testid="radar-card-402"]')).not.toBeNull();

    // Ocultar de nuevo y restaurar desde "Ocultas (1)"
    const hideBtnAgain = [...section.querySelector('[data-testid="radar-card-402"]')!.querySelectorAll('button')].find(
      (b) => b.textContent?.includes('No me interesa'),
    )!;
    await act(async () => hideBtnAgain.click());
    const hiddenToggle = [...section.querySelectorAll('button')].find((b) => b.textContent?.includes('Ocultas (1)'))!;
    await act(async () => hiddenToggle.click());
    const hiddenList = section.querySelector('[data-testid="radar-hidden-list"]')!;
    expect(hiddenList.textContent).toContain('Frieren Season 3');
    const restoreBtn = [...hiddenList.querySelectorAll('button')].find((b) => b.textContent?.includes('Mostrar de nuevo'))!;
    await act(async () => restoreBtn.click());
    expect(section.querySelector('[data-testid="radar-card-402"]')).not.toBeNull();
    expect(section.querySelector('[data-testid="radar-hidden-list"]')).toBeNull();
  });

  it('respeta la pausa 429 en Revisar ahora y ejecuta el escaneo automático al pasar el delay', async () => {
    vi.useFakeTimers();
    try {
      const listeners = new Set<(pause: core.RateLimitPause | null) => void>();
      vi.spyOn(core, 'onRateLimitPause').mockImplementation((listener) => {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      });
      const notify = (pause: core.RateLimitPause | null) => {
        for (const l of listeners) l(pause);
      };

      const item = makeRadarItem({ id: 501, title: 'Mob Psycho IV' });
      writeRadarCache(7, {
        escaneadoEn: NOW_MS - 2 * DAY_MS,
        items: [item],
        vistos: { 501: { etapa: 'con-fecha', avisadoEn: NOW_MS - 2 * DAY_MS } },
        ocultos: [],
        pendiente: null,
      });
      vi.mocked(core.scanRadar).mockResolvedValue({ done: true, items: [item], requests: 2 });

      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      function Harness() {
        useRadarBackgroundScan(7, 'tok', { delayMs: 200 });
        return <RadarSection now={NOW} />;
      }

      await act(async () => {
        root.render(
          <QueryClientProvider client={client}>
            <SessionContext.Provider value={{ token: 'tok', viewer: { id: 7, name: 'Agustín', avatar: null } }}>
              <Harness />
            </SessionContext.Provider>
          </QueryClientProvider>,
        );
      });

      // Antes del delay no escaneó todavía
      expect(core.scanRadar).not.toHaveBeenCalled();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(250);
      });
      expect(core.scanRadar).toHaveBeenCalledTimes(1);

      // Pausa 429 bloquea el botón Revisar ahora
      act(() => notify({ reason: 'rate-limit', until: Date.now() + 9_000 }));
      const refreshBtn = host.querySelector<HTMLButtonElement>('button[aria-label="Revisar secuelas ahora"]')!;
      expect(refreshBtn.disabled).toBe(true);
      expect(refreshBtn.textContent).toContain('9 s');
    } finally {
      vi.useRealTimers();
    }
  });

  it('no aborta un escaneo en curso si watching vuelve a fetchear, pero sí aborta al desmontar', async () => {
    vi.useFakeTimers();
    try {
      let capturedSignal: AbortSignal | undefined;
      let resolveBgScan!: (res: core.RadarScanResult) => void;
      vi.mocked(core.scanRadar).mockImplementationOnce(async (_tok, _uid, opts) => {
        capturedSignal = opts?.signal;
        return new Promise<core.RadarScanResult>((resolve) => { resolveBgScan = resolve; });
      });

      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      function Harness() {
        useRadarBackgroundScan(7, 'tok', { delayMs: 100 });
        return null;
      }

      await act(async () => {
        root.render(
          <QueryClientProvider client={client}>
            <Harness />
          </QueryClientProvider>,
        );
      });

      await act(async () => {
        await vi.advanceTimersByTimeAsync(120);
      });
      expect(core.scanRadar).toHaveBeenCalledTimes(1);
      expect(capturedSignal?.aborted).toBe(false);

      // Un refetch posterior de watching no debe abortar el escaneo ya iniciado
      let resolveWatching!: () => void;
      const watchingPromise = client.fetchQuery({
        queryKey: ['watching', 7],
        queryFn: () => new Promise<[]>((resolve) => { resolveWatching = () => resolve([]); }),
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(20);
      });
      expect(capturedSignal?.aborted).toBe(false);

      // Al desmontar sí se aborta el escaneo en curso
      await act(async () => {
        root.unmount();
      });
      expect(capturedSignal?.aborted).toBe(true);

      resolveBgScan({ done: true, items: [], requests: 1 });
      resolveWatching();
      await watchingPromise;
      await flush();
    } finally {
      vi.useRealTimers();
    }
  });

  it('OBS-F11-1: muestra la cuenta regresiva en segundos durante un 429 en Revisar ahora aunque scanning siga activo', async () => {
    vi.useFakeTimers();
    try {
      const listeners = new Set<(pause: core.RateLimitPause | null) => void>();
      vi.spyOn(core, 'onRateLimitPause').mockImplementation((listener) => {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      });
      const notify = (pause: core.RateLimitPause | null) => {
        for (const l of listeners) l(pause);
      };

      const item = makeRadarItem({ id: 701, title: 'Frieren Season 3' });
      writeRadarCache(7, {
        escaneadoEn: NOW_MS,
        items: [item],
        vistos: {},
        ocultos: [],
        pendiente: null,
      });

      let resolveScan!: (res: core.RadarScanResult) => void;
      vi.mocked(core.scanRadar).mockImplementationOnce(
        () => new Promise<core.RadarScanResult>((resolve) => { resolveScan = resolve; }),
      );

      await renderRadar();
      const refreshBtn = host.querySelector<HTMLButtonElement>('button[aria-label="Revisar secuelas ahora"]')!;
      await act(async () => refreshBtn.click());
      expect(refreshBtn.textContent).toContain('Revisando…');

      // Llega pausa 429 mientras el escaneo está en curso: debe mostrar segundos en vez de "Revisando…"
      act(() => notify({ reason: 'rate-limit', until: Date.now() + 12_000 }));
      expect(refreshBtn.disabled).toBe(true);
      expect(refreshBtn.textContent).toContain('12 s');
      expect(refreshBtn.textContent).not.toContain('Revisando…');

      resolveScan({ done: true, items: [item], requests: 1 });
      await flush();
    } finally {
      vi.useRealTimers();
    }
  });

  it('OBS-F11-2: Agregar a Pendientes desde el Radar actualiza al instante Recomendaciones y su caché', async () => {
    const item = makeRadarItem({ id: 702, title: 'Dandadan Season 2' });
    writeRadarCache(7, {
      escaneadoEn: NOW_MS,
      items: [item],
      vistos: {},
      ocultos: [],
      pendiente: null,
    });
    const recItem: core.RecItem = {
      media: {
        id: 702,
        title: { english: 'Dandadan Season 2', romaji: 'Dandadan 2nd Season', native: null, userPreferred: 'Dandadan Season 2' },
        coverImage: { extraLarge: null, large: 'https://s4.anilist.co/702.jpg', color: null },
        bannerImage: null,
        isAdult: false,
        format: 'TV',
        seasonYear: 2026,
        averageScore: 86,
        genres: ['Action'],
        episodes: 12,
        nextAiringEpisode: null,
        status: 'NOT_YET_RELEASED',
        siteUrl: 'https://anilist.co/anime/702',
        externalLinks: [],
        hasSpanishVoices: false,
      },
      reason: 'Porque te gustó Dandadan',
      score: 100,
      planned: false,
      seasonIndex: 1,
    };
    localStorage.setItem(
      recsCacheKey(7),
      JSON.stringify({
        at: Date.now(),
        listUpdatedAt: 1,
        topGenres: ['Action'],
        rows: { forYou: [recItem], resume: [], byGenre: [] },
      }),
    );

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    function RecsMirror() {
      const recs = useRecommendations('tok', 7);
      const first = recs.rows?.forYou[0];
      return <div data-testid="recs-mirror">{first?.planned ? 'En tus pendientes' : 'Quiero verlo'}</div>;
    }

    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <SessionContext.Provider value={{ token: 'tok', viewer: { id: 7, name: 'Agustín', avatar: null } }}>
            <RadarSection now={NOW} />
            <RecsMirror />
          </SessionContext.Provider>
        </QueryClientProvider>,
      );
    });
    await flush();

    expect(host.querySelector('[data-testid="recs-mirror"]')?.textContent).toBe('Quiero verlo');

    const card = host.querySelector('[data-testid="radar-card-702"]')!;
    const planBtn = [...card.querySelectorAll('button')].find((b) => b.textContent?.includes('Agregar a Pendientes'))!;
    await act(async () => planBtn.click());
    await flush();

    expect(host.querySelector('[data-testid="recs-mirror"]')?.textContent).toBe('En tus pendientes');
    const cached = JSON.parse(localStorage.getItem(recsCacheKey(7))!) as { rows: core.RecRows };
    expect(cached.rows.forYou[0]?.planned).toBe(true);
  });
});
