import { expect, it } from 'vitest';
import { providerLink } from './providerLink.ts';

it.each([
  ['http://www.netflix.com/watch/1', 'Netflix'],
  ['https://crunchyroll.com.example/serie', 'Crunchyroll'],
  ['https://example.net@anilist.co/anime/1', 'AniList'],
  ['https://anilist.co:444/anime/1', 'AniList'],
  ['/anime/1', 'AniList'],
  ['https://evil.example/login', 'Prime Video'],
  ['https://evil.example/login', 'Amazon Prime Video'],
  ['https://disneyplus.com.evil.example/watch', 'Disney Plus'],
  ['https://evil-disneyplus.com/watch', 'Disney+'],
  ['https://evil.example/watch', 'Max'],
  ['https://evil.example/watch', 'HBO Max'],
  ['https://evil.example/watch', 'Anime Onegai'],
  ['https://evil.example/watch', 'Pluto TV'],
  ['https://evil.example/watch', 'YouTube'],
])('omite el destino incorrecto %s (%s)', (href, provider) => {
  expect(providerLink(href, provider)).toBeNull();
});

it.each([
  ['https://www.netflix.com/watch/1', 'Netflix', 'www.netflix.com'],
  ['https://www.primevideo.com/detail/1', 'Amazon Prime Video', 'www.primevideo.com'],
  ['https://watch.amazon.com/detail/1', 'Prime Video', 'watch.amazon.com'],
  ['https://www.disneyplus.com/series/a', 'Disney+', 'www.disneyplus.com'],
  ['https://play.max.com/show/1', 'Max', 'play.max.com'],
  ['https://www.hbomax.com/show/1', 'HBO Max', 'www.hbomax.com'],
  ['https://www.animeonegai.com/es/details/1', 'Anime Onegai', 'www.animeonegai.com'],
  ['https://pluto.tv/latam/on-demand/1', 'Pluto TV', 'pluto.tv'],
  ['https://m.youtube.com/watch?v=abc', 'YouTube', 'm.youtube.com'],
  ['https://youtu.be/abc', 'YouTube', 'youtu.be'],
  ['https://ejemplo.test/video', 'Servicio regional', 'ejemplo.test'],
])('acepta el dominio legítimo %s (%s)', (href, provider, expectedHost) => {
  expect(providerLink(href, provider)?.hostname).toBe(expectedHost);
});