import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AnimeChoice } from '../lib/messages.ts';
import { ESCAPE_EVENT, installKeyGuard, markOverlay } from '../lib/overlay-guard.ts';
import { mountPicker } from '../lib/picker.ts';

const choice = (id: number, title: string, extra: Partial<AnimeChoice> = {}): AnimeChoice => ({
  id,
  title,
  subtitle: null,
  format: 'TV',
  year: 2025,
  episodes: 12,
  cover: null,
  siteUrl: null,
  ...extra,
});
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('mountPicker', () => {
  beforeEach(() => document.body.replaceChildren());

  it('busca apenas se abre con el nombre de la plataforma y muestra las opciones', async () => {
    const search = vi.fn().mockResolvedValue({
      ok: true,
      results: [choice(7, 'Kōri no Jōheki', { subtitle: 'The Ramparts of Ice' }), choice(8, '<img src=x onerror=alert(1)>')],
    });
    mountPicker(document.body, { query: 'Rompiendo el hielo', search, pick: vi.fn(), onPicked: vi.fn() });
    await flush();
    expect(search).toHaveBeenCalledWith('Rompiendo el hielo');
    const items = [...document.querySelectorAll('.atp-item')];
    expect(items.map((b) => b.querySelector('b')!.textContent)).toEqual(['Kōri no Jōheki', '<img src=x onerror=alert(1)>']);
    expect(items[0]!.textContent).toContain('The Ramparts of Ice');
    expect(items[0]!.textContent).toContain('TV · 2025 · 12 eps');
    expect(document.querySelectorAll('.atp-item img')).toHaveLength(0);
  });

  it('sin resultados sugiere probar otro nombre, y se puede volver a buscar', async () => {
    const search = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, results: [] })
      .mockResolvedValueOnce({ ok: true, results: [choice(7, 'The Ramparts of Ice')] });
    mountPicker(document.body, { query: 'Rompiendo el hielo', search, pick: vi.fn(), onPicked: vi.fn() });
    await flush();
    expect(document.querySelector('.atp-status')!.textContent).toContain('Probá con el nombre en inglés o en japonés');
    const input = document.querySelector<HTMLInputElement>('.atp-input')!;
    input.value = 'ramparts of ice';
    document.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await flush();
    expect(search).toHaveBeenLastCalledWith('ramparts of ice');
    expect(document.querySelectorAll('.atp-item')).toHaveLength(1);
  });

  it('al tocar uno lo guarda; si falla muestra por qué y se puede elegir otro', async () => {
    const search = vi.fn().mockResolvedValue({ ok: true, results: [choice(7, 'Ice S1'), choice(9, 'Ice S2')] });
    const pick = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, message: 'Ice S1 tiene 12 episodios y viste hasta el 14. ¿Es otra temporada?' })
      .mockResolvedValueOnce({ ok: true, message: 'Ice S2: ep 14 marcado como visto.' });
    const onPicked = vi.fn();
    mountPicker(document.body, { query: 'Ice', search, pick, onPicked });
    await flush();
    const [first, second] = document.querySelectorAll<HTMLButtonElement>('.atp-item');
    first!.click();
    await flush();
    expect(onPicked).not.toHaveBeenCalled();
    expect(document.querySelector('.atp-status')!.textContent).toContain('¿Es otra temporada?');
    expect(second!.disabled).toBe(false);
    second!.click();
    await flush();
    expect(pick).toHaveBeenLastCalledWith(expect.objectContaining({ id: 9 }));
    expect(onPicked).toHaveBeenCalledWith({ ok: true, message: 'Ice S2: ep 14 marcado como visto.' });
  });
});

describe('installKeyGuard', () => {
  it('las teclas del aviso no le llegan al reproductor, las de afuera sí', () => {
    installKeyGuard(window);
    const player = vi.fn();
    window.addEventListener('keydown', player);
    document.addEventListener('keydown', player);

    const host = document.createElement('div');
    markOverlay(host);
    const root = host.attachShadow({ mode: 'closed' });
    const input = document.createElement('input');
    root.append(input);
    document.body.append(host);
    const escape = vi.fn();
    host.addEventListener(ESCAPE_EVENT, escape);

    input.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, composed: true }));
    expect(player).not.toHaveBeenCalled();
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
    expect(escape).toHaveBeenCalledTimes(1);
    expect(player).not.toHaveBeenCalled();

    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    expect(player).toHaveBeenCalledTimes(2);
  });
});
