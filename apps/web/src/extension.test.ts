import {
  BRIDGE_FROM_APP, BRIDGE_FROM_EXT, BRIDGE_FROM_APP_V2, BRIDGE_FROM_EXT_V2, BRIDGE_PROTOCOL,
} from '@anime-tracker/core';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { notifyExtension, requestCrunchyrollHistory, requestDubInfo, subscribeExtension } from './extension.ts';

function receive(data: object) {
  window.dispatchEvent(new MessageEvent('message', { source: window, origin: location.origin, data }));
}
function hello(version: string, protocol?: number) {
  receive({ source: BRIDGE_FROM_EXT, type: 'hello', version, protocol });
}
const dub = { anilistId: 1, titles: ['Serie'], seasonIndex: null, episodes: 1, crunchyrollUrl: null };
const spyPost = () => vi.spyOn(window, 'postMessage').mockImplementation(() => {});
let post: ReturnType<typeof spyPost>;
let unsubscribe: () => void;
beforeEach(() => {
  post = spyPost();
  unsubscribe = subscribeExtension(() => {});
});
afterEach(() => unsubscribe());

it.each([
  ['0.4.0', undefined], ['0.5.0', undefined], ['0.6.0', BRIDGE_PROTOCOL + 1],
])('el ZIP %s sin el protocolo esperado solo recibe el ping', async (version, protocol) => {
  notifyExtension('session-linked', 'demo-session');
  hello(version, protocol);
  await expect(requestCrunchyrollHistory()).rejects.toThrow('extensión compatible');
  expect(await requestDubInfo([dub], true)).toEqual({});
  notifyExtension('session-logout', 'demo-session');
  expect(post.mock.calls).toEqual([[{ source: BRIDGE_FROM_APP, type: 'ping' }, location.origin]]);
});

it('espera el saludo para avisar del cierre y acepta la respuesta privada en el canal acordado', async () => {
  notifyExtension('session-logout', 'demo-session');
  expect(post).toHaveBeenCalledTimes(1);
  hello('0.5.0', BRIDGE_PROTOCOL);
  expect(post).toHaveBeenCalledWith({ source: BRIDGE_FROM_APP_V2, type: 'session-logout', sessionId: 'demo-session' }, location.origin);
  const history = requestCrunchyrollHistory(9);
  const request = post.mock.calls.at(-1)![0];
  expect(request).toMatchObject({ source: BRIDGE_FROM_APP_V2, type: 'crunchyroll-history', startPage: 9 });
  const result = { type: 'crunchyroll-history-result', requestId: request.requestId, ok: true, pagesRead: 1, nextPage: null, status: 'complete', groups: [] };
  receive({ ...result, source: BRIDGE_FROM_EXT, total: 99 });
  receive({ ...result, source: BRIDGE_FROM_EXT_V2, total: 3 });
  await expect(history).resolves.toMatchObject({ total: 3 });
});

it.each([true, false])('detecta dos copias instaladas aunque cambie el orden del saludo (%s)', async oldFirst => {
  if (oldFirst) hello('0.4.0');
  hello('0.5.0', BRIDGE_PROTOCOL);
  if (!oldFirst) hello('0.4.0');
  await expect(requestCrunchyrollHistory()).rejects.toThrow('extensión compatible');
  expect(post).toHaveBeenCalledTimes(1);
  notifyExtension('session-logout', 'demo-session');
  expect(post).toHaveBeenCalledWith({ source: BRIDGE_FROM_APP_V2, type: 'session-logout', sessionId: 'demo-session' }, location.origin);
});
