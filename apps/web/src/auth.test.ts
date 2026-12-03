import { BRIDGE_FROM_EXT, BRIDGE_FROM_APP_V2, BRIDGE_PROTOCOL } from '@anime-tracker/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { subscribeExtension } from './extension.ts';
import { consumeTokenFromHash, getSession, loginUrl, logout, REMEMBERED_KEY, SESSION_ID_KEY } from './auth.ts';

function begin(remember = true) {
  return new URL(loginUrl('123', remember)).searchParams.get('state')!;
}
function callback(state: string, overrides: Record<string, string> = {}, omit: string[] = []) {
  const params = new URLSearchParams({ state, access_token: 'test-only', token_type: 'Bearer', expires_in: '120', ...overrides });
  for (const key of omit) params.delete(key);
  history.replaceState(null, '', '/anime-tracker/?view=list#' + params);
  return consumeTokenFromHash();
}
let unsubscribe: () => void;
beforeEach(() => {
  unsubscribe = subscribeExtension(() => {});
  window.dispatchEvent(new MessageEvent('message', { source: window, origin: location.origin,
    data: { source: BRIDGE_FROM_EXT, type: 'hello', version: '0.5.0', protocol: BRIDGE_PROTOCOL } }));
  localStorage.clear();
  sessionStorage.clear();
  history.replaceState(null, '', '/anime-tracker/');
});
afterEach(() => unsubscribe());

describe('ingreso por pestaña', () => {
  it('recupera la sesión recordada tras cerrar la pestaña y mantiene vacía la clave del ZIP anterior', () => {
    localStorage.setItem('anime-tracker.token', 'credencial-anterior-de-prueba');
    const state = begin();
    expect(state).not.toBe(begin());
    const current = begin();
    expect(callback(current)).toBeNull();
    expect(location.hash).toBe('');
    expect(location.search).toBe('?view=list');
    expect(getSession()?.token).toBe('test-only');
    expect(localStorage.getItem('anime-tracker.token')).toBeNull();
    expect(localStorage.getItem(SESSION_ID_KEY)).toBe(getSession()?.sessionId);
    expect(sessionStorage.getItem('anime-tracker.token')).toBeNull();
    sessionStorage.clear();
    expect(consumeTokenFromHash()).toBeNull();
    expect(getSession()?.token).toBe('test-only');
    expect(callback(current, { access_token: 'otra' })).toBeTruthy();
    expect(getSession()?.token).toBe('test-only');
  });

  it('rechaza un retorno ajeno, discordante o vencido sin cambiar la cuenta actual', () => {
    expect(callback('ajeno')).toBeTruthy();
    expect(callback(begin())).toBeNull();
    const original = getSession();
    begin();
    expect(callback('discordante')).toBeTruthy();
    const state = begin();
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 10 * 60_000);
    expect(callback(state)).toBeTruthy();
    expect(JSON.parse(localStorage.getItem(REMEMBERED_KEY)!)).toEqual(original);
  });

  it('rechaza el fragmento sin state y consume el intento aunque el retorno esté incompleto', () => {
    const state = begin();
    history.replaceState(null, '', '/#access_token=ficticio&expires_in=120&token_type=Bearer');
    expect(consumeTokenFromHash()).toContain('verificar');
    expect(location.hash).toBe('');
    expect(callback(state)).toContain('verificar');
    expect(getSession()).toBeNull();
  });

  it.each([
    { omit: ['token_type'], duration: 120 },
    { omit: ['expires_in'], duration: 365 * 24 * 3600 },
    { omit: ['token_type', 'expires_in'], duration: 365 * 24 * 3600 },
  ])('acepta el retorno sin $omit y respeta el plazo correspondiente', ({ omit, duration }) => {
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now);
    expect(callback(begin(), {}, omit)).toBeNull();
    expect(getSession()?.expiresAt).toBe(now + duration * 1000);
  });

  it.each([['token_type', 'otro'], ['token_type', ''], ['expires_in', '0'], ['expires_in', ''], ['expires_in', 'NaN'],
    ['expires_in', '-10'], ['expires_in', '999999999999999999']])('rechaza %s inválido (%s)', (key, value) => {
    expect(callback(begin(), { [key]: value })).toBeTruthy();
    expect(getSession()).toBeNull();
  });

  it('limpia una sesión al vencer y avisa a la extensión sin transmitir la credencial', () => {
    const post = vi.spyOn(window, 'postMessage');
    callback(begin(), { expires_in: '1' });
    const sessionId = getSession()!.sessionId;
    expect(post).toHaveBeenCalledWith({ source: BRIDGE_FROM_APP_V2, type: 'session-linked', sessionId }, location.origin);
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1001);
    expect(getSession()).toBeNull();
    expect(post).toHaveBeenCalledWith({ source: BRIDGE_FROM_APP_V2, type: 'session-logout', sessionId }, location.origin);
    expect(localStorage.getItem(SESSION_ID_KEY)).toBeNull();
    expect(localStorage.getItem(REMEMBERED_KEY)).toBeNull();
    expect(sessionStorage.getItem('anime-tracker.token')).toBeNull();
  });

  it('al desmarcar Recordarme la sesión queda en la pestaña y cerrar invalida su copia', () => {
    callback(begin(false));
    expect(localStorage.getItem(REMEMBERED_KEY)).toBeNull();
    const copia = sessionStorage.getItem('anime-tracker.token')!;
    const post = vi.spyOn(window, 'postMessage');
    logout();
    expect(post).toHaveBeenCalledWith(expect.objectContaining({ type: 'session-logout' }), location.origin);
    sessionStorage.setItem('anime-tracker.token', copia);
    expect(getSession()).toBeNull();
    expect(sessionStorage.getItem('anime-tracker.token')).toBeNull();
  });

  it('cerrar una sesión anterior no borra el ingreso nuevo', () => {
    callback(begin());
    const old = getSession()!;
    callback(begin(), { access_token: 'nueva' });
    logout(old.sessionId);
    expect(getSession()?.token).toBe('nueva');
    logout();
    expect(getSession()).toBeNull();
    expect(localStorage.getItem(REMEMBERED_KEY)).toBeNull();
  });
});

it('un intento OAuth pertenece a la pestaña, aun cuando el ingreso se quiera recordar', () => {
  const state = begin();
  expect(localStorage.getItem('anime-tracker.oauth')).toBeNull();
  sessionStorage.clear();
  expect(callback(state)).toContain('verificar');
  expect(getSession()).toBeNull();
});

it('si falla la escritura del identificador conserva la sesión recordada anterior', () => {
  expect(callback(begin())).toBeNull();
  const original = getSession();
  const state = begin();
  const storage = localStorage;
  vi.stubGlobal('localStorage', {
    getItem: storage.getItem.bind(storage),
    removeItem: storage.removeItem.bind(storage),
    setItem(key: string, value: string) {
      if (key === SESSION_ID_KEY) throw new Error('Almacenamiento sin espacio');
      storage.setItem(key, value);
    },
  });
  try {
    expect(callback(state, { access_token: 'otra' })).toContain('no pudo guardar');
    expect(getSession()).toEqual(original);
  } finally { vi.unstubAllGlobals(); }
});

it('retira una credencial persistente vencida aunque el navegador ya no conserve el id activo', () => {
  localStorage.setItem(REMEMBERED_KEY, JSON.stringify({
    token: 'ficticio', sessionId: 'sesion-expirada', expiresAt: Date.now() - 1000,
  }));
  expect(getSession()).toBeNull();
  expect(localStorage.getItem(REMEMBERED_KEY)).toBeNull();
});
