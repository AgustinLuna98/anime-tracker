import { expect, it } from 'vitest';
import { providerLink } from './providerLink.ts';

it.each([
  ['http://www.netflix.com/watch/1', 'Netflix'],
  ['https://crunchyroll.com.example/serie', 'Crunchyroll'],
  ['https://example.net@anilist.co/anime/1', 'AniList'],
  ['https://anilist.co:444/anime/1', 'AniList'],
  ['/anime/1', 'AniList'],
])('omite el destino incorrecto %s', (href, provider) => {
  expect(providerLink(href, provider)).toBeNull();
});

it('acepta el dominio del proveedor conocido y expone el destino efectivo de otro servicio', () => {
  expect(providerLink('https://www.netflix.com/watch/1', 'Netflix')?.hostname).toBe('www.netflix.com');
  expect(providerLink('https://ejemplo.test/video', 'Servicio regional')?.hostname).toBe('ejemplo.test');
});
