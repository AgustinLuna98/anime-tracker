import { describe, expect, it } from 'vitest';
import { BRIDGE_FROM_APP_V2, BRIDGE_LIMITS, parseAppMessage, parseAppSession } from '../src/index.ts';

const NOW = 1_800_000_000_000;
const session = { token: 'abc.def', expiresAt: NOW + 3_600_000, sessionId: 'sess_12345678' };

describe('M1 · sesión guardada por la app', () => {
  it('acepta una sesión válida (objeto o texto JSON)', () => {
    expect(parseAppSession(session, NOW)).toEqual(session);
    expect(parseAppSession(JSON.stringify(session), NOW)).toEqual(session);
  });

  it.each([
    ['vencida', { ...session, expiresAt: NOW - 1 }],
    ['vencimiento cero', { ...session, expiresAt: 0 }],
    ['vencimiento infinito', { ...session, expiresAt: Infinity }],
    ['vencimiento como texto', { ...session, expiresAt: String(NOW + 1000) }],
    ['más de un año', { ...session, expiresAt: NOW + BRIDGE_LIMITS.maxSessionMs + 1 }],
    ['sin token', { ...session, token: '' }],
    ['token enorme', { ...session, token: 'x'.repeat(BRIDGE_LIMITS.maxTokenChars + 1) }],
    ['token con espacios', { ...session, token: 'a b' }],
    ['sin id de sesión', { ...session, sessionId: undefined }],
    ['id de sesión raro', { ...session, sessionId: '<script>' }],
  ])('rechaza una sesión %s', (_name, value) => {
    expect(parseAppSession(value, NOW)).toBeNull();
  });

  it('rechaza JSON roto y valores que no son objetos', () => {
    expect(parseAppSession('{roto', NOW)).toBeNull();
    expect(parseAppSession(null, NOW)).toBeNull();
    expect(parseAppSession(42, NOW)).toBeNull();
  });
});

describe('M2 · mensajes de la página hacia la extensión', () => {
  const msg = (data: Record<string, unknown>) => parseAppMessage({ source: BRIDGE_FROM_APP_V2, ...data });

  it('acepta los mensajes conocidos', () => {
    expect(msg({ type: 'ping' })).toEqual({ source: BRIDGE_FROM_APP_V2, type: 'ping' });
    expect(msg({ type: 'session-linked', sessionId: 'sess_12345678' })).toMatchObject({ type: 'session-linked' });
    expect(msg({ type: 'session-logout' })).toMatchObject({ type: 'session-logout', sessionId: null });
    expect(msg({ type: 'crunchyroll-history', requestId: 'r1' })).toMatchObject({ startPage: 1 });
    expect(
      msg({
        type: 'dub-info',
        requestId: 'r2',
        allowOpenTab: 'yes',
        items: [{ anilistId: 5, titles: ['A'], crunchyrollUrl: 'https://www.crunchyroll.com/series/X', seasonIndex: 2, episodes: 12 }],
      }),
    ).toMatchObject({ allowOpenTab: false, items: [{ anilistId: 5 }] });
  });

  it('ignora otra fuente, tipos desconocidos y estructuras inválidas', () => {
    expect(parseAppMessage({ source: 'otra-app', type: 'ping' })).toBeNull();
    expect(parseAppMessage(null)).toBeNull();
    expect(msg({ type: 'set-token', token: 'x' })).toBeNull(); // la página ya no manda tokens
    expect(msg({ type: 'session-linked', sessionId: 'a b' })).toBeNull();
    expect(msg({ type: 'crunchyroll-history', requestId: 'r1', startPage: 0 })).toBeNull();
    expect(msg({ type: 'crunchyroll-history', requestId: 'x'.repeat(100) })).toBeNull();
    expect(msg({ type: 'dub-info', requestId: 'r', items: 'nada' })).toBeNull();
  });

  it('acota cantidades, tamaños e identificadores del doblaje', () => {
    const item = { anilistId: 1, titles: ['A'], crunchyrollUrl: null, seasonIndex: null, episodes: null };
    const many = Array.from({ length: BRIDGE_LIMITS.maxDubItems + 1 }, () => item);
    expect(msg({ type: 'dub-info', requestId: 'r', items: many })).toBeNull();
    expect(msg({ type: 'dub-info', requestId: 'r', items: [{ ...item, anilistId: -1 }] })).toBeNull();
    expect(msg({ type: 'dub-info', requestId: 'r', items: [{ ...item, titles: ['x'.repeat(400)] }] })).toBeNull();
    expect(msg({ type: 'dub-info', requestId: 'r', items: [{ ...item, crunchyrollUrl: 'https://evil.example/series/x' }] })).toBeNull();
    expect(msg({ type: 'dub-info', requestId: 'r', items: [{ ...item, crunchyrollUrl: 'http://www.crunchyroll.com/x' }] })).toBeNull();
  });
});
