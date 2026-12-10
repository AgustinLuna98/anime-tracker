import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { resetAniListClientForTests } from '@anime-tracker/core';
import {
  AIRING_ALARM,
  checkNewEpisodes,
  ensureAiringAlarm,
  notificationTarget,
  onNotificationButton,
  onNotificationClicked,
  resetAiringForTests,
} from '../lib/airing-notify.ts';
import { handleMessage, REJECTED } from '../lib/background-handler.ts';
import { endSession, resetSessionForTests } from '../lib/session.ts';
import * as storage from '../lib/storage.ts';

/*
 * Fase 7: avisos de episodios nuevos. AniList se simula con `fetch` (la extensión usa la
 * cola real de core) y el navegador con fakeBrowser.
 */

const APP = 'https://agustinluna98.github.io/anime-tracker/';
const ctx = { runtimeId: 'ext-id', popupUrl: 'chrome-extension://ext-id/popup.html' };
const popup = { id: 'ext-id', url: 'chrome-extension://ext-id/popup.html' };
const app = { id: 'ext-id', url: APP, frameId: 0, tab: { id: 1 } };
const crunchyroll = { id: 'ext-id', url: 'https://www.crunchyroll.com/watch/G1/x', frameId: 0, tab: { id: 2 } };

const MIN = 60_000;
const HOUR = 60 * MIN;
const NOW = Date.parse('2026-12-10T12:00:00Z');
const sec = (ms: number) => Math.floor(ms / 1000);

const CR_URL = 'https://www.crunchyroll.com/series/GG5H5XQ7D/dandadan';
function ep(id: number, mediaId: number, airedMsAgo: number, at = NOW) {
  return {
    id,
    episode: id % 100,
    airingAt: sec(at - airedMsAgo),
    media: {
      id: mediaId,
      title: { romaji: `Anime ${mediaId}`, english: null, native: null, userPreferred: `Anime ${mediaId}` },
      format: 'TV',
      episodes: 12,
      isAdult: false,
      coverImage: { large: `https://s4.anilist.co/c${mediaId}.jpg`, color: null },
      siteUrl: `https://anilist.co/anime/${mediaId}`,
      externalLinks:
        mediaId === 5
          ? [{ site: 'Crunchyroll', url: CR_URL, type: 'STREAMING', language: null, notes: null, isDisabled: false, color: null, icon: null }]
          : [],
    },
  };
}

const json = (data: unknown, status = 200) => new Response(JSON.stringify(status === 200 ? { data } : data), { status });
let fetchMock: ReturnType<typeof vi.fn>;
let currentList: number[];
let aired: ReturnType<typeof ep>[];
const calls = (name: string) => fetchMock.mock.calls.filter((c) => String((c[1] as RequestInit).body).includes(name));
const variables = (name: string) => calls(name).map((c) => JSON.parse(String((c[1] as RequestInit).body)).variables);

let created: { id: string; options: Record<string, unknown> }[];

async function settle<T>(p: Promise<T>): Promise<T> {
  await vi.runAllTimersAsync();
  return p;
}

async function login(viewerId = 1, token = 'tok-1') {
  await storage.setAuth({ token, expiresAt: Date.now() + 24 * HOUR, viewer: { id: viewerId, name: 'Yo', avatar: null }, sessionId: 'sess_aaaaaaaa' });
}

beforeEach(() => {
  fakeBrowser.reset();
  resetSessionForTests();
  resetAniListClientForTests();
  resetAiringForTests();
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  currentList = [5, 6];
  aired = [];
  fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
    const body = String(init.body);
    if (body.includes('CurrentList')) {
      return json({ MediaListCollection: { lists: [{ entries: currentList.map((mediaId) => ({ mediaId, media: { status: 'RELEASING', endDate: null } })) }] } });
    }
    if (body.includes('AiredSince')) return json({ Page: { pageInfo: { hasNextPage: false }, airingSchedules: aired } });
    return json({ errors: [{ message: 'consulta inesperada' }] }, 400);
  });
  vi.stubGlobal('fetch', fetchMock);
  created = [];
  vi.spyOn(fakeBrowser.notifications, 'create').mockImplementation((async (id: string, options: Record<string, unknown>) => {
    created.push({ id, options });
    return id;
  }) as never);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('alarma', () => {
  it('se crea cada 30 minutos y no se reprograma si ya existe', async () => {
    await ensureAiringAlarm();
    const first = await fakeBrowser.alarms.get(AIRING_ALARM);
    expect(first).toMatchObject({ name: 'airing', periodInMinutes: 30 });
    vi.setSystemTime(NOW + 10 * MIN);
    await ensureAiringAlarm();
    expect((await fakeBrowser.alarms.get(AIRING_ALARM))!.scheduledTime).toBe(first!.scheduledTime);
  });
});

