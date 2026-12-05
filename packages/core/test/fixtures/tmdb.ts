/*
 * Respuestas de TMDB armadas a mano con la forma de la API v3 (search/tv, search/movie
 * y watch/providers). Sin un token no se pudieron guardar respuestas reales: cuando
 * Agustín conecte el suyo, conviene reemplazarlas. Los ids de TMDB de Frieren y Hunter
 * x Hunter salen del mapeo de Fribb (anime-lists); los demás son de ejemplo.
 */

export const tv = (o: { id: number; name: string; original: string; date: string; lang?: string; genres?: number[] }) => ({
  id: o.id,
  name: o.name,
  original_name: o.original,
  original_language: o.lang ?? 'ja',
  genre_ids: o.genres ?? [16, 10759],
  first_air_date: o.date,
  poster_path: `/p${o.id}.jpg`,
  popularity: 50,
});

export const movie = (o: { id: number; title: string; original: string; date: string; lang?: string; genres?: number[] }) => ({
  id: o.id,
  title: o.title,
  original_title: o.original,
  original_language: o.lang ?? 'ja',
  genre_ids: o.genres ?? [16, 18],
  release_date: o.date,
  poster_path: `/m${o.id}.jpg`,
});

export const FRIEREN_TV = tv({ id: 209867, name: 'Frieren', original: '葬送のフリーレン', date: '2023-09-29', genres: [16, 10759, 10765] });
export const HXH_2011_TV = tv({ id: 46298, name: 'Hunter x Hunter', original: 'HUNTER×HUNTER', date: '2011-10-02' });
export const HXH_1999_TV = tv({ id: 45952, name: 'Hunter x Hunter', original: 'HUNTER×HUNTER', date: '1999-10-16' });
export const FRUITS_2019_TV = tv({ id: 900001, name: 'Fruits Basket', original: 'フルーツバスケット', date: '2019-04-06', genres: [16, 18] });
export const FRUITS_2001_TV = tv({ id: 900002, name: 'Fruits Basket', original: 'フルーツバスケット', date: '2001-07-05', genres: [16, 18] });
export const BEBOP_ANIME_TV = tv({ id: 900003, name: 'Cowboy Bebop', original: 'カウボーイビバップ', date: '1998-04-03' });
export const BEBOP_LIVE_TV = tv({ id: 900004, name: 'Cowboy Bebop', original: 'Cowboy Bebop', date: '2021-11-19', lang: 'en', genres: [10759, 18] });
export const YOUR_NAME_MOVIE = movie({ id: 900005, title: 'Your Name.', original: '君の名は。', date: '2016-08-26', genres: [16, 10749, 18] });

export const search = (...results: unknown[]) => ({ page: 1, results, total_pages: 1, total_results: results.length });

export const provider = (id: number, name: string, priority = 1) => ({ provider_id: id, provider_name: name, logo_path: `/logo${id}.png`, display_priority: priority });

/** watch/providers de Frieren con Argentina (y otra región para ver que no se mezcla). */
export const FRIEREN_PROVIDERS = {
  id: 209867,
  results: {
    AR: {
      link: 'https://www.themoviedb.org/tv/209867-sousou-no-frieren/watch?locale=AR',
      flatrate: [provider(283, 'Crunchyroll', 1), provider(8, 'Netflix', 2)],
      buy: [provider(2, 'Apple TV', 5), provider(8, 'Netflix', 9)],
    },
    US: { link: 'https://www.themoviedb.org/tv/209867/watch?locale=US', flatrate: [provider(15, 'Hulu', 1)] },
  },
};

/** Una serie sin datos para Argentina. */
export const NO_AR_PROVIDERS = { id: 900003, results: { US: { link: 'https://www.themoviedb.org/tv/900003/watch?locale=US', flatrate: [provider(15, 'Hulu', 1)] } } };
