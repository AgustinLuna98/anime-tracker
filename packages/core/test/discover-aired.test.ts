import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  abortAniListRequests,
  AIRED_PAGE_SIZE,
  airedCheckedUntil,
  airedCheckWindow,
  checkAiredEpisodes,
  crunchyrollLink,
  currentMediaIds,
  describeAiredEpisode,
  describeAiredNotification,
  fetchAiredPage,
  fetchCurrentMediaIds,
  isAniListAbort,
  parseAiredState,
  resetAniListClientForTests,
  safeCrunchyrollUrl,
  type AiringItem,
  type ExternalLink,
} from '../src/index.ts';

const ok = (data: unknown) => new Response(JSON.stringify({ data }), { status: 200 });
let fetchMock: ReturnType<typeof vi.fn>;
const bodies = () => fetchMock.mock.calls.map((c) => JSON.parse((c[1] as RequestInit).body as string));

async function settle<T>(p: Promise<T>): Promise<T> {
  await vi.runAllTimersAsync();
  return p;
}

const DAY = 86_400_000;
const NOW = Date.parse('2026-12-10T12:00:00Z');
const sec = (ms: number) => Math.floor(ms / 1000);

const cr = (url: string, extra: Partial<ExternalLink> = {}): ExternalLink => ({
  site: 'Crunchyroll',
  url,
  type: 'STREAMING',
  language: null,
  notes: null,
  isDisabled: false,
  color: null,
  icon: null,
  ...extra,
});

/** Un episodio tal como lo devuelve AniList (o ya normalizado: tienen la misma forma). */
function ep(id: number, mediaId: number, airedMsAgo: number, extra: Partial<AiringItem['media']> = {}): AiringItem {
  return {
    id,
    episode: id % 100,
    airingAt: sec(NOW - airedMsAgo),
    media: {
      id: mediaId,
      title: { romaji: `Anime ${mediaId}`, english: null, native: null, userPreferred: `Anime ${mediaId}` },
      format: 'TV',
      episodes: 12,
      isAdult: false,
      coverImage: { large: `https://s4.anilist.co/c${mediaId}.jpg`, color: null },
      siteUrl: `https://anilist.co/anime/${mediaId}`,
      mediaListEntry: null,
      externalLinks: [],
      ...extra,
    },
  };
}

const page = (items: AiringItem[], hasNextPage = false) => ok({ Page: { pageInfo: { hasNextPage }, airingSchedules: items } });

