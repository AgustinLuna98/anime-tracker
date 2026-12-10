import * as core from '@anime-tracker/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { logout, REMEMBERED_KEY, SESSION_ID_KEY } from '../auth.ts';
import {
  NOVEDADES_STORAGE_PREFIX,
  airingToNovedad,
  clearNovedadesCache,
  emptyNovedadesState,
  mergeNovedades,
  parseNovedadesState,
  readNovedadesState,
  syncNovedades,
  writeNovedadesState,
  type NovedadSecuela,
} from '../novedades.ts';
import { SessionContext } from '../session.tsx';
import NovedadesBell from './NovedadesBell.tsx';

vi.mock('@anime-tracker/core', async (original) => ({
  ...(await original<typeof core>()),
  fetchCurrentMediaIds: vi.fn(),
  checkAiredEpisodes: vi.fn(),
}));

// Miércoles 9 dic 2026 15:00 UTC = 12:00 en Argentina
const NOW = new Date('2026-12-09T15:00:00Z');
const NOW_MS = NOW.getTime();
const at = (iso: string) => Math.floor(Date.parse(iso) / 1000);

function makeWatchingEntry(mediaId: number, status: core.MediaListStatus): core.MediaListEntry {
  return {
    id: mediaId * 10,
    mediaId,
    status,
    progress: 3,
    updatedAt: 1_700_000_000,
    media: {
      id: mediaId,
      title: { romaji: `Anime ${mediaId}`, english: `Anime ${mediaId}`, native: null, userPreferred: `Anime ${mediaId}` },
      synonyms: [],
      format: 'TV',
      status: 'RELEASING',
      episodes: 12,
      seasonYear: 2026,
      coverImage: { extraLarge: null, large: `https://s4.anilist.co/cover-${mediaId}.jpg`, color: null },
      bannerImage: null,
      siteUrl: `https://anilist.co/anime/${mediaId}`,
      nextAiringEpisode: null,
      streamingEpisodes: [],
    },
  };
}

