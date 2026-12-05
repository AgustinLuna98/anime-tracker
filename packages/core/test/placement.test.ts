import { describe, expect, it, vi } from 'vitest';
import { episodeName, findEpisodeByTitle, findSeason, hasAired, overflowToSequel, placeEpisode, type Media } from '../src/index.ts';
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

describe('revisión fix secuelas: sin falsos positivos', () => {
  it('ensayo 5 · la numeración corrida no cae en una secuela anunciada (NOT_YET_RELEASED)', async () => {
    const [s1, s2] = chain({ episodes: 12 }, { episodes: null, status: 'NOT_YET_RELEASED' });
    const list = [s1!, s2!];
    expect(await placeEpisode(s1!, { title: 'New Thing', number: 1, absolute: 13, seasonTitle: null }, fetcher(list))).toBeNull();
    expect(await placeEpisode(s1!, { title: 'New Thing', number: 13, absolute: 13, seasonTitle: null }, fetcher(list))).toBeNull();
  });

  it('ensayo 6 · el número no pasa a una secuela anunciada: queda en el total (y la extensión pide revisarlo)', async () => {
    const [s1, s2] = chain({ episodes: 12 }, { episodes: null, status: 'NOT_YET_RELEASED' });
    const placed = await placeEpisode(s1!, { title: 'New Thing', number: 13, seasonTitle: null }, fetcher([s1!, s2!]));
    expect(placed).toMatchObject({ media: { id: s1!.id }, episode: 13, via: 'number' });
  });

  it('no ubica episodios que AniList todavía no emitió', async () => {
    const now = Date.parse('2026-12-05T12:00:00Z');
    const next = { episode: 11, airingAt: Math.floor(Date.parse('2026-12-12T14:00:00Z') / 1000), timeUntilAiring: 0 };
    const [s1, s2] = chain({ episodes: 12 }, { episodes: null, status: 'RELEASING', nextAiringEpisode: next });
    const hint = { title: 'Future', number: 3, absolute: 23, seasonTitle: null };
    expect(await placeEpisode(s1!, hint, fetcher([s1!, s2!]), { now })).toBeNull();
    expect(await placeEpisode(s1!, { ...hint, absolute: 22 }, fetcher([s1!, s2!]), { now })).toMatchObject({ media: { id: s2!.id }, episode: 10 });
    expect(hasAired(s2!, 11, now)).toBe(false);
    expect(hasAired(s2!, 11, Date.parse('2026-12-12T15:00:00Z'))).toBe(true);
  });

  it('una asociación tentativa no se marca solo por el número (ensayos 1 y 2)', async () => {
    const [only] = chain({ episodes: 12 });
    const hint = { title: 'Some Episode', number: 1, seasonTitle: 'Show Season 2' };
    expect(await placeEpisode(only!, hint, fetcher([only!]), { requireEvidence: true })).toBeNull();
    // Sin la marca de tentativa sigue funcionando como antes.
    expect(await placeEpisode(only!, hint, fetcher([only!]))).toMatchObject({ media: { id: only!.id }, episode: 1 });
  });

  it('overflowToSequel: solo la secuela inmediata, ya emitida y dentro de su total', async () => {
    const [s1, s2, s3] = chain({ episodes: 12 }, { episodes: 12 }, { episodes: null, status: 'NOT_YET_RELEASED' });
    const list = [s1!, s2!, s3!];
    expect(await overflowToSequel(s1!, 14, fetcher(list))).toMatchObject({ media: { id: s2!.id }, episode: 2, via: 'overflow' });
    expect(await overflowToSequel(s1!, 30, fetcher(list))).toBeNull();
    expect(await overflowToSequel(s2!, 13, fetcher(list))).toBeNull();
    expect(await overflowToSequel(s1!, 5, fetcher(list))).toBeNull();
  });
});

describe('reprueba QA · B-SEC-2: ninguna salida por número marca lo que no salió', () => {
  const now = Date.parse('2026-12-05T12:00:00Z');

  it('A · Crunchyroll "Season 2 ep 1" y la S2 anunciada: findSeason no la elige y el número no la marca', async () => {
    const [s1, s2] = chain({ romaji: 'Waiting Show', episodes: 12 }, { romaji: 'Waiting Show Season 2', episodes: null, status: 'NOT_YET_RELEASED' });
    const list = [s1!, s2!];
    expect(await findSeason(s1!, 2, fetcher(list))).toMatchObject({ media: { id: s1!.id }, exact: false });
    // Aunque la S2 anunciada llegue como asociación (p. ej. de una versión anterior), el atajo sin nombre no la marca.
    expect(await placeEpisode(s2!, { title: null, number: 1, seasonTitle: null }, fetcher(list), { now })).toBeNull();
    expect(await placeEpisode(s2!, { title: 'Prologue', number: 1, seasonTitle: null }, fetcher(list), { now })).toBeNull();
  });

  it('B · un seasonTitle igual al de la S2 anunciada no salta a ella: queda en la S1', async () => {
    const [s1, s2] = chain({ romaji: 'Waiting Show', episodes: 12 }, { romaji: 'Waiting Show Season 2', episodes: null, status: 'NOT_YET_RELEASED' });
    const placed = await placeEpisode(s1!, { title: 'Prologue', number: 1, seasonTitle: 'Waiting Show Season 2' }, fetcher([s1!, s2!]), { now });
    expect(placed).toMatchObject({ media: { id: s1!.id }, episode: 1, via: 'number' });
  });

  it('C · S2 en emisión con el ep 11 dentro de 5 días: la numeración relativa no lo marca (el 10 sí)', async () => {
    const next = { episode: 11, airingAt: Math.floor(now / 1000) + 5 * 86_400, timeUntilAiring: 5 * 86_400 };
    const [s1, s2] = chain({ episodes: 12 }, { episodes: null, status: 'RELEASING', nextAiringEpisode: next });
    const list = [s1!, s2!];
    expect(await placeEpisode(s2!, { title: 'Eleven', number: 11, seasonTitle: null }, fetcher(list), { now })).toBeNull();
    expect(await placeEpisode(s2!, { title: null, number: 11, seasonTitle: null }, fetcher(list), { now })).toBeNull();
    expect(await placeEpisode(s2!, { title: 'Ten', number: 10, seasonTitle: null }, fetcher(list), { now })).toMatchObject({ media: { id: s2!.id }, episode: 10, via: 'number' });
    expect(await placeEpisode(s2!, { title: null, number: 10, seasonTitle: null }, fetcher(list), { now })).toMatchObject({ episode: 10, via: 'number' });
  });

  it('una secuela en emisión sí se elige en findSeason', async () => {
    const [s1, s2] = chain({ episodes: 12 }, { episodes: null, status: 'RELEASING' });
    expect(await findSeason(s1!, 2, fetcher([s1!, s2!]))).toMatchObject({ media: { id: s2!.id }, exact: true });
  });
});