beforeEach(() => {
  resetAniListClientForTests();
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('currentMediaIds (solo "Viendo")', () => {
  const entry = (mediaId: unknown, status: string | null = 'RELEASING', endDate: unknown = null) => ({ mediaId, media: { status, endDate } });

  it('se queda con los que pueden tener episodios, sin repetir', () => {
    const ids = currentMediaIds(
      [
        entry(1),
        entry(2, 'NOT_YET_RELEASED'),
        entry(3, 'HIATUS'),
        entry(1),
        entry(4, 'CANCELLED'),
        entry(5, 'FINISHED', { year: 2020, month: 1, day: 1 }),
        // Terminó ayer (el final recién salió): todavía cuenta.
        entry(6, 'FINISHED', { year: 2026, month: 12, day: 9 }),
        // Terminado sin fecha: no se sabe, se incluye.
        entry(7, 'FINISHED', null),
        entry(8, null),
      ],
      NOW,
    );
    expect(ids).toEqual([1, 2, 3, 6, 7, 8]);
  });

  it('descarta entradas sin id válido', () => {
    expect(currentMediaIds([null, {}, entry('9'), entry(-1), entry(1.5), entry(10)], NOW)).toEqual([10]);
  });

  it('fetchCurrentMediaIds: UNA consulta liviana de la lista CURRENT de esa cuenta', async () => {
    fetchMock.mockImplementation(async () =>
      ok({ MediaListCollection: { lists: [{ entries: [entry(1), entry(4, 'CANCELLED')] }, null, { entries: [entry(2)] }] } }),
    );
    expect(await settle(fetchCurrentMediaIds(42, 'tok', { now: NOW }))).toEqual([1, 2]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = bodies()[0]!;
    expect(body.variables).toEqual({ userId: 42 });
    expect(body.query).toContain('status: CURRENT');
    expect(body.query).not.toMatch(/PAUSED|PLANNING|REPEATING|description/);
    expect((fetchMock.mock.calls[0]![1] as RequestInit).headers).toMatchObject({ Authorization: 'Bearer tok' });
  });
});

describe('fetchAiredPage (la consulta del chequeo)', () => {
  it('una consulta liviana, en segundos, con `now` incluido', async () => {
    fetchMock.mockImplementation(async () => page([ep(1, 7, 60_000)], true));
    const since = NOW - 30 * 60_000;
    const r = await settle(fetchAiredPage([7, 8], since, NOW, 'tok'));
    expect(r).toMatchObject({ truncated: true, items: [{ id: 1 }] });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = bodies()[0]!;
    expect(body.variables).toEqual({ from: sec(since), to: sec(NOW) + 1, mediaIds: [7, 8], page: 1, perPage: AIRED_PAGE_SIZE });
    expect(body.query).toContain('airingSchedules(airingAt_greater: $from, airingAt_lesser: $to, mediaId_in: $mediaIds, sort: TIME)');
    // Solo lo que usa el aviso: sin sinopsis, estudios, episodios de streaming ni estado de la lista.
    expect(body.query).not.toMatch(/description|studios|streamingEpisodes|mediaListEntry|bannerImage/);
  });

  it('portadas solo de AniList, links de Crunchyroll solo https, y descarta filas rotas', async () => {
    fetchMock.mockImplementation(async () =>
      page([
        ep(1, 7, 0, { coverImage: { large: 'https://evil.example/c.png', color: null }, externalLinks: [cr('javascript:alert(1)'), cr('https://www.crunchyroll.com/series/X')] }),
        { id: 2, episode: 1, airingAt: sec(NOW), media: null } as unknown as AiringItem,
      ]),
    );
    const { items } = await settle(fetchAiredPage([7], NOW - 1000, NOW));
    expect(items).toHaveLength(1);
    expect(items[0]!.media.coverImage).toEqual({ large: null, color: null });
    expect(items[0]!.media.externalLinks.map((l) => l.url)).toEqual(['https://www.crunchyroll.com/series/X']);
  });

  it('sin animes o sin tiempo transcurrido no consulta', async () => {
    expect(await fetchAiredPage([], 0, NOW)).toEqual({ items: [], truncated: false });
    expect(await fetchAiredPage([1], NOW, NOW)).toEqual({ items: [], truncated: false });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('pasa por la cola de AniList: se cancela con la sesión', async () => {
    fetchMock.mockImplementation(async () => page([]));
    const first = fetchAiredPage([1], NOW - 1000, NOW, 'tok');
    const second = fetchAiredPage([1], NOW - 1000, NOW, 'tok').catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(0);
    abortAniListRequests('tok');
    await vi.runAllTimersAsync();
    await first.catch(() => undefined);
    expect(isAniListAbort(await second)).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('airedCheckWindow y airedCheckedUntil', () => {
  it('desde el último chequeo, nunca más de 3 días atrás', () => {
    expect(airedCheckWindow(NOW - 30 * 60_000, NOW)).toEqual({ since: NOW - 30 * 60_000, now: NOW });
    expect(airedCheckWindow(NOW - 10 * DAY, NOW)).toEqual({ since: NOW - 3 * DAY, now: NOW });
    expect(airedCheckWindow(null, NOW)).toEqual({ since: NOW - 3 * DAY, now: NOW });
    expect(airedCheckWindow(Number.NaN, NOW)).toEqual({ since: NOW - 3 * DAY, now: NOW });
  });

  it('sin tiempo transcurrido (o con el reloj atrasado) no hay nada que consultar', () => {
    expect(airedCheckWindow(NOW, NOW)).toBeNull();
    expect(airedCheckWindow(NOW + DAY, NOW)).toBeNull();
  });

  it('si la consulta vino cortada sigue desde el último episodio leído', () => {
    const window = { since: NOW - DAY, now: NOW };
    const items = [ep(1, 1, 20 * 3_600_000), ep(2, 1, 10 * 3_600_000)];
    expect(airedCheckedUntil(window, items, false)).toBe(NOW);
    expect(airedCheckedUntil(window, items, true)).toBe((items[1]!.airingAt - 1) * 1000);
    expect(airedCheckedUntil(window, [], true)).toBe(NOW);
    // Sin avance posible (todo a la misma hora que `since`): no se queda trabado.
    expect(airedCheckedUntil({ since: NOW - 1000, now: NOW }, [ep(3, 1, 1000)], true)).toBe(NOW);
  });
});

describe('checkAiredEpisodes (el chequeo completo)', () => {
  const state = (lastCheckedAt: number | null, notified: { id: number; at: number }[] = []) => ({ lastCheckedAt, notified });

  it('avisa lo nuevo, sin repetir lo ya avisado, y guarda el estado', async () => {
    fetchMock.mockImplementation(async () => page([ep(10, 1, 20 * 60_000), ep(11, 2, 10 * 60_000), ep(10, 1, 20 * 60_000)]));
    const r = await settle(checkAiredEpisodes([1, 2], state(NOW - 30 * 60_000, [{ id: 11, at: NOW - DAY }]), 'tok', { now: NOW }));
    expect(r.queried).toBe(true);
    expect(r.notification).toMatchObject({ kind: 'episodes', items: [{ id: 10 }] });
    expect(r.state.lastCheckedAt).toBe(NOW);
    expect(r.state.notified).toEqual([
      { id: 11, at: NOW - DAY },
      { id: 10, at: NOW },
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('con más de 3 nuevos, un solo aviso de resumen', async () => {
    fetchMock.mockImplementation(async () =>
      page([ep(1, 1, 5 * 3_600_000), ep(2, 1, 4 * 3_600_000), ep(3, 2, 3 * 3_600_000), ep(4, 3, 2 * 3_600_000)]),
    );
    const r = await settle(checkAiredEpisodes([1, 2, 3], state(NOW - 6 * 3_600_000), 'tok', { now: NOW }));
    expect(r.notification).toMatchObject({ kind: 'summary', episodes: 4, animes: 3 });
    expect(r.state.notified.map((e) => e.id)).toEqual([1, 2, 3, 4]);
  });

  it('nunca avisa episodios de más de 3 días, aunque el último chequeo sea viejo', async () => {
    fetchMock.mockImplementation(async () => page([ep(1, 1, 3 * DAY + 60_000), ep(2, 1, DAY)]));
    const r = await settle(checkAiredEpisodes([1], state(NOW - 10 * DAY), 'tok', { now: NOW }));
    expect(bodies()[0]!.variables.from).toBe(sec(NOW - 3 * DAY));
    expect(r.notification).toMatchObject({ kind: 'episodes', items: [{ id: 2 }] });
  });

  it('sin animes o sin tiempo transcurrido no consulta y avanza el reloj', async () => {
    const old = [{ id: 1, at: NOW - 40 * DAY }, { id: 2, at: NOW - DAY }];
    const r = await checkAiredEpisodes([], state(NOW - 60_000, old), 'tok', { now: NOW });
    expect(r).toEqual({ notification: null, state: { lastCheckedAt: NOW, notified: [{ id: 2, at: NOW - DAY }] }, queried: false });
    expect((await checkAiredEpisodes([1], state(NOW + DAY), 'tok', { now: NOW })).state.lastCheckedAt).toBe(NOW);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('si la consulta viene cortada, el próximo chequeo sigue desde ahí', async () => {
    const first = [ep(1, 1, 2 * 3_600_000), ep(2, 1, 3_600_000)];
    fetchMock.mockImplementation(async () => page(first, true));
    const r = await settle(checkAiredEpisodes([1], state(NOW - 3 * 3_600_000), 'tok', { now: NOW }));
    expect(r.state.lastCheckedAt).toBe((first[1]!.airingAt - 1) * 1000);
  });

  it('si AniList falla, lanza y el estado anterior sigue valiendo', async () => {
    fetchMock.mockImplementation(async () => new Response('{"errors":[{"message":"Invalid token"}]}', { status: 401 }));
    const failed = checkAiredEpisodes([1], state(NOW - 60_000), 'tok', { now: NOW }).catch((e: unknown) => e);
    await vi.runAllTimersAsync();
    expect(await failed).toMatchObject({ status: 401, code: 'auth' });
  });
});

describe('parseAiredState', () => {
  it('valida lo guardado', () => {
    expect(parseAiredState(undefined)).toEqual({ lastCheckedAt: null, notified: [] });
    expect(parseAiredState({ lastCheckedAt: 'x', notified: 'y' })).toEqual({ lastCheckedAt: null, notified: [] });
    expect(
      parseAiredState({ lastCheckedAt: NOW, notified: [{ id: 1, at: NOW }, { id: '2', at: NOW }, null, { id: 3, at: Infinity }, { id: 4, at: NOW, x: 1 }] }),
    ).toEqual({ lastCheckedAt: NOW, notified: [{ id: 1, at: NOW }, { id: 4, at: NOW }] });
  });
});

describe('textos del aviso', () => {
  it('un episodio: "Salió el ep N de …", "Salió en Japón" y "Ver en Crunchyroll" si hay link', () => {
    const item = ep(107, 5, 0, { externalLinks: [cr('https://www.crunchyroll.com/series/GG5H5XQ7D/dandadan')] });
    item.media.title = { romaji: 'Dandadan', english: null, native: null, userPreferred: 'Dandadan' };
    expect(describeAiredEpisode(item)).toEqual({
      title: 'Salió el ep 7 de Dandadan',
      message: 'Salió en Japón.',
      animeId: 5,
      cover: 'https://s4.anilist.co/c5.jpg',
      crunchyrollUrl: 'https://www.crunchyroll.com/series/GG5H5XQ7D/dandadan',
      scheduleIds: [107],
    });
  });

  it('acorta títulos largos', () => {
    const item = ep(1, 1, 0);
    item.media.title = { romaji: 'x'.repeat(200), english: null, native: null, userPreferred: null };
    expect(describeAiredEpisode(item).title.length).toBeLessThanOrEqual('Salió el ep 1 de '.length + 60);
  });

  it('uno por episodio, o un solo resumen con la ráfaga', () => {
    expect(describeAiredNotification(null)).toEqual([]);
    const items = [ep(1, 1, 0), ep(2, 2, 0)];
    expect(describeAiredNotification({ kind: 'episodes', items }).map((m) => m.title)).toEqual([
      'Salió el ep 1 de Anime 1',
      'Salió el ep 2 de Anime 2',
    ]);

    const burst = [ep(1, 1, 0), ep(2, 1, 0), ep(3, 2, 0), ep(4, 3, 0), ep(5, 4, 0), ep(6, 5, 0), ep(7, 5, 0), ep(8, 1, 0)];
    const [summary, ...rest] = describeAiredNotification({ kind: 'summary', episodes: 8, animes: 5, items: burst });
    expect(rest).toEqual([]);
    expect(summary).toMatchObject({
      title: 'Salieron 8 episodios de 5 animes',
      message: 'Anime 1, Anime 2 y 3 más. Salieron en Japón.',
      animeId: null,
      cover: null,
      crunchyrollUrl: null,
      scheduleIds: [1, 2, 3, 4, 5, 6, 7, 8],
    });
  });

  it('un resumen de un solo anime abre su ficha', () => {
    const items = [ep(1, 9, 0), ep(2, 9, 0), ep(3, 9, 0), ep(4, 9, 0)];
    expect(describeAiredNotification({ kind: 'summary', episodes: 4, animes: 1, items })[0]).toMatchObject({
      title: 'Salieron 4 episodios de 1 anime',
      message: 'Anime 9. Salieron en Japón.',
      animeId: 9,
    });
    const two = [ep(1, 1, 0), ep(2, 1, 0), ep(3, 2, 0), ep(4, 2, 0)];
    expect(describeAiredNotification({ kind: 'summary', episodes: 4, animes: 2, items: two })[0]!.message).toBe('Anime 1 y Anime 2. Salieron en Japón.');
  });

  it('la portada solo pasa si es una imagen https de AniList (sin depender de quien llama)', () => {
    for (const bad of ['http://s4.anilist.co/c.jpg', 'https://evil.example/c.jpg', 'https://u:p@s4.anilist.co/c.jpg', 'https://s4.anilist.co:8443/c.jpg', 'javascript:alert(1)']) {
      const item = ep(1, 1, 0);
      item.media.coverImage = { large: bad, color: null } as typeof item.media.coverImage;
      expect(describeAiredEpisode(item).cover).toBeNull();
      const items = [item, ep(2, 1, 0), ep(3, 1, 0), ep(4, 1, 0)];
      expect(describeAiredNotification({ kind: 'summary', episodes: 4, animes: 1, items })[0]!.cover).toBeNull();
    }
  });

  it('safeCrunchyrollUrl: https de Crunchyroll sin puerto ni credenciales', () => {
    expect(safeCrunchyrollUrl('https://www.crunchyroll.com/series/A')).toBe('https://www.crunchyroll.com/series/A');
    expect(safeCrunchyrollUrl('https://crunchyroll.com/x')).toBe('https://crunchyroll.com/x');
    for (const bad of [
      'http://www.crunchyroll.com/x',
      'https://www.crunchyroll.com:8443/x',
      'https://user@www.crunchyroll.com/x',
      'https://:pw@www.crunchyroll.com/x',
      'https://crunchyroll.com.evil.example/x',
      'https://evilcrunchyroll.com/x',
      'nada',
      42,
      null,
    ]) {
      expect(safeCrunchyrollUrl(bad)).toBeNull();
    }
  });

  it('crunchyrollLink: solo https de Crunchyroll y activo', () => {
    expect(crunchyrollLink(null)).toBeNull();
    expect(crunchyrollLink([cr('http://www.crunchyroll.com/x')])).toBeNull();
    expect(crunchyrollLink([cr('https://crunchyroll.com.evil.example/x')])).toBeNull();
    expect(crunchyrollLink([cr('https://user:pw@www.crunchyroll.com/x')])).toBeNull();
    expect(crunchyrollLink([cr('https://www.crunchyroll.com:8443/x')])).toBeNull();
    expect(crunchyrollLink([cr('https://www.crunchyroll.com/x', { isDisabled: true })])).toBeNull();
    expect(crunchyrollLink([{ ...cr('https://www.netflix.com/x'), site: 'Netflix' }])).toBeNull();
    expect(crunchyrollLink([cr('nada'), cr('https://www.crunchyroll.com/series/A')])).toBe('https://www.crunchyroll.com/series/A');
  });
});
