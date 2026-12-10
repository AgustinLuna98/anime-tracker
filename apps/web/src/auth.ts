import { APP_TOKEN_KEY as TOKEN_KEY, APP_SESSION_ID_KEY as SESSION_ID_KEY, APP_REMEMBERED_SESSION_KEY as REMEMBERED_KEY, parseAppSession, type AppStoredSession } from '@anime-tracker/core';
import { clearSeasonCache } from './calendar.ts';
import { clearNovedadesCache } from './novedades.ts';
import { clearRadarCache } from './radar.ts';
import { clearSummaryStorage } from './summary.ts';
import { notifyExtension } from './extension.ts';
export { SESSION_ID_KEY, REMEMBERED_KEY };
const CLIENT_ID_KEY = 'anime-tracker.client-id';
const LOGIN_KEY = 'anime-tracker.oauth';
const LOGIN_TTL_MS = 10 * 60_000;
const DEFAULT_TOKEN_SECONDS = 365 * 24 * 60 * 60;

export function redirectUrl(): string {
  return location.origin + import.meta.env.BASE_URL;
}

export function getClientId(): string | null {
  try {
    return import.meta.env.VITE_ANILIST_CLIENT_ID || localStorage.getItem(CLIENT_ID_KEY);
  } catch {
    return import.meta.env.VITE_ANILIST_CLIENT_ID || null;
  }
}

export function setClientId(id: string | null) {
  if (id === null) localStorage.removeItem(CLIENT_ID_KEY);
  else localStorage.setItem(CLIENT_ID_KEY, id);
}

/** El intento se crea al pulsar Entrar y solo se puede usar una vez. */
export function loginUrl(clientId: string, remember = true): string {
  if (!/^\d+$/.test(clientId)) throw new Error('El Client ID debe contener solo números.');
  const state = crypto.randomUUID();
  sessionStorage.setItem(LOGIN_KEY, JSON.stringify({ state, startedAt: Date.now(), remember }));
  const params = new URLSearchParams({ client_id: clientId, response_type: 'token', state });
  return 'https://anilist.co/api/v2/oauth/authorize?' + params;
}

export function consumeTokenFromHash(): string | null {
  const params = new URLSearchParams(location.hash.slice(1));
  try {
    localStorage.removeItem(TOKEN_KEY); // Retirar credenciales persistentes de versiones anteriores.
  } catch { /* El retorno informa si no se puede guardar la sesión. */ }
  if (!['access_token', 'error', 'state'].some((key) => params.has(key))) return null;
  history.replaceState(history.state, '', location.pathname + location.search);
  try {
    const raw = sessionStorage.getItem(LOGIN_KEY);
    sessionStorage.removeItem(LOGIN_KEY);
    const pending = JSON.parse(raw ?? 'null');
    const age = Date.now() - pending?.startedAt;
    if (params.getAll('state').length !== 1 || !pending?.state || pending.state !== params.get('state')
        || !Number.isFinite(age) || age < 0 || age >= LOGIN_TTL_MS) {
      return 'No se pudo verificar este ingreso. Volvé a entrar con AniList desde esta pestaña.';
    }
    if (params.has('error')) return 'AniList no autorizó el ingreso. Podés volver a intentarlo.';
    const token = params.get('access_token');
    const seconds = params.get('expires_in') ?? String(DEFAULT_TOKEN_SECONDS);
    const tokenType = params.get('token_type') ?? 'Bearer';
    const expiresAt = Date.now() + Number(seconds) * 1000;
    if (!token || /\s/.test(token) || params.getAll('access_token').length !== 1
        || params.getAll('expires_in').length > 1 || !/^[1-9]\d*$/.test(seconds)
        || !Number.isSafeInteger(expiresAt) || params.getAll('token_type').length > 1
        || tokenType.toLowerCase() !== 'bearer') {
      return 'AniList devolvió una credencial inválida. Volvé a iniciar sesión.';
    }
    const sessionId = crypto.randomUUID();
    const session = parseAppSession({ token, expiresAt, sessionId });
    if (!session) return 'AniList devolvió una credencial inválida. Volvé a iniciar sesión.';
    const remember = pending.remember === true;
    const target = remember ? localStorage : sessionStorage;
    const key = remember ? REMEMBERED_KEY : TOKEN_KEY;
    const previous = target.getItem(key);
    target.setItem(key, JSON.stringify(session));
    try {
      localStorage.setItem(SESSION_ID_KEY, sessionId);
    } catch (err) {
      if (previous === null) target.removeItem(key);
      else target.setItem(key, previous);
      throw err;
    }
    if (remember) sessionStorage.removeItem(TOKEN_KEY);
    else localStorage.removeItem(REMEMBERED_KEY);
    notifyExtension('session-linked', sessionId);
    return null;
  } catch {
    return 'El navegador no pudo guardar el ingreso. Habilitá el almacenamiento y volvé a intentarlo.';
  }
}

export function logout(expectedSessionId?: string) {
  try {
    const active = localStorage.getItem(SESSION_ID_KEY);
    if (expectedSessionId && expectedSessionId !== active) return;
    localStorage.removeItem(REMEMBERED_KEY);
    localStorage.removeItem(SESSION_ID_KEY);
    clearSeasonCache();
    clearNovedadesCache();
    clearRadarCache();
    clearSummaryStorage();
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(LOGIN_KEY);
    if (active) {
      notifyExtension('session-logout', active);
    }
  } catch {
    // El navegador puede bloquear el almacenamiento.
  }
}

export function getSession(): AppStoredSession | null {
  try {
    const active = localStorage.getItem(SESSION_ID_KEY);
    for (const [storage, key] of [[localStorage, REMEMBERED_KEY], [sessionStorage, TOKEN_KEY]] as const) {
      const raw = storage.getItem(key);
      if (!raw) continue;
      let stored;
      try { stored = JSON.parse(raw); } catch { storage.removeItem(key); continue; }
      const session = parseAppSession(stored);
      if (session && session.sessionId === active) return session;
      if (!session && active && stored?.sessionId === active) {
        logout(active);
        return null;
      }
      // Una credencial compartida válida puede estar esperando a que otra pestaña active su id.
      if (!session || storage === sessionStorage) storage.removeItem(key);
    }
    return null;
  } catch {
    return null;
  }
}