describe('chequeo', () => {
  it('sin sesión no consulta ni avisa', async () => {
    expect(await checkNewEpisodes(NOW)).toEqual({ outcome: 'no-session', shown: 0 });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(created).toEqual([]);
  });

  it('el primer chequeo empieza desde ahora, sin avisar lo viejo ni consultar', async () => {
    await login();
    aired = [ep(1, 5, HOUR)];
    expect(await checkNewEpisodes(NOW)).toEqual({ outcome: 'started', shown: 0 });
    expect((await storage.getAiring(1)).lastCheckedAt).toBe(NOW);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('avisa un episodio nuevo de "Viendo" con su portada y "Ver en Crunchyroll", y no lo repite', async () => {
    await login();
    await storage.setAiring(1, { ...(await storage.getAiring(1)), lastCheckedAt: NOW - 30 * MIN });
    aired = [ep(107, 5, 10 * MIN)];

    expect(await settle(checkNewEpisodes(NOW))).toEqual({ outcome: 'checked', shown: 1 });
    expect(created).toEqual([
      {
        id: 'airing:1:5:107',
        options: {
          type: 'basic',
          title: 'Salió el ep 7 de Anime 5',
          message: 'Salió en Japón.',
          contextMessage: 'Anime Tracker',
          iconUrl: 'https://s4.anilist.co/c5.jpg',
          buttons: [{ title: 'Ver en Crunchyroll' }],
        },
      },
    ]);
    // UNA consulta de la lista CURRENT y UNA de emisiones, con la cuenta y el rango.
    expect(variables('CurrentList')).toEqual([{ userId: 1 }]);
    expect(variables('AiredSince')).toEqual([{ from: sec(NOW - 30 * MIN), to: sec(NOW) + 1, mediaIds: [5, 6], page: 1, perPage: 50 }]);
    const saved = await storage.getAiring(1);
    expect(saved).toMatchObject({ lastCheckedAt: NOW, currentIds: [5, 6], currentAt: NOW, notified: [{ id: 107, at: NOW }] });

    // 30 minutos después AniList devuelve lo mismo (p. ej. emitido justo en el borde): no se repite,
    // y la lista "Viendo" no se vuelve a pedir hasta dentro de 6 h.
    vi.setSystemTime(NOW + 30 * MIN);
    expect(await settle(checkNewEpisodes(NOW + 30 * MIN))).toEqual({ outcome: 'checked', shown: 0 });
    expect(created).toHaveLength(1);
    expect(calls('CurrentList')).toHaveLength(1);
    expect(calls('AiredSince')).toHaveLength(2);
  });

  it('la lista "Viendo" se refresca cada 6 horas', async () => {
    await login();
    await storage.setAiring(1, { currentIds: [5], currentAt: NOW - 6 * HOUR, lastCheckedAt: NOW - 30 * MIN, notified: [] });
    currentList = [9];
    await settle(checkNewEpisodes(NOW));
    expect(calls('CurrentList')).toHaveLength(1);
    expect(variables('AiredSince')[0].mediaIds).toEqual([9]);
  });

  it('con más de 3 nuevos, una sola notificación de resumen que abre la app', async () => {
    await login();
    await storage.setAiring(1, { currentIds: [5, 6, 7], currentAt: NOW, lastCheckedAt: NOW - 8 * HOUR, notified: [] });
    aired = [ep(1, 5, 7 * HOUR), ep(2, 6, 6 * HOUR), ep(3, 6, 5 * HOUR), ep(4, 7, 4 * HOUR), ep(5, 7, 3 * HOUR)];
    expect(await settle(checkNewEpisodes(NOW))).toEqual({ outcome: 'checked', shown: 1 });
    expect(created).toHaveLength(1);
    expect(created[0]!.id).toBe('airing:1:0:1');
    expect(created[0]!.options).toMatchObject({
      title: 'Salieron 5 episodios de 3 animes',
      message: 'Anime 5, Anime 6 y Anime 7. Salieron en Japón.',
      iconUrl: 'chrome-extension://test-extension-id/icon/128.png'.replace('test-extension-id', fakeBrowser.runtime.id),
    });
    expect(created[0]!.options.buttons).toBeUndefined();
    expect((await storage.getAiring(1)).notified.map((e) => e.id)).toEqual([1, 2, 3, 4, 5]);
  });

  it('nunca avisa episodios de más de 3 días (p. ej. después de una semana sin abrir el navegador)', async () => {
    await login();
    await storage.setAiring(1, { currentIds: [5], currentAt: NOW, lastCheckedAt: NOW - 7 * 24 * HOUR, notified: [] });
    aired = [ep(1, 5, 3 * 24 * HOUR + MIN), ep(2, 5, 2 * 24 * HOUR)];
    expect(await settle(checkNewEpisodes(NOW))).toEqual({ outcome: 'checked', shown: 1 });
    expect(variables('AiredSince')[0].from).toBe(sec(NOW - 3 * 24 * HOUR));
    expect(created.map((c) => c.id)).toEqual(['airing:1:5:2']);
  });

  it('si el navegador no carga la portada, avisa igual con el ícono', async () => {
    await login();
    await storage.setAiring(1, { currentIds: [6], currentAt: NOW, lastCheckedAt: NOW - 30 * MIN, notified: [] });
    aired = [ep(3, 6, MIN)];
    vi.mocked(fakeBrowser.notifications.create).mockImplementationOnce((async () => {
      throw new Error('Unable to download all specified images.');
    }) as never);
    expect(await settle(checkNewEpisodes(NOW))).toEqual({ outcome: 'checked', shown: 1 });
    expect(created).toHaveLength(1);
    expect(created[0]!.options.iconUrl).toMatch(/\/icon\/128\.png$/);
  });

  it('con los avisos apagados no consulta ni avisa', async () => {
    await login();
    await storage.setAiring(1, { currentIds: [5], currentAt: NOW, lastCheckedAt: NOW - 30 * MIN, notified: [] });
    await storage.setAiringOn(1, false);
    aired = [ep(1, 5, MIN)];
    expect(await checkNewEpisodes(NOW)).toEqual({ outcome: 'off', shown: 0 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('token vencido (401): cierra la sesión y no pierde el punto de partida', async () => {
    await login();
    const before = { currentIds: [5], currentAt: NOW, lastCheckedAt: NOW - 30 * MIN, notified: [{ id: 9, at: NOW - HOUR }] };
    await storage.setAiring(1, before);
    fetchMock.mockImplementation(async () => json({ errors: [{ message: 'Invalid token', status: 401 }] }, 401));
    expect(await settle(checkNewEpisodes(NOW))).toEqual({ outcome: 'error', shown: 0 });
    expect(await storage.getAuth()).toBeNull();
    expect(await storage.getAiring(1)).toEqual(before);
    expect(created).toEqual([]);
  });

  it('AniList no responde: no avisa y el próximo chequeo retoma desde el mismo punto', async () => {
    await login();
    const before = { currentIds: [5], currentAt: NOW, lastCheckedAt: NOW - 30 * MIN, notified: [] };
    await storage.setAiring(1, before);
    fetchMock.mockImplementation(async () => json({ errors: [{ message: 'caído' }] }, 500));
    expect(await settle(checkNewEpisodes(NOW))).toEqual({ outcome: 'error', shown: 0 });
    expect(await storage.getAuth()).not.toBeNull();
    expect(await storage.getAiring(1)).toEqual(before);
  });

  it('si desconectás en medio del chequeo, no guarda ni avisa', async () => {
    await login();
    const before = { currentIds: [5], currentAt: NOW, lastCheckedAt: NOW - 30 * MIN, notified: [] };
    await storage.setAiring(1, before);
    aired = [ep(1, 5, MIN)];
    let reached!: () => void;
    const inFlight = new Promise<void>((r) => (reached = r));
    fetchMock.mockImplementation(async (_url: string, init: RequestInit) => {
      reached();
      // Espera hasta que se cancele (como una red lenta).
      return new Promise<Response>((_, reject) => init.signal?.addEventListener('abort', () => reject(new DOMException('abort', 'AbortError'))));
    });
    const check = checkNewEpisodes(NOW);
    await vi.advanceTimersByTimeAsync(0);
    await inFlight;
    await endSession('disconnect');
    expect(await settle(check)).toEqual({ outcome: 'session-changed', shown: 0 });
    expect(await storage.getAiring(1)).toEqual(before);
    expect(created).toEqual([]);
  });

  it('cada cuenta tiene su propio estado', async () => {
    await login(1, 'tok-1');
    await storage.setAiring(1, { currentIds: [5], currentAt: NOW, lastCheckedAt: NOW - 30 * MIN, notified: [{ id: 1, at: NOW }] });
    await storage.setAiringOn(1, false);
    await login(2, 'tok-2');
    expect(await storage.isAiringOn(2)).toBe(true);
    expect(await checkNewEpisodes(NOW)).toEqual({ outcome: 'started', shown: 0 });
    expect((await storage.getAiring(2)).notified).toEqual([]);
  });
});

describe('clic en el aviso', () => {
  it('abre la ficha del anime en la app (#/anime/{id}), o la app en un resumen', async () => {
    const create = vi.spyOn(fakeBrowser.tabs, 'create');
    expect(notificationTarget('airing:1:5:107')).toBe(`${APP}#/anime/5`);
    expect(notificationTarget('airing:1:0:1')).toBe(APP);
    expect(notificationTarget('otra-cosa')).toBeNull();
    expect(notificationTarget('airing:1:javascript:1')).toBeNull();
    // Un id fuera de rango no es un anime: ni #/anime/1e+20 ni redondeos.
    expect(notificationTarget('airing:1:99999999999999999999:1')).toBeNull();
    expect(notificationTarget(`airing:1:${Number.MAX_SAFE_INTEGER + 1}:1`)).toBeNull();
    expect(notificationTarget(`airing:1:${Number.MAX_SAFE_INTEGER}:1`)).toBe(`${APP}#/anime/${Number.MAX_SAFE_INTEGER}`);
    await onNotificationClicked('airing:1:5:107');
    await onNotificationClicked('otra-cosa');
    expect(create.mock.calls.map((c) => c[0])).toEqual([{ url: `${APP}#/anime/5` }]);
  });

  it('"Ver en Crunchyroll" abre el link guardado de ese aviso', async () => {
    await login();
    await storage.setAiring(1, { currentIds: [5], currentAt: NOW, lastCheckedAt: NOW - 30 * MIN, notified: [] });
    aired = [ep(107, 5, MIN)];
    await settle(checkNewEpisodes(NOW));
    const create = vi.spyOn(fakeBrowser.tabs, 'create');
    await onNotificationButton('airing:1:5:107', 0);
    expect(create.mock.calls.map((c) => c[0])).toEqual([{ url: CR_URL }]);
    // Una vez usado se olvida; otros ids o botones no abren nada.
    await onNotificationButton('airing:1:5:107', 0);
    await onNotificationButton('airing:1:5:108', 0);
    expect(create).toHaveBeenCalledTimes(1);
  });

  it.each(['expired', 'app-logout', 'disconnect'] as const)('al cerrar la sesión (%s) se borran los links guardados', async (reason) => {
    await login();
    await storage.setAiring(1, { currentIds: [5], currentAt: NOW, lastCheckedAt: NOW - 30 * MIN, notified: [] });
    aired = [ep(107, 5, MIN)];
    await settle(checkNewEpisodes(NOW));
    expect(await fakeBrowser.storage.session.get('airingLinks')).toEqual({ airingLinks: { 'airing:1:5:107': CR_URL } });
    expect(await endSession(reason)).toBe(true);
    expect(await fakeBrowser.storage.session.get('airingLinks')).toEqual({});
    const create = vi.spyOn(fakeBrowser.tabs, 'create');
    await onNotificationButton('airing:1:5:107', 0);
    expect(create).not.toHaveBeenCalled();
  });

  it('una desconexión sin sesión guardada también borra los links', async () => {
    await fakeBrowser.storage.session.set({ airingLinks: { 'airing:1:5:107': CR_URL } });
    await endSession('disconnect');
    expect(await fakeBrowser.storage.session.get('airingLinks')).toEqual({});
  });

  it('"Ver en Crunchyroll" no abre links guardados con puerto, credenciales u otro dominio', async () => {
    const create = vi.spyOn(fakeBrowser.tabs, 'create');
    const bad = [
      'https://www.crunchyroll.com:8443/x',
      'https://user:pw@www.crunchyroll.com/x',
      'https://user@www.crunchyroll.com/x',
      'http://www.crunchyroll.com/x',
      'https://crunchyroll.com.evil.example/x',
      'javascript:alert(1)',
    ];
    await fakeBrowser.storage.session.set({ airingLinks: Object.fromEntries(bad.map((url, i) => [`airing:1:5:${i}`, url])) });
    for (let i = 0; i < bad.length; i++) await onNotificationButton(`airing:1:5:${i}`, 0);
    expect(create).not.toHaveBeenCalled();
  });

  it('una portada que no es de AniList no se usa: va el ícono', async () => {
    await login();
    await storage.setAiring(1, { currentIds: [6], currentAt: NOW, lastCheckedAt: NOW - 30 * MIN, notified: [] });
    const item = ep(3, 6, MIN);
    item.media.coverImage = { large: 'https://evil.example/c.jpg', color: null };
    aired = [item];
    expect(await settle(checkNewEpisodes(NOW))).toEqual({ outcome: 'checked', shown: 1 });
    expect(created[0]!.options.iconUrl).toMatch(/\/icon\/128\.png$/);
  });
});

describe('interruptor del popup', () => {
  it('lo apaga y lo prende; al prenderlo empieza desde ahora', async () => {
    await login();
    expect(await handleMessage({ type: 'get-status' }, popup, ctx)).toMatchObject({ airing: { enabled: true } });
    expect(await handleMessage({ type: 'set-airing', enabled: false }, popup, ctx)).toEqual({ ok: true });
    expect(await handleMessage({ type: 'get-status' }, popup, ctx)).toMatchObject({ airing: { enabled: false } });

    vi.setSystemTime(NOW + 5 * HOUR);
    expect(await handleMessage({ type: 'set-airing', enabled: true }, popup, ctx)).toEqual({ ok: true });
    expect(await storage.isAiringOn(1)).toBe(true);
    expect((await storage.getAiring(1)).lastCheckedAt).toBe(NOW + 5 * HOUR);
  });

  it('sin sesión el estado lo dice y no se puede cambiar', async () => {
    expect(await handleMessage({ type: 'get-status' }, popup, ctx)).toMatchObject({ viewer: null, airing: null });
    expect(await handleMessage({ type: 'set-airing', enabled: true }, popup, ctx)).toMatchObject({ ok: false });
  });

  it('solo el popup lo puede cambiar, y con un valor válido', async () => {
    await login();
    expect(await handleMessage({ type: 'set-airing', enabled: false }, app, ctx)).toEqual(REJECTED);
    expect(await handleMessage({ type: 'set-airing', enabled: false }, crunchyroll, ctx)).toEqual(REJECTED);
    expect(await handleMessage({ type: 'set-airing', enabled: 'no' }, popup, ctx)).toEqual(REJECTED);
    expect(await storage.isAiringOn(1)).toBe(true);
  });
});
