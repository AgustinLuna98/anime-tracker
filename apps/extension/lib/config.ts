/**
 * Dónde vive tu app. La extensión lee de ahí tu sesión de AniList, así no
 * tenés que iniciar sesión dos veces. Si publicás la app en otro lado,
 * agregá la dirección acá (y en `matches` hace falta un * al final).
 */
export const APP_MATCHES = [
  'https://agustinluna98.github.io/anime-tracker/*',
  'http://localhost:5173/*',
  'http://localhost:4173/*',
];

export const APP_URL = 'https://agustinluna98.github.io/anime-tracker/';

/** Porcentaje del video a partir del cual damos el episodio por visto. */
export const WATCHED_THRESHOLD = 0.85;
