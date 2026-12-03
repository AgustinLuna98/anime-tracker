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
  const input = host.querySelector('input[type=file]')!;
  Object.defineProperty(input, 'files', { value: [new File(['Title,Date\nEjemplo,01/02/25'], 'ejemplo.csv')] });
  await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })));
});
afterEach(() => { act(() => root.unmount()); vi.unstubAllGlobals(); });
function button(text: string) {
  const btn = [...host.querySelectorAll('button')].find(b => b.textContent?.includes(text));
  if (!btn) throw new Error('Falta el botón ' + text);
  return btn;
}
it('avisa cuántos títulos consultará y permite cancelar antes de buscar', async () => {
  expect(host.textContent).toContain('1 título');
  await act(async () => button('Cancelar').click());
  expect(host.textContent).toContain('Importar historial');
  expect(core.searchAnime).not.toHaveBeenCalled();
});
it('evita el doble guardado, conserva la selección y reconcilia un resultado incierto', async () => {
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
