import { describe, expect, it } from 'vitest';
import { askConsent } from '../lib/consent.ts';

const mount = (isTrusted: (e: Event) => boolean) => {
  let root: ShadowRoot | null = null;
  const answer = askConsent({ text: '¿Permitís?', isTrusted, onMount: (r) => (root = r), timeoutMs: 1000 });
  const [allow, deny] = [...root!.querySelectorAll('button')];
  return { answer, allow: allow!, deny: deny! };
};

describe('A2 · confirmación de la extensión para leer el historial', () => {
  it('un clic generado por un script de la página no autoriza', async () => {
    const { answer, allow, deny } = mount((e) => e.isTrusted); // en tests, como en la página, isTrusted es false
    allow.click();
    deny.click();
    expect(await answer).toBe(false);
  });

  it('un clic real en "Permitir" autoriza', async () => {
    const { answer, allow } = mount(() => true);
    allow.click();
    expect(await answer).toBe(true);
  });

  it('sin respuesta, se toma como no', async () => {
    const answer = askConsent({ text: 'x', timeoutMs: 10 });
    expect(await answer).toBe(false);
  });
});
