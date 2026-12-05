import type { CrPanel } from '../../src/index.ts';

/*
 * Black Clover Season 2 en Crunchyroll (series GRE50KV36). De la página pública del
 * 5/12/2026 salen el id del episodio, el nombre ("The Battle Begins"), que se muestra
 * como E171, el nombre de la temporada, su número (seasonNumber 6 en los datos
 * estructurados de la página), la fecha (2026-10-03 15:00 UTC) y la duración. El id de
 * la temporada es inventado. Crunchyroll tiene 170 episodios repartidos en 4
 * temporadas "Black Clover" (1-51, 52-103, 104-154, 155-170) más un OVA.
 */
const base = {
  series_id: 'GRE50KV36',
  series_title: 'Black Clover',
  season_id: 'GSEASONBC2',
  season_title: 'Black Clover Season 2',
  duration_ms: 1_430_056,
};

/** Como está hoy: sigue la numeración de la serie (171, 172...). */
export const blackClover171: CrPanel = {
  id: 'GE00385472JAJP',
  type: 'episode',
  title: 'The Battle Begins',
  episode_metadata: {
    ...base,
    season_number: 6,
    episode: '171',
    episode_number: 171,
    sequence_number: 171,
    episode_air_date: '2026-10-03T15:00:00Z',
  },
};

/** La otra forma posible: "Season 2" que arranca en 1. */
export const blackCloverRelative1: CrPanel = {
  id: 'GE00385472JAJP',
  type: 'episode',
  title: 'The Battle Begins',
  episode_metadata: {
    ...base,
    season_number: 2,
    episode: '1',
    episode_number: 1,
    sequence_number: 1,
    episode_air_date: '2026-10-03T15:00:00Z',
  },
};
