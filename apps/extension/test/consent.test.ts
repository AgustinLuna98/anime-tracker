import { describe, expect, it } from 'vitest';
import { askConsent } from '../lib/consent.ts';

const mount = async (isTrusted: (e: Event) => boolean) => {
  let mounted!: (r: ShadowRoot) => void;
  const ready = new Promise<ShadowRoot>((r) => (mounted = r));
  const answer = askConsent({ text: '¿Permitís?', isTrusted, onMount: mounted, timeoutMs: 1000 });
  const root = await ready;
  const [allow, deny] = [...root.querySelectorAll('button')];
  return { answer, allow: allow!, deny: deny! };
};

describe('A2 · confirmación de la extensión para leer el historial', () => {
  it('un clic generado por un script de la página no autoriza', async () => {
    const { answer, allow, deny } = await mount((e) => e.isTrusted); // en tests, como en la página, isTrusted es false
    allow.click();
    deny.click();
    expect(await answer).toBe(false);
  });

  it('un clic real en "Permitir" autoriza', async () => {
    const { answer, allow } = await mount(() => true);
    allow.click();
    expect(await answer).toBe(true);
  });

  it('sin respuesta, se toma como no', async () => {
    const answer = askConsent({ text: 'x', timeoutMs: 10 });
    expect(await answer).toBe(false);
  });
});

it('Segunda ronda · cada pedido tiene su propia pregunta (de a una)', async () => {
  const roots: ShadowRoot[] = [];
  const first = askConsent({ text: '1', isTrusted: () => true, onMount: (r) => roots.push(r), timeoutMs: 1000 });
  const second = askConsent({ text: '2', isTrusted: () => true, onMount: (r) => roots.push(r), timeoutMs: 1000 });
  await new Promise((r) => setTimeout(r, 0));
  expect(roots).toHaveLength(1); // la segunda espera a que se responda la primera
  roots[0]!.querySelector('button')!.click();
  expect(await first).toBe(true);
  await new Promise((r) => setTimeout(r, 0));
  expect(roots).toHaveLength(2);
  [...roots[1]!.querySelectorAll('button')][1]!.click();
  expect(await second).toBe(false);
});