function makeAiring(id: number, mediaId: number, episode: number, isoUtc: string, title = `Anime ${mediaId}`): core.AiringItem {
  return {
    id,
    episode,
    airingAt: at(isoUtc),
    media: {
      id: mediaId,
      title: { romaji: title, english: title, native: null, userPreferred: title },
      format: 'TV',
      episodes: 12,
      isAdult: false,
      coverImage: { large: `https://s4.anilist.co/cover-${mediaId}.jpg`, color: null },
      bannerImage: null,
      siteUrl: `https://anilist.co/anime/${mediaId}`,
      mediaListEntry: { status: 'CURRENT', progress: episode - 1 },
      externalLinks: [
        {
          site: 'Crunchyroll',
          url: `https://www.crunchyroll.com/series/${mediaId}`,
          type: 'STREAMING',
          language: null,
          notes: null,
          isDisabled: false,
          color: null,
          icon: null,
        },
      ],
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

async function renderBell(opts: { client?: QueryClient; onOpenCalendar?: () => void; now?: Date } = {}) {
  const client = opts.client ?? new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const onOpenCalendar = opts.onOpenCalendar ?? vi.fn();
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <SessionContext.Provider value={{ token: 'tok', viewer: { id: 7, name: 'Agustín', avatar: null } }}>
          <NovedadesBell onOpenCalendar={onOpenCalendar} now={opts.now ?? NOW} />
        </SessionContext.Provider>
      </QueryClientProvider>,
    );
  });
  await flush();
  return { client, onOpenCalendar };
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.clearAllMocks();
  localStorage.clear();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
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

describe('utilidades y compartición de Novedades', () => {
  it('reutiliza la caché de watching filtrando solo CURRENT sin llamar a fetchCurrentMediaIds', async () => {
    const client = new QueryClient();
    client.setQueryData(['watching', 7], [
      makeWatchingEntry(101, 'CURRENT'),
      makeWatchingEntry(102, 'PAUSED'),
      makeWatchingEntry(103, 'PLANNING'),
    ]);
    const ep = makeAiring(501, 101, 7, '2026-12-09T13:00:00Z', 'Dandadan');
    vi.mocked(core.checkAiredEpisodes).mockResolvedValueOnce({
      notification: { kind: 'episodes', items: [ep] },
      state: { lastCheckedAt: NOW_MS, notified: [{ id: 501, at: NOW_MS }] },
      queried: true,
    });

    const res = await syncNovedades(7, 'tok', client, { now: NOW_MS });

    expect(core.fetchCurrentMediaIds).not.toHaveBeenCalled();
    expect(core.checkAiredEpisodes).toHaveBeenCalledWith([101], expect.anything(), 'tok', expect.objectContaining({ now: NOW_MS }));
    expect(res.state.items).toHaveLength(1);
    expect(res.state.items[0]).toMatchObject({
      id: 'ep:501',
      kind: 'episodio',
      animeId: 101,
      title: 'Salió el ep 7 de Dandadan',
      subtitle: 'Salió en Japón.',
      unread: true,
    });

    // Un segundo llamado dentro de los 30 minutos no consulta AniList de nuevo
    const second = await syncNovedades(7, 'tok', client, { now: NOW_MS + 5 * 60_000 });
    expect(second.queried).toBe(false);
    expect(core.checkAiredEpisodes).toHaveBeenCalledTimes(1);
  });

  it('reutiliza datos frescos del Calendario sin llamar a checkAiredEpisodes ni fetchCurrentMediaIds', async () => {
    const client = new QueryClient();
    const prev = emptyNovedadesState();
    prev.aired.lastCheckedAt = Date.parse('2026-12-09T10:00:00Z');
    writeNovedadesState(7, prev);

    client.setQueryData(['watching', 7], [makeWatchingEntry(101, 'CURRENT'), makeWatchingEntry(202, 'PAUSED')]);
    const week = core.weekRange(NOW, core.ARGENTINA_TZ, 0);
    const epCurrent = makeAiring(701, 101, 4, '2026-12-09T13:30:00Z', 'Frieren');
    const epPaused = makeAiring(702, 202, 2, '2026-12-09T14:00:00Z', 'Pausado');
    client.setQueryData(['calendar', 7, 'following', week.days[0], '101,202'], {
      items: [epCurrent, epPaused],
      truncated: false,
      cachedAt: NOW_MS - 60_000,
    });

    const res = await syncNovedades(7, 'tok', client, { now: NOW_MS });

    expect(res.reusedCalendar).toBe(true);
    expect(res.queried).toBe(false);
    expect(core.fetchCurrentMediaIds).not.toHaveBeenCalled();
    expect(core.checkAiredEpisodes).not.toHaveBeenCalled();
    // Solo CURRENT (101), nunca PAUSED (202)
    expect(res.state.items.map((i) => i.animeId)).toEqual([101]);
  });

  it('mezcla episodios y secuelas ordenados por fecha del aviso y rechaza URLs inseguras al leer caché', () => {
    const ep = airingToNovedad(makeAiring(10, 101, 5, '2026-12-09T12:00:00Z', 'Dandadan'));
    const secuela: NovedadSecuela = {
      id: 'secuela:300',
      kind: 'secuela',
      createdAt: Date.parse('2026-12-09T14:00:00Z'),
      animeId: 300,
      title: 'Anunciaron Frieren Season 3',
      subtitle: 'Secuela de Frieren',
      cover: 'https://s4.anilist.co/frieren-s3.jpg',
      dateLabel: '16 ene 2027',
      relationLabel: 'Secuela',
      unread: true,
    };

    const merged = mergeNovedades([ep], [secuela], NOW_MS);
    expect(merged.map((i) => i.id)).toEqual(['secuela:300', 'ep:10']);

    // Rechaza evil.example en cover y crunchyrollUrl, y episodios no enteros al parsear caché
    const parsed = parseNovedadesState(
      {
        version: 1,
        aired: { lastCheckedAt: NOW_MS, notified: [] },
        lastRunAt: NOW_MS,
        currentIds: [101],
        currentIdsAt: NOW_MS,
        items: [
          {
            ...ep,
            cover: 'https://evil.example/tracker.png',
            crunchyrollUrl: 'https://evil.example/phish',
          },
          { ...ep, id: 'ep:bad-float', episode: 1.5 },
          { ...ep, id: 'ep:bad-neg', episode: -1 },
          { ...ep, id: 'ep:bad-huge', episode: 1e25 },
          { kind: 'desconocido', id: 'bad' },
        ],
      },
      NOW_MS,
    );
    expect(parsed.items).toHaveLength(1);
    const first = parsed.items[0]!;
    expect(first.cover).toBeNull();
    expect(first.kind).toBe('episodio');
    if (first.kind === 'episodio') {
      expect(first.crunchyrollUrl).toBeNull();
    }
  });

  it('soporta QuotaExceededError al escribir y se limpia al cerrar sesión', () => {
    const state = emptyNovedadesState();
    state.items = [airingToNovedad(makeAiring(1, 101, 1, '2026-12-09T13:00:00Z'))];
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    });
    try {
      expect(() => writeNovedadesState(7, state)).not.toThrow();
    } finally {
      spy.mockRestore();
    }

    writeNovedadesState(7, state);
    expect(localStorage.getItem(`${NOVEDADES_STORAGE_PREFIX}7`)).not.toBeNull();
    localStorage.setItem(SESSION_ID_KEY, 's1');
    localStorage.setItem(REMEMBERED_KEY, '1');
    logout('s1');
    expect(readNovedadesState(7, NOW_MS).items).toEqual([]);
    clearNovedadesCache();
  });
});

