import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';

const api = vi.hoisted(() => ({ fetchViewer: vi.fn(), abortAniListRequests: vi.fn() }));
vi.mock('@anime-tracker/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@anime-tracker/core')>()),
  fetchViewer: api.fetchViewer,
  abortAniListRequests: api.abortAniListRequests,
}));

const { handleMessage } = await import('../lib/background-handler.ts');
const storage = await import('../lib/storage.ts');
const { default: App } = await import('../entrypoints/popup/App.tsx');

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const APP = 'https://agustinluna98.github.io/anime-tracker/';
const ctx = { runtimeId: 'ext-id', popupUrl: 'chrome-extension://ext-id/popup.html' };
const appSender = { id: 'ext-id', url: APP, frameId: 0, tab: { id: 1 } };
const popupSender = { id: 'ext-id', url: 'chrome-extension://ext-id/popup.html' };
const appSession = (sessionId: string, token: string) => ({ type: 'app-session', token, expiresAt: Date.now() + 3_600_000, sessionId });

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  fakeBrowser.reset();
  vi.clearAllMocks();
  api.fetchViewer.mockImplementation(async (token: string) => ({ id: token === 'tok-2' ? 2 : 1, name: token, avatar: null }));
  // El popup habla con el proceso de fondo real.
  vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockImplementation((async (m: unknown) => handleMessage(m, popupSender, ctx)) as never);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const button = (text: string) => [...container.querySelectorAll('button')].find((b) => b.textContent === text);

describe('Quinta ronda · popup durante el cambio de cuenta', () => {
  it('abierto mientras se verifica B muestra "Desconectar", y funciona aunque la respuesta llegue después', async () => {
    await handleMessage(appSession('sess_aaaaaaaa', 'tok-1'), appSender, ctx);
    let release!: () => void;
    api.fetchViewer.mockImplementationOnce(() => new Promise((r) => (release = () => r({ id: 2, name: 'B', avatar: null }))));
    const linking = handleMessage(appSession('sess_bbbbbbbb', 'tok-2'), appSender, ctx);
    await vi.waitFor(async () => expect(await storage.getTransition()).toContain('sess_bbbbbbbb'));

    await act(async () => root.render(<App />));
    await vi.waitFor(() => expect(container.textContent).toContain('Verificando tu cuenta de AniList'));
    const disconnect = button('Desconectar');
    expect(disconnect).toBeDefined();

    await act(async () => disconnect!.click());
    await vi.waitFor(async () => expect((await storage.getBlockedSessions()).sort()).toEqual(['sess_aaaaaaaa', 'sess_bbbbbbbb']));

    release(); // respuesta tardía de AniList
    expect(await linking).toMatchObject({ ok: false });
    expect(await handleMessage(appSession('sess_bbbbbbbb', 'tok-2'), appSender, ctx)).toEqual({ ok: false, blocked: true });
    expect(await storage.getAuth()).toBeNull();
    await vi.waitFor(() => expect(container.textContent).toContain('Extensión desconectada'));
  });

  it('abierto con una cuenta conectada, "Desconectar" después de un fallo de B también bloquea B', async () => {
    await handleMessage(appSession('sess_aaaaaaaa', 'tok-1'), appSender, ctx);
    await act(async () => root.render(<App />)); // popup abierto con A
    await vi.waitFor(() => expect(button('Desconectar')).toBeDefined());

    api.fetchViewer.mockRejectedValueOnce(new Error('AniList no respondió'));
    await expect(handleMessage(appSession('sess_bbbbbbbb', 'tok-2'), appSender, ctx)).rejects.toThrow();

    await act(async () => button('Desconectar')!.click()); // el botón que ya estaba en pantalla
    await vi.waitFor(async () => expect((await storage.getBlockedSessions()).sort()).toEqual(['sess_aaaaaaaa', 'sess_bbbbbbbb']));
    expect(await handleMessage(appSession('sess_bbbbbbbb', 'tok-2'), appSender, ctx)).toEqual({ ok: false, blocked: true });
  });
});

