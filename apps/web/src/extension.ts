import { BRIDGE_FROM_APP, BRIDGE_FROM_APP_V2, BRIDGE_FROM_EXT, BRIDGE_FROM_EXT_V2, BRIDGE_LIMITS,
  isCurrentExtensionHello, reviveWatchGroups,
  type AppToExtension, type CrunchyrollHistoryResult, type ExtensionToApp, type CrDubResult, type DubRequestItem } from '@anime-tracker/core';
import { useSyncExternalStore } from 'react';

function post(message: AppToExtension) {
  window.postMessage(message, window.location.origin);
}

export const EXTENSION_ZIP = `${import.meta.env.BASE_URL}anime-tracker-extension.zip`;

type Extension = { status: 'unknown' | 'outdated' | 'ready'; version: string | null };
const unknown: Extension = { status: 'unknown', version: null };
let extension = unknown;
let hasCurrentBridge = false;
const listeners = new Set<() => void>();
type SessionMessage = Extract<AppToExtension, { type: 'session-linked' | 'session-logout' }>;
let pendingSession: SessionMessage | null = null;

function onHello(event: MessageEvent) {
  if (event.source !== window || event.origin !== location.origin) return;
  const data = event.data;
  if (data?.source !== BRIDGE_FROM_EXT || data.type !== 'hello' || typeof data.version !== 'string') return;
  const current = isCurrentExtensionHello(data);
  if (current) hasCurrentBridge = true;
  // Dos copias requieren una actualización. El canal nuevo aún debe recibir los cierres.
  const status = current && extension.status !== 'outdated' ? 'ready' : 'outdated';
  if (pendingSession && (status === 'ready' || (hasCurrentBridge && pendingSession.type === 'session-logout'))) {
    post(pendingSession);
    pendingSession = null;
  }
  if (status === 'outdated' && pendingSession?.type === 'session-linked') pendingSession = null;
  const version = current && status === 'outdated' ? extension.version : data.version;
  if (extension.status === status && extension.version === version) return;
  extension = { status, version };
  for (const listener of listeners) listener();
}

export function subscribeExtension(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    window.addEventListener('message', onHello);
    post({ source: BRIDGE_FROM_APP, type: 'ping' });
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      window.removeEventListener('message', onHello);
      if (extension.status !== 'unknown') pendingSession = null;
      extension = unknown;
      hasCurrentBridge = false;
    }
  };
}

export function useExtension() {
  return useSyncExternalStore(subscribeExtension, () => extension);
}

export function notifyExtension(type: SessionMessage['type'], sessionId: string) {
  const message: SessionMessage = { source: BRIDGE_FROM_APP_V2, type, sessionId };
  if (extension.status === 'ready' || (hasCurrentBridge && type === 'session-logout')) post(message);
  else if (extension.status === 'unknown' || type === 'session-logout') pendingSession = message;
}

type CrunchyrollHistory = Extract<CrunchyrollHistoryResult, { ok: true }>;

/** Le pide a la extensión tu historial de Crunchyroll, ya agrupado por serie y temporada. */
export async function requestCrunchyrollHistory(startPage = 1, timeoutMs = 180_000): Promise<CrunchyrollHistory> {
  if (extension.status !== 'ready') throw new Error('Necesitás una extensión compatible para leer el historial.');
  const requestId = crypto.randomUUID();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      window.removeEventListener('message', onMessage);
      reject(new Error('La extensión no respondió. ¿Está instalada y activada?'));
    }, timeoutMs);
    function onMessage(e: MessageEvent) {
      const data = e.data as ExtensionToApp;
      if (e.source !== window || e.origin !== location.origin || data?.source !== BRIDGE_FROM_EXT_V2 || data.type !== 'crunchyroll-history-result') return;
      if (data.requestId !== requestId) return;
      clearTimeout(timer);
      window.removeEventListener('message', onMessage);
      if (data.ok && Array.isArray(data.groups)) resolve({ ...data, groups: reviveWatchGroups(data.groups) });
      else if (data.ok) reject(new Error('La extensión devolvió un historial ilegible.'));
      else reject(new Error(data.error ?? 'Error desconocido'));
    }
    window.addEventListener('message', onMessage);
    post({ source: BRIDGE_FROM_APP_V2, type: 'crunchyroll-history', requestId, startPage });
  });
}

/**
 * Le pide a la extensión el doblaje de Crunchyroll. Sin `allowOpenTab` solo usa
 * lo que ya sabe o un token reciente (nunca abre pestañas). Si no responde, {}.
 */
export async function requestDubInfo(items: DubRequestItem[], allowOpenTab: boolean): Promise<Record<number, CrDubResult>> {
  if (extension.status !== 'ready' || items.length === 0) return {};
  if (items.length > BRIDGE_LIMITS.maxDubItems) {
    const results: Record<number, CrDubResult> = {};
    for (let i = 0; i < items.length; i += BRIDGE_LIMITS.maxDubItems) {
      Object.assign(results, await requestDubInfo(items.slice(i, i + BRIDGE_LIMITS.maxDubItems), allowOpenTab));
    }
    return results;
  }
  const requestId = crypto.randomUUID();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      window.removeEventListener('message', onMessage);
      resolve({});
    }, allowOpenTab ? 180_000 : 8_000);
    function onMessage(e: MessageEvent) {
      const data = e.data as ExtensionToApp;
      if (e.source !== window || e.origin !== location.origin || data?.source !== BRIDGE_FROM_EXT_V2 || data.type !== 'dub-info-result') return;
      if (data.requestId !== requestId) return;
      clearTimeout(timer);
      window.removeEventListener('message', onMessage);
      resolve(data.ok && data.results ? data.results : {});
    }
    window.addEventListener('message', onMessage);
    post({ source: BRIDGE_FROM_APP_V2, type: 'dub-info', requestId, items, allowOpenTab });
  });
}
