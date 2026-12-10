import {
  AIRING_CHECK_MINUTES,
  checkAiredEpisodes,
  CURRENT_REFRESH_MS,
  describeAiredNotification,
  fetchCurrentMediaIds,
  onRateLimitPause,
  type AiredMessage,
} from '@anime-tracker/core';
import { APP_URL } from './config.ts';
import { onAniListError, stillActive } from './session.ts';
import { getAiring, getAuth, isAiringOn, setAiring, withLock } from './storage.ts';

/*
 * Fase 7: avisos de episodios nuevos (spec §1 B). Cada 30 minutos, con sesión y los avisos
 * prendidos, se revisa la lista "Viendo" de la cuenta conectada. La decisión de qué es nuevo
 * vive en core (`checkAiredEpisodes`), igual que para la campanita de la app; acá solo se
 * guarda el estado por cuenta y se muestran las notificaciones del navegador.
 * Todo pasa por la cola de AniList de core (límite, pausas por 429 y cancelación al cerrar sesión).
 */

export const AIRING_ALARM = 'airing';
const NOTIFICATION_PREFIX = 'airing:';
/** Links de "Ver en Crunchyroll" de los avisos visibles (storage.session, solo de confianza). */
const LINKS_KEY = 'airingLinks';
const MAX_LINKS = 20;

/** Hasta cuándo AniList pidió una pausa (429): antes no se chequea. */
let anilistPauseUntil = 0;
onRateLimitPause((pause) => {
  anilistPauseUntil = pause?.until ?? 0;
});

/** Solo para tests. */
export function resetAiringForTests(): void {
  anilistPauseUntil = 0;
}

/**
 * Crea la alarma si no existe (el navegador puede borrarla al reiniciarse). No la recrea si
 * ya está, para no correr el próximo chequeo cada vez que se despierta el proceso de fondo.
 */
export async function ensureAiringAlarm(): Promise<void> {
  const existing = await browser.alarms.get(AIRING_ALARM);
  if (existing?.periodInMinutes === AIRING_CHECK_MINUTES) return;
  await browser.alarms.create(AIRING_ALARM, { delayInMinutes: 1, periodInMinutes: AIRING_CHECK_MINUTES });
}

export type AiringOutcome =
  /** Sin sesión de AniList en la extensión: no se avisa. */
  | 'no-session'
  /** Apagaste los avisos. */
  | 'off'
  /** AniList pidió esperar. */
  | 'paused'
  /** Primer chequeo de la cuenta: empieza desde ahora, sin avisar lo viejo. */
  | 'started'
  | 'checked'
  /** La sesión cambió o se cerró en el medio: no se guarda ni se avisa nada. */
  | 'session-changed'
  | 'error';

/** Un chequeo. Lo dispara la alarma; nunca lanza. */
export async function checkNewEpisodes(now: number = Date.now()): Promise<{ outcome: AiringOutcome; shown: number }> {
  const auth = await getAuth();
  if (!auth) return { outcome: 'no-session', shown: 0 };
  const viewerId = auth.viewer.id;
  return withLock(`airing:${viewerId}`, async () => {
    if (!(await stillActive(auth))) return { outcome: 'session-changed', shown: 0 };
    if (!(await isAiringOn(viewerId))) return { outcome: 'off', shown: 0 };
    if (anilistPauseUntil > now) return { outcome: 'paused', shown: 0 };
    let airing = await getAiring(viewerId);
    if (airing.lastCheckedAt === null) {
      await setAiring(viewerId, { ...airing, lastCheckedAt: now });
      return { outcome: 'started', shown: 0 };
    }
    try {
      // La lista "Viendo" se vuelve a leer cada 6 h (o si el reloj se atrasó).
      if (airing.currentAt === 0 || now - airing.currentAt >= CURRENT_REFRESH_MS || now < airing.currentAt) {
        const currentIds = await fetchCurrentMediaIds(viewerId, auth.token, { now });
        if (!(await stillActive(auth))) return { outcome: 'session-changed', shown: 0 };
        airing = { ...airing, currentIds, currentAt: now };
        await setAiring(viewerId, airing);
      }
      const result = await checkAiredEpisodes(airing.currentIds, airing, auth.token, { now });
      if (!(await stillActive(auth))) return { outcome: 'session-changed', shown: 0 };
      // Primero se anota lo avisado: un error al mostrar nunca repite avisos.
      await setAiring(viewerId, { ...airing, ...result.state });
      // Si los apagaste mientras tanto, no se muestran.
      if (!(await isAiringOn(viewerId))) return { outcome: 'off', shown: 0 };
      const messages = describeAiredNotification(result.notification);
      for (const message of messages) await showNotification(viewerId, message);
      return { outcome: 'checked', shown: messages.length };
    } catch (err) {
      // Se cerró sesión en el medio (la consulta se canceló): no es un error.
      if (!(await stillActive(auth))) return { outcome: 'session-changed', shown: 0 };
      // Token vencido (401): se cierra la sesión como en el resto de la extensión. Lo demás
      // (red, 429) se reintenta en el próximo chequeo desde el mismo punto.
      await onAniListError(err, auth).catch(() => undefined);
      return { outcome: 'error', shown: 0 };
    }
  });
}