describe('Verificación final 2 · el popup refleja el estado real', () => {
  it('si B falla y después se cierra B en la web, deja de decir "Verificando" sin volver a la pestaña', async () => {
    await handleMessage(appSession('sess_aaaaaaaa', 'tok-1'), appSender, ctx);
    api.fetchViewer.mockRejectedValueOnce(new Error('AniList no respondió'));
    await expect(handleMessage(appSession('sess_bbbbbbbb', 'tok-2'), appSender, ctx)).rejects.toThrow();

    await act(async () => root.render(<App />)); // panel abierto durante el fallo
    await vi.waitFor(() => expect(container.textContent).toContain('Verificando tu cuenta de AniList'));

    await handleMessage({ type: 'app-logout', sessionId: 'sess_bbbbbbbb' }, appSender, ctx); // cierre en la web
    await vi.waitFor(() => expect(container.textContent).toContain('Falta conectar AniList'));
    expect(container.textContent).not.toContain('Verificando');
    expect(await handleMessage({ type: 'get-status' }, popupSender, ctx)).toMatchObject({ viewer: null, pending: false });

    // A sigue conservada para "Desconectar": si la persona desconecta, queda bloqueada.
    expect(await storage.getTransition()).toEqual(['sess_aaaaaaaa']);
    await handleMessage({ type: 'disconnect' }, popupSender, ctx);
    expect(await storage.getBlockedSessions()).toEqual(['sess_aaaaaaaa']);
  });

  it('un panel abierto se actualiza solo cuando se conecta una cuenta', async () => {
    await act(async () => root.render(<App />));
    await vi.waitFor(() => expect(container.textContent).toContain('Falta conectar AniList'));
    await handleMessage(appSession('sess_aaaaaaaa', 'tok-1'), appSender, ctx);
    await vi.waitFor(() => expect(container.textContent).toContain('tok-1'));
  });
});

describe('Fase 7 · avisos de episodios nuevos en el popup', () => {
  const checkbox = () => container.querySelector<HTMLInputElement>('.toggle input[type="checkbox"]');

  it('sin sesión no muestra el interruptor y dice que no hay avisos', async () => {
    await act(async () => root.render(<App />));
    await vi.waitFor(() => expect(container.textContent).toContain('Falta conectar AniList'));
    expect(container.textContent).toContain('Sin sesión de AniList no te aviso de episodios nuevos.');
    expect(checkbox()).toBeNull();
  });

  it('con sesión, el interruptor arranca prendido y se puede apagar', async () => {
    await handleMessage(appSession('sess_aaaaaaaa', 'tok-1'), appSender, ctx);
    await act(async () => root.render(<App />));
    await vi.waitFor(() => expect(checkbox()).not.toBeNull());
    expect(checkbox()!.checked).toBe(true);
    expect(container.textContent).toContain('Solo funciona con el navegador abierto.');

    await act(async () => checkbox()!.click());
    await vi.waitFor(async () => expect(await storage.isAiringOn(1)).toBe(false));
    await vi.waitFor(() => expect(checkbox()!.checked).toBe(false));
  });

  it('si el fondo no responde, el interruptor vuelve a estar disponible y sin rechazos sueltos', async () => {
    await handleMessage(appSession('sess_aaaaaaaa', 'tok-1'), appSender, ctx);
    await act(async () => root.render(<App />));
    await vi.waitFor(() => expect(checkbox()).not.toBeNull());

    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    try {
      vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockImplementation((async (m: { type?: string }) => {
        if (m.type === 'set-airing') throw new Error('Could not establish connection. Receiving end does not exist.');
        return handleMessage(m, popupSender, ctx);
      }) as never);
      await act(async () => checkbox()!.click());
      await vi.waitFor(() => expect(checkbox()!.disabled).toBe(false));
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(checkbox()!.checked).toBe(true); // sigue mostrando el estado real
      expect(await storage.isAiringOn(1)).toBe(true);
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off('unhandledRejection', unhandled);
    }
  });
});