describe('NovedadesBell UI', () => {
  it('muestra el contador de no leídos, abre la bandeja, marca como leídas y enlaza a #/anime/{id}', async () => {
    const ep1 = makeAiring(1010, 101, 7, '2026-12-09T14:00:00Z', 'Dandadan');
    const ep2 = makeAiring(1020, 102, 10, '2026-12-09T11:00:00Z', 'Frieren');
    const secuela: NovedadSecuela = {
      id: 'secuela:305',
      kind: 'secuela',
      createdAt: Date.parse('2026-12-09T13:00:00Z'),
      animeId: 305,
      title: 'Anunciaron Frieren Season 3',
      subtitle: 'Secuela de Frieren',
      cover: 'https://s4.anilist.co/frieren-s3.jpg',
      dateLabel: '16 ene 2027',
      unread: true,
    };

    const seed = emptyNovedadesState();
    seed.lastRunAt = NOW_MS;
    seed.items = mergeNovedades([airingToNovedad(ep1), airingToNovedad(ep2)], [secuela], NOW_MS);
    writeNovedadesState(7, seed);

    await renderBell();

    const bellBtn = host.querySelector<HTMLButtonElement>('button[aria-label^="Novedades"]')!;
    expect(bellBtn.getAttribute('aria-label')).toBe('Novedades, 3 sin leer');
    expect(host.querySelector('[data-testid="novedades-badge"]')?.textContent).toBe('3');

    // Al abrir, muestra las 3 novedades ordenadas por fecha y baja el contador a 0
    await act(async () => bellBtn.click());
    const panel = host.querySelector('[data-testid="novedades-panel"]')!;
    expect(panel).not.toBeNull();
    expect(host.querySelector('[data-testid="novedades-badge"]')).toBeNull();
    expect(readNovedadesState(7, NOW_MS).items.every((i) => !i.unread)).toBe(true);

    const links = [...panel.querySelectorAll<HTMLAnchorElement>('a')];
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['#/anime/101', '#/anime/305', '#/anime/102']);
    expect(links[0]!.textContent).toContain('Salió el ep 7 de Dandadan');
    expect(links[1]!.textContent).toContain('Anunciaron Frieren Season 3');
    expect(links[1]!.textContent).toContain('Secuela de Frieren');
    expect(links[1]!.textContent).toContain('16 ene 2027');

    // Escape cierra y devuelve foco al botón de la campanita
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(host.querySelector('[data-testid="novedades-panel"]')).toBeNull();
    expect(document.activeElement).toBe(bellBtn);
  });

  it('muestra estado vacío con acceso al Calendario y respeta la pausa 429 en Actualizar', async () => {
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
        for (const listener of listeners) listener(pause);
      };
      const seed = emptyNovedadesState();
      seed.lastRunAt = NOW_MS;
      writeNovedadesState(7, seed);

      const onOpenCalendar = vi.fn();
      await renderBell({ onOpenCalendar });

      const bellBtn = host.querySelector<HTMLButtonElement>('button[aria-label="Novedades"]')!;
      await act(async () => bellBtn.click());
      expect(host.textContent).toContain('Sin novedades recientes');

      act(() => notify({ reason: 'rate-limit', until: Date.now() + 8_000 }));
      const refreshBtn = host.querySelector<HTMLButtonElement>('button[aria-label="Actualizar novedades"]')!;
      expect(refreshBtn.disabled).toBe(true);
      expect(refreshBtn.textContent).toContain('8 s');

      const calBtn = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('Ver calendario'))!;
      await act(async () => calBtn.click());
      expect(onOpenCalendar).toHaveBeenCalledTimes(1);
      expect(host.querySelector('[data-testid="novedades-panel"]')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('muestra el resumen anti-ráfaga con más de 3 episodios, permite actualizar a mano y maneja fallo de portada', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(['watching', 7], [
      makeWatchingEntry(101, 'CURRENT'),
      makeWatchingEntry(102, 'CURRENT'),
      makeWatchingEntry(103, 'CURRENT'),
      makeWatchingEntry(104, 'CURRENT'),
    ]);
    const eps = [
      makeAiring(2001, 101, 1, '2026-12-09T14:30:00Z', 'Dandadan'),
      makeAiring(2002, 102, 2, '2026-12-09T14:00:00Z', 'Frieren'),
      makeAiring(2003, 103, 3, '2026-12-09T13:30:00Z', 'Apothecary'),
      makeAiring(2004, 104, 4, '2026-12-09T13:00:00Z', 'Orb'),
    ];
    vi.mocked(core.checkAiredEpisodes).mockResolvedValueOnce({
      notification: { kind: 'summary', episodes: 4, animes: 4, items: eps },
      state: { lastCheckedAt: NOW_MS, notified: eps.map((e) => ({ id: e.id, at: NOW_MS })) },
      queried: true,
    });

    await renderBell({ client });
    expect(host.querySelector('[data-testid="novedades-badge"]')?.textContent).toBe('4');

    const bellBtn = host.querySelector<HTMLButtonElement>('button[aria-label^="Novedades"]')!;
    await act(async () => bellBtn.click());
    const panel = host.querySelector('[data-testid="novedades-panel"]')!;
    expect(panel.textContent).toContain('Salieron 4 episodios de 4 animes');

    // Fallo de carga de portada cae al ícono de respaldo sin romper la fila
    const firstImg = panel.querySelector<HTMLImageElement>('img')!;
    expect(firstImg.getAttribute('referrerpolicy')).toBe('no-referrer');
    await act(async () => {
      firstImg.dispatchEvent(new Event('error'));
    });
    expect(panel.querySelectorAll('img')).toHaveLength(3);

    // Actualizar manual fuerza una nueva consulta aunque no hayan pasado 30 min
    const ep5 = makeAiring(2005, 101, 2, '2026-12-09T14:55:00Z', 'Dandadan');
    vi.mocked(core.checkAiredEpisodes).mockResolvedValueOnce({
      notification: { kind: 'episodes', items: [ep5] },
      state: { lastCheckedAt: NOW_MS, notified: [...eps, ep5].map((e) => ({ id: e.id, at: NOW_MS })) },
      queried: true,
    });
    const refreshBtn = host.querySelector<HTMLButtonElement>('button[aria-label="Actualizar novedades"]')!;
    await act(async () => refreshBtn.click());
    await flush();
    expect(core.checkAiredEpisodes).toHaveBeenCalledTimes(2);
    expect(panel.textContent).toContain('Salió el ep 2 de Dandadan');
  });

  it('si se cierra la bandeja durante Actualizar deja los avisos como no leídos y aborta al desmontar', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(['watching', 7], [makeWatchingEntry(101, 'CURRENT')]);
    const seed = emptyNovedadesState();
    seed.lastRunAt = NOW_MS;
    writeNovedadesState(7, seed);

    let resolveCheck!: (val: core.AiredCheckResult) => void;
    let firstSignal: AbortSignal | undefined;
    vi.mocked(core.checkAiredEpisodes).mockImplementationOnce((_ids, _state, _tok, opts) => {
      firstSignal = opts?.signal;
      return new Promise((resolve) => {
        resolveCheck = resolve;
      });
    });

    await renderBell({ client });
    const bellBtn = host.querySelector<HTMLButtonElement>('button[aria-label="Novedades"]')!;
    await act(async () => bellBtn.click());

    // Inicia Actualizar y cierra la bandeja antes de que responda
    const refreshBtn = host.querySelector<HTMLButtonElement>('button[aria-label="Actualizar novedades"]')!;
    await act(async () => refreshBtn.click());
    expect(firstSignal?.aborted).toBe(false);
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(host.querySelector('[data-testid="novedades-panel"]')).toBeNull();

    // Llega el episodio con la bandeja ya cerrada -> debe quedar sin leer y subir el contador
    const ep = makeAiring(3001, 101, 8, '2026-12-09T14:55:00Z', 'Dandadan');
    await act(async () => {
      resolveCheck({
        notification: { kind: 'episodes', items: [ep] },
        state: { lastCheckedAt: NOW_MS, notified: [{ id: 3001, at: NOW_MS }] },
        queried: true,
      });
    });
    await flush();
    expect(host.querySelector('[data-testid="novedades-badge"]')?.textContent).toBe('1');
    expect(readNovedadesState(7, NOW_MS).items[0]?.unread).toBe(true);

    // Otro Actualizar en vuelo debe abortarse al desmontar el componente
    let secondSignal: AbortSignal | undefined;
    vi.mocked(core.checkAiredEpisodes).mockImplementationOnce((_ids, _state, _tok, opts) => {
      secondSignal = opts?.signal;
      return new Promise(() => {});
    });
    await act(async () => bellBtn.click());
    const refreshBtn2 = host.querySelector<HTMLButtonElement>('button[aria-label="Actualizar novedades"]')!;
    await act(async () => refreshBtn2.click());
    expect(secondSignal?.aborted).toBe(false);
    act(() => root.unmount());
    expect(secondSignal?.aborted).toBe(true);
  });

  it('omite la consulta automática mientras hay una pausa 429 activa', async () => {
    vi.useFakeTimers();
    try {
      const listeners = new Set<(pause: core.RateLimitPause | null) => void>();
      const activePause: core.RateLimitPause = { reason: 'rate-limit', until: Date.now() + 10_000 };
      vi.spyOn(core, 'onRateLimitPause').mockImplementation((listener) => {
        listeners.add(listener);
        listener(activePause);
        return () => {
          listeners.delete(listener);
        };
      });

      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      client.setQueryData(['watching', 7], [makeWatchingEntry(101, 'CURRENT')]);
      await renderBell({ client });

      // Con pausa 429 activa no se dispara la consulta automática
      expect(core.checkAiredEpisodes).not.toHaveBeenCalled();

      // Al vencer la pausa, se habilita y consulta
      await act(async () => {
        for (const l of listeners) l(null);
      });
      await flush();
      expect(core.checkAiredEpisodes).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
