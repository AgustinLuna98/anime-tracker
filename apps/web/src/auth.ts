import { APP_TOKEN_KEY as TOKEN_KEY, APP_SESSION_ID_KEY as SESSION_ID_KEY, BRIDGE_FROM_APP, parseAppSession,
  type AppStoredSession, type AppToExtension } from '@anime-tracker/core';
export { SESSION_ID_KEY };
const CLIENT_ID_KEY = 'anime-tracker.client-id';
const LOGIN_KEY = 'anime-tracker.oauth';
const LOGIN_TTL_MS = 10 * 60_000;

function notifyExtension(type: 'session-linked' | 'session-logout', sessionId: string) {
  window.postMessage({ source: BRIDGE_FROM_APP, type, sessionId } satisfies AppToExtension, location.origin);
}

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
export function loginUrl(clientId: string): string {
  if (!/^\d+$/.test(clientId)) throw new Error('El Client ID debe contener solo números.');
  const state = crypto.randomUUID();
  sessionStorage.setItem(LOGIN_KEY, JSON.stringify({ state, startedAt: Date.now() }));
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
    const seconds = params.get('expires_in') ?? '';
    const expiresAt = Date.now() + Number(seconds) * 1000;
    if (!token || /\s/.test(token) || params.getAll('access_token').length !== 1
        || params.getAll('expires_in').length !== 1 || !/^[1-9]\d*$/.test(seconds)
        || !Number.isSafeInteger(expiresAt) || params.getAll('token_type').length !== 1
        || params.get('token_type')?.toLowerCase() !== 'bearer') {
      return 'AniList devolvió una credencial inválida. Volvé a iniciar sesión.';
    }
    const sessionId = crypto.randomUUID();
    const session = parseAppSession({ token, expiresAt, sessionId });
    if (!session) return 'AniList devolvió una credencial inválida. Volvé a iniciar sesión.';
    sessionStorage.setItem(TOKEN_KEY, JSON.stringify(session));
    localStorage.setItem(SESSION_ID_KEY, sessionId);
    notifyExtension('session-linked', sessionId);
    return null;
  } catch {
    return 'El navegador no pudo guardar el ingreso. Habilitá el almacenamiento y volvé a intentarlo.';
  }
}

export function logout() {
  try {
    const session = JSON.parse(sessionStorage.getItem(TOKEN_KEY) ?? 'null');
    if (typeof session?.sessionId === 'string') {
      if (localStorage.getItem(SESSION_ID_KEY) === session.sessionId) localStorage.removeItem(SESSION_ID_KEY);
      notifyExtension('session-logout', session.sessionId);
    }
  } catch {
    // También se puede cerrar una sesión local dañada.
  } finally {
    try {
      sessionStorage.removeItem(TOKEN_KEY);
      sessionStorage.removeItem(LOGIN_KEY);
    } catch { /* El navegador bloqueó el almacenamiento. */ }
  }
}

export function getSession(): AppStoredSession | null {
  try {
    const session = JSON.parse(sessionStorage.getItem(TOKEN_KEY) ?? 'null') as AppStoredSession | null;
    if (!session) return null;
    if (typeof session.sessionId !== 'string' || !session.sessionId || session.sessionId !== localStorage.getItem(SESSION_ID_KEY)) {
      sessionStorage.removeItem(TOKEN_KEY);
      return null;
    }
    if (!parseAppSession(session)) {
      logout();
      return null;
    }
    return session;
  } catch {
    try { sessionStorage.removeItem(TOKEN_KEY); } catch { /* Almacenamiento deshabilitado. */ }
    return null;
  }
}
