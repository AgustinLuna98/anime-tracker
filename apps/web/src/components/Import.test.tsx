import * as core from '@anime-tracker/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SessionContext } from '../session.tsx';
import Import from './Import.tsx';

vi.mock('@anime-tracker/core', async (original) => ({
  ...(await original<typeof core>()), searchAnime: vi.fn(), fetchListProgress: vi.fn(), saveEntries: vi.fn(),
}));

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const media: core.Media = {
  id: 42, title: { english: 'Ejemplo', romaji: 'Ejemplo', native: null, userPreferred: null },
  format: 'MOVIE', status: 'FINISHED', episodes: 1, seasonYear: 2024, nextAiringEpisode: null,
  coverImage: { large: null, extraLarge: null, color: null }, siteUrl: null, bannerImage: null,
};
beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.clearAllMocks();
  host = document.createElement('div');
  root = createRoot(host);
  const client = new QueryClient();
  await act(async () => root.render(<QueryClientProvider client={client}>
    <SessionContext.Provider value={{ token: 'ficticio', viewer: { id: 1, name: 'Prueba', avatar: null } }}>
      <Import onDone={vi.fn()} />
    </SessionContext.Provider>
  </QueryClientProvider>));
});

async function chooseNetflix() {
  const input = host.querySelector('input[type=file]')!;
  Object.defineProperty(input, 'files', { value: [new File(['Title,Date\nEjemplo,01/02/25'], 'ejemplo.csv')] });
  await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })));
}
afterEach(() => { act(() => root.unmount()); vi.unstubAllGlobals(); });
function button(text: string) {
  const btn = [...host.querySelectorAll('button')].find(b => b.textContent?.includes(text));
  if (!btn) throw new Error('Falta el botón ' + text);
  return btn;
}
it('avisa cuántos títulos consultará y permite cancelar antes de buscar', async () => {
  await chooseNetflix();
  expect(host.textContent).toContain('1 título');
  await act(async () => button('Cancelar').click());
  expect(host.textContent).toContain('Importar historial');
  expect(core.searchAnime).not.toHaveBeenCalled();
});
it('evita el doble guardado, conserva la selección y reconcilia un resultado incierto', async () => {
  await chooseNetflix();
  vi.mocked(core.searchAnime).mockResolvedValue([media]);
  await act(async () => button('Buscar coincidencias').click());
  const save = button('Importar 1');
  vi.mocked(core.fetchListProgress).mockRejectedValueOnce(new Error('Sin conexión'));
  await act(async () => { save.click(); save.click(); });
  expect(core.fetchListProgress).toHaveBeenCalledOnce();
  expect(host.querySelector('[role=alert]')?.textContent).toContain('Sin conexión');
  expect(host.querySelector<HTMLInputElement>('input[type=checkbox]')?.checked).toBe(true);
  vi.mocked(core.fetchListProgress).mockResolvedValueOnce(new Map());
  vi.mocked(core.saveEntries).mockImplementationOnce(async (_, pending) => ({
    saved: [], failed: [], pending, stopped: { reason: 'timeout', uncertain: true, message: 'Respuesta pendiente' },
  }));
  await act(async () => button('Importar 1').click());
  expect(host.textContent).toContain('Importación pendiente');
  vi.mocked(core.fetchListProgress).mockResolvedValueOnce(new Map([[42, { mediaId: 42, progress: 1, status: 'COMPLETED' }]]));
  await act(async () => button('Reintentar').click());
  expect(host.textContent).toContain('¡Listo!');
  expect(core.saveEntries).toHaveBeenCalledTimes(1);
});

function message(data: object) {
  act(() => window.dispatchEvent(new MessageEvent('message', { data, origin: location.origin, source: window })));
}

it('ofrece importar con la extensión actual y conserva el cursor y los títulos si se deniega una continuación', async () => {
  const post = vi.spyOn(window, 'postMessage').mockImplementation(() => {});
  message({ source: core.BRIDGE_FROM_EXT, type: 'hello', version: '0.5.0', protocol: core.BRIDGE_PROTOCOL });
  const group: core.WatchGroup = {
    key: 'cr:ejemplo|1', show: 'Ejemplo', season: 1, watched: 1, lastWatched: null,
    episodeTitles: [], episodeKeys: ['n1'],
  };
  async function read(label: string, startPage: number, result: core.CrunchyrollHistoryResult) {
    await act(async () => button(label).click());
    const request = post.mock.calls.at(-1)![0];
    expect(request).toMatchObject({ type: 'crunchyroll-history', source: core.BRIDGE_FROM_APP_V2, startPage });
    await act(async () => {
      window.dispatchEvent(new MessageEvent('message', { source: window, origin: location.origin, data: {
        source: core.BRIDGE_FROM_EXT_V2, type: 'crunchyroll-history-result', requestId: request.requestId, ...result,
      } }));
    });
  }
  await read('Importar desde Crunchyroll', 1, { ok: true, status: 'partial', pagesRead: 4, nextPage: 5, total: 2, groups: [] });
  expect(host.textContent).toContain('Todavía no encontramos episodios');
  expect(host.textContent).not.toContain('Buscar coincidencias');
  await read('Continuar importación', 5, { ok: true, status: 'partial', pagesRead: 2, nextPage: 7, total: 1, groups: [group] });
  expect(host.textContent).toContain('1 título');
  await read('Continuar importación', 7, { ok: false, code: 'denied', error: 'Lectura cancelada' });
  expect(host.querySelector('[role=alert]')?.textContent).toContain('Lectura cancelada');
  expect(host.textContent).toContain('1 título');
  await read('Continuar importación', 7, { ok: true, status: 'complete', pagesRead: 1, nextPage: null, total: 2,
    groups: [{ ...group, watched: 2, episodeKeys: ['n1', 'n2'] }] });
  expect(host.textContent).toContain('1 título');
  expect(host.textContent).not.toContain('Continuar importación');
  vi.mocked(core.searchAnime).mockResolvedValue([{ ...media, format: 'TV', episodes: 12 }]);
  await act(async () => button('Buscar coincidencias').click());
  expect(host.querySelector<HTMLInputElement>('input[type=number]')?.value).toBe('2');
});

it('con un saludo anterior no ofrece leer el historial', () => {
  message({ source: core.BRIDGE_FROM_EXT, type: 'hello', version: '0.4.0' });
  expect(host.textContent).toContain('actualizá la extensión');
  expect(host.textContent).not.toContain('Importar desde Crunchyroll');
});
