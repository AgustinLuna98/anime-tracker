import { describe, expect, it, vi } from 'vitest';
import { episodeName, findEpisodeByTitle, placeEpisode, type Media } from '../src/index.ts';
import { makeMedia, type MediaOverrides } from './fixtures.ts';

const eps = (...titles: string[]) => titles.map((title) => ({ title, thumbnail: null, url: null, site: 'Crunchyroll' }));

/** Una cadena de temporadas unidas por SEQUEL/PREQUEL, como en AniList. */
function chain(...seasons: MediaOverrides[]): Media[] {
  const list = seasons.map((s, i) => makeMedia({ id: 100 + i, ...s }));
  list.forEach((m, i) => {
    const edges = [];
    if (list[i + 1]) edges.push({ relationType: 'SEQUEL', node: { id: list[i + 1]!.id, format: 'TV', type: 'ANIME' } });
    if (list[i - 1]) edges.push({ relationType: 'PREQUEL', node: { id: list[i - 1]!.id, format: 'TV', type: 'ANIME' } });
    m.relations = { edges };
  });
  return list;
}

const fetcher = (list: Media[]) => vi.fn(async (id: number) => list.find((m) => m.id === id)!);

describe('episodeName', () => {
  it('saca el "Episode 5 -" de adelante', () => {
    expect(episodeName('Episode 5 - The Hero\'s Party')).toBe('the hero s party');
    expect(episodeName('E5 - The Hero\'s Party')).toBe('the hero s party');
    expect(episodeName('The Hero\'s Party')).toBe('the hero s party');
  });
});

describe('findEpisodeByTitle', () => {
  it('encuentra el número aunque AniList numere desde el 13', () => {
    const m = makeMedia({ streamingEpisodes: eps('Episode 13 - Dawn', 'Episode 14 - The Long Night Begins', 'Episode 15 - Ashes') });
    expect(findEpisodeByTitle(m, 'The Long Night Begins')).toBe(2);
    expect(findEpisodeByTitle(m, 'Something else entirely')).toBeNull();
  });
  it('los nombres cortos tienen que ser iguales', () => {
    const m = makeMedia({ streamingEpisodes: eps('Episode 1 - Fire', 'Episode 2 - Fires') });
    expect(findEpisodeByTitle(m, 'Fires')).toBe(2);
    expect(findEpisodeByTitle(m, 'Fired')).toBeNull();
  });
});

describe('placeEpisode', () => {
  it('ubica por nombre en la secuela aunque Crunchyroll diga temporada 1 ep 13', async () => {
    const [s1, s2] = chain(
      { episodes: 12, streamingEpisodes: eps('Episode 1 - A New Journey', 'Episode 2 - The Village') },
      { episodes: 12, streamingEpisodes: eps('Episode 1 - Return of the King', 'Episode 2 - The Northern Pass') },
    );
    const fetchById = fetcher([s1!, s2!]);
    const placed = await placeEpisode(s1!, { title: 'The Northern Pass', number: 14, seasonTitle: null }, fetchById);
    expect(placed).toMatchObject({ media: { id: s2!.id }, episode: 2, via: 'title' });
  });

  it('ubica por nombre en la precuela si la asociación quedó una temporada adelantada', async () => {
    const [s1, s2] = chain(
      { episodes: 12, streamingEpisodes: eps('Episode 1 - A New Journey', 'Episode 2 - The Village') },
      { episodes: 12, streamingEpisodes: [] },
    );
    const placed = await placeEpisode(s2!, { title: 'The Village', number: 2, seasonTitle: null }, fetcher([s1!, s2!]));
    expect(placed).toMatchObject({ media: { id: s1!.id }, episode: 2, via: 'title' });
  });

  it('sin nombre conocido, si el número pasa el total sigue en la secuela', async () => {
    const [s1, s2] = chain({ episodes: 12 }, { episodes: 12 });
    const placed = await placeEpisode(s1!, { title: 'Unknown', number: 15, seasonTitle: null }, fetcher([s1!, s2!]));
    expect(placed).toMatchObject({ media: { id: s2!.id }, episode: 3, via: 'overflow' });
  });

  it('numeración corrida desde la primera temporada usa el número de Crunchyroll', async () => {
    const [s1, s2] = chain({ episodes: 12 }, { episodes: 12 });
    const placed = await placeEpisode(s1!, { title: null, number: 2, absolute: 14, seasonTitle: null }, fetcher([s1!, s2!]));
    expect(placed).toMatchObject({ media: { id: s2!.id }, episode: 2 });
  });

  it('en una temporada posterior cuenta desde el comienzo de la temporada de Crunchyroll', async () => {
    const [s1, s2] = chain({ episodes: 12 }, { episodes: 12 });
    const placed = await placeEpisode(s2!, { title: null, number: 2, absolute: 14, seasonTitle: null }, fetcher([s1!, s2!]));
    expect(placed).toMatchObject({ media: { id: s2!.id }, episode: 2, via: 'absolute' });
  });

  it('usa el nombre de la temporada para elegir entre las vecinas', async () => {
    const [s1, s2, s3] = chain(
      { romaji: 'Demon Hunter', episodes: 26 },
      { romaji: 'Demon Hunter: Mugen Train Arc', english: 'Demon Hunter Mugen Train Arc', episodes: 7 },
      { romaji: 'Demon Hunter: Entertainment District Arc', english: 'Demon Hunter Entertainment District Arc', episodes: 11 },
    );
    const placed = await placeEpisode(
      s2!,
      { title: 'Some episode', number: 3, seasonTitle: 'Demon Hunter Entertainment District Arc' },
      fetcher([s1!, s2!, s3!]),
    );
    expect(placed).toMatchObject({ media: { id: s3!.id }, episode: 3 });
  });

  it('se queda donde está si el número entra y no hay nombre', async () => {
    const [s1, s2] = chain({ episodes: 12 }, { episodes: 12 });
    const fetchById = fetcher([s1!, s2!]);
    expect(await placeEpisode(s1!, { title: null, number: 5, seasonTitle: null }, fetchById)).toMatchObject({
      media: { id: s1!.id },
      episode: 5,
      via: 'number',
    });
    expect(fetchById).not.toHaveBeenCalled();
  });

  it('devuelve null sin nombre ni número', async () => {
    const [s1] = chain({ episodes: 12 });
    expect(await placeEpisode(s1!, { title: null, number: null, seasonTitle: null }, fetcher([s1!]))).toBeNull();
  });
});