// ---------------------------------------------------------------- notificaciones

/** Id de la notificación: lleva el anime a abrir (0 = la app). */
export function notificationId(viewerId: number, message: AiredMessage): string {
  return `${NOTIFICATION_PREFIX}${viewerId}:${message.animeId ?? 0}:${message.scheduleIds[0] ?? 0}`;
}

/** Adónde lleva el clic: la ficha del anime en la app, o la app. null = no es un aviso nuestro. */
export function notificationTarget(id: string): string | null {
  const match = /^airing:\d+:(\d+):\d+$/.exec(id);
  if (!match) return null;
  const animeId = Number(match[1]);
  return animeId > 0 ? `${APP_URL}#/anime/${animeId}` : APP_URL;
}

async function readLinks(): Promise<Record<string, string>> {
  const { [LINKS_KEY]: links } = (await browser.storage.session.get(LINKS_KEY)) as Record<string, unknown>;
  return links && typeof links === 'object' ? (links as Record<string, string>) : {};
}

async function saveLink(id: string, url: string | null): Promise<void> {
  const links = await readLinks();
  delete links[id];
  if (url) links[id] = url;
  await browser.storage.session.set({ [LINKS_KEY]: Object.fromEntries(Object.entries(links).slice(-MAX_LINKS)) });
}

async function showNotification(viewerId: number, message: AiredMessage): Promise<void> {
  const id = notificationId(viewerId, message);
  const icon = browser.runtime.getURL('/icon/128.png');
  const base = { type: 'basic' as const, title: message.title, message: message.message, contextMessage: 'Anime Tracker' };
  const buttons = message.crunchyrollUrl ? [{ title: 'Ver en Crunchyroll' }] : undefined;
  try {
    // La portada (solo de AniList). Si el navegador no la puede cargar, va con el ícono.
    await browser.notifications.create(id, { ...base, iconUrl: message.cover ?? icon, ...(buttons ? { buttons } : {}) });
  } catch {
    try {
      await browser.notifications.create(id, { ...base, iconUrl: icon, ...(buttons ? { buttons } : {}) });
    } catch {
      // Navegadores sin botones en las notificaciones.
      await browser.notifications.create(id, { ...base, iconUrl: icon }).catch(() => undefined);
    }
  }
  await saveLink(id, message.crunchyrollUrl);
}

/** Clic en el aviso: abre la ficha del anime en la app. */
export async function onNotificationClicked(id: string): Promise<void> {
  const url = notificationTarget(id);
  if (!url) return;
  await browser.tabs.create({ url });
  await browser.notifications.clear(id);
  await saveLink(id, null);
}

/** "Ver en Crunchyroll": solo un link de Crunchyroll https guardado por la extensión. */
export async function onNotificationButton(id: string, index: number): Promise<void> {
  if (!notificationTarget(id) || index !== 0) return;
  const url = (await readLinks())[id];
  if (!url) return;
  let safe = false;
  try {
    const parsed = new URL(url);
    safe = parsed.protocol === 'https:' && (parsed.hostname === 'crunchyroll.com' || parsed.hostname.endsWith('.crunchyroll.com'));
  } catch {
    safe = false;
  }
  if (!safe) return;
  await browser.tabs.create({ url });
  await browser.notifications.clear(id);
  await saveLink(id, null);
}

export async function onNotificationClosed(id: string): Promise<void> {
  if (notificationTarget(id)) await saveLink(id, null);
}
