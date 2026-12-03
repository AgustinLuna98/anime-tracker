import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import ProgressEditor from './ProgressEditor.tsx';

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const save = vi.fn(async () => {});
const close = vi.fn();
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('confirm', vi.fn());
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  save.mockClear();
  close.mockClear();
  act(() => root.render(<ProgressEditor media={{ episodes: 12, status: 'FINISHED', nextAiringEpisode: null }}
    progress={4} onSave={save} onClose={close} />));
});
afterEach(() => { act(() => root.unmount()); host.remove(); vi.unstubAllGlobals(); });

function enter(value: string) {
  const input = host.querySelector('input')!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
const submit = () => act(async () => { host.querySelector('button')!.click(); });

it('impide guardar vacíos, negativos y decimales', async () => {
  for (const value of ['', '-3', '1.5']) {
    enter(value);
    expect(host.querySelector('button')!.disabled).toBe(true);
    await submit();
  }
  expect(save).not.toHaveBeenCalled();
});

it('un exceso exige confirmación y cancelar conserva el progreso', async () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  enter('999');
  await submit();
  expect(confirm).toHaveBeenCalled();
  expect(save).not.toHaveBeenCalled();
  expect(close).not.toHaveBeenCalled();
  confirm.mockReturnValue(true);
  await submit();
  expect(save).toHaveBeenCalledWith({ progress: 12, status: 'COMPLETED' });
  expect(close).toHaveBeenCalledOnce();
});

it('guarda un episodio válido sin confirmación', async () => {
  const confirm = vi.spyOn(window, 'confirm');
  enter('5');
  await submit();
  expect(save).toHaveBeenCalledWith({ progress: 5, status: 'CURRENT' });
  expect(confirm).not.toHaveBeenCalled();
});
