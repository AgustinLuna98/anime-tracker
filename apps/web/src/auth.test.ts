import { BRIDGE_FROM_EXT, BRIDGE_FROM_APP_V2, BRIDGE_PROTOCOL } from '@anime-tracker/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { subscribeExtension } from './extension.ts';
import { consumeTokenFromHash, getSession, loginUrl, logout, SESSION_ID_KEY } from './auth.ts';

function begin() {
  return new URL(loginUrl('123')).searchParams.get('state')!;
}
function callback(state: string, overrides: Record<string, string> = {}) {
  const params = new URLSearchParams({ state, access_token: 'test-only', token_type: 'Bearer', expires_in: '120', ...overrides });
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
  it('verifica el state, retira el fragmento y guarda solo el identificador en el almacenamiento compartido', () => {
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
    expect(JSON.parse(sessionStorage.getItem('anime-tracker.token')!)).toEqual(original);
  });

  it('rechaza el fragmento sin state y consume el intento aunque el retorno esté incompleto', () => {
    const state = begin();
    history.replaceState(null, '', '/#access_token=ficticio&expires_in=120&token_type=Bearer');
    expect(consumeTokenFromHash()).toContain('verificar');
    expect(location.hash).toBe('');
    expect(callback(state)).toContain('verificar');
    expect(getSession()).toBeNull();
  });

  it.each([['token_type', 'otro'], ['expires_in', '0'], ['expires_in', ''], ['expires_in', 'NaN'],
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
    expect(sessionStorage.getItem('anime-tracker.token')).toBeNull();
  });

  it('el cierre explícito invalida la copia de otra pestaña', () => {
    callback(begin());
    const copia = sessionStorage.getItem('anime-tracker.token')!;
    const post = vi.spyOn(window, 'postMessage');
    logout();
    expect(post).toHaveBeenCalledWith(expect.objectContaining({ type: 'session-logout' }), location.origin);
    sessionStorage.setItem('anime-tracker.token', copia);
    expect(getSession()).toBeNull();
    expect(sessionStorage.getItem('anime-tracker.token')).toBeNull();
  });
});
