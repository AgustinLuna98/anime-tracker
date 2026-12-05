import { describe, expect, it, vi } from 'vitest';
import { crunchyrollEpisodeInfo, findSeason, placeEpisode, type EpisodeHint, type Media } from '../src/index.ts';
import { ANILIST_CHAINS } from './fixtures/anilist-chains.ts';
import { blackClover171, blackCloverRelative1 } from './fixtures/crunchyroll-black-clover.ts';

/*
 * Series largas con datos reales de AniList (ver fixtures/anilist-chains.ts).
 * Reproduce el caso de Black Clover Season 2: la secuela en emisión no tiene
 * streamingEpisodes y Crunchyroll la numera 171, 172...
 */

const all = Object.values(ANILIST_CHAINS).flat();
const byId = (id: number) => all.find((m) => m.id === id)!;

/** Como fetchMediaWithEpisodes; lo que no está en los datos es una secuela anunciada sin datos. */
const fetcher = () =>
  vi.fn(async (id: number): Promise<Media> => {
    const found = all.find((m) => m.id === id);
    if (found) return found;
    return { ...byId(195604), id, status: 'NOT_YET_RELEASED', episodes: null, streamingEpisodes: [], airingSchedule: { nodes: [] }, relations: { edges: [] } };
  });

const at = (iso: string) => Math.floor(Date.parse(iso) / 1000);

/** El hint que arma la extensión con un episodio de Crunchyroll (número desde 1 y el corrido aparte). */
function hintFrom(info: NonNullable<ReturnType<typeof crunchyrollEpisodeInfo>>, seasonStart: number): EpisodeHint {
  const n = info.episodeNumber!;
  const continues = seasonStart > 1 && n >= seasonStart;
  return {
    title: info.episodeTitle,
    number: continues ? n - (seasonStart - 1) : n,
    absolute: continues ? n : null,
    seasonTitle: info.seasonTitle,
    seriesTitle: info.seriesTitle,
    airDate: info.airDate ?? null,
  };
}

describe('Black Clover Season 2 (secuela en emisión sin streamingEpisodes)', () => {
  const bc171 = crunchyrollEpisodeInfo(blackClover171)!;
  const bc1 = crunchyrollEpisodeInfo(blackCloverRelative1)!;

  it('lee la fecha de emisión del episodio de Crunchyroll', () => {
    expect(bc171).toMatchObject({ seriesTitle: 'Black Clover', seasonNumber: 6, episodeNumber: 171, airDate: at('2026-10-03T15:00:00Z') });
  });

  it('la temporada 6 de Crunchyroll se pasa de la cadena de AniList (por eso pedía elegir a mano)', async () => {
    expect(await findSeason(byId(97940), 6, fetcher())).toMatchObject({ media: { id: 195604 }, exact: false });
  });

  it('el 171 de Crunchyroll es el ep 1 de "Black Clover 2nd Season", partiendo de cualquiera de las dos', async () => {
    const hint = hintFrom(bc171, 171);
    for (const anchor of [195604, 97940]) {
      expect(await placeEpisode(byId(anchor), hint, fetcher())).toMatchObject({ media: { id: 195604 }, episode: 1, via: 'absolute' });
    }
    const ep180 = { ...hint, title: 'Slash of the Unchosen', number: 10, absolute: 180, airDate: null };
    expect(await placeEpisode(byId(195604), ep180, fetcher())).toMatchObject({ media: { id: 195604 }, episode: 10 });
  });

  it('si Crunchyroll reinicia en 1, la fecha de emisión elige la secuela', async () => {
    const hint = { ...hintFrom(bc1, 1), seasonTitle: 'Black Clover' };
    expect(await placeEpisode(byId(97940), hint, fetcher())).toMatchObject({ media: { id: 195604 }, episode: 1, via: 'airdate' });
  });

  it('reiniciando en 1 y sin fecha, el nombre de la temporada elige la secuela', async () => {
    const hint = { ...hintFrom(bc1, 1), airDate: null };
    expect(await placeEpisode(byId(97940), hint, fetcher())).toMatchObject({ media: { id: 195604 }, episode: 1, via: 'number' });
  });

  it('sin fecha ni temporada reconocible no marca el ep 1 de la primera (que se llama "Asta and Yuno"): pregunta', async () => {
    const hint = { ...hintFrom(bc1, 1), airDate: null, seasonTitle: 'Black Clover' };
    expect(await placeEpisode(byId(97940), hint, fetcher())).toBeNull();
  });

  it('una fecha que no coincide con el número (doblaje semanas después) no se usa', async () => {
    const dub = { ...hintFrom(bc1, 1), airDate: at('2026-11-07T15:00:00Z'), seasonTitle: 'Black Clover' };
    expect(await placeEpisode(byId(97940), dub, fetcher())).toBeNull();
    const dubSeason2 = { ...dub, seasonTitle: 'Black Clover Season 2' };
    expect(await placeEpisode(byId(195604), dubSeason2, fetcher())).toMatchObject({ media: { id: 195604 }, episode: 1, via: 'number' });
  });

  it('si Crunchyroll siguiera todo en la temporada 1 (171 sin corte), pasa a la secuela', async () => {
    const hint: EpisodeHint = { title: 'The Battle Begins', number: 171, seasonTitle: 'Black Clover', seriesTitle: 'Black Clover' };
    expect(await placeEpisode(byId(97940), hint, fetcher())).toMatchObject({ media: { id: 195604 }, episode: 1, via: 'overflow' });
  });

  it('los episodios viejos se siguen ubicando por nombre', async () => {
    const hint: EpisodeHint = { title: 'The Faraway Future', number: 16, absolute: 170, seasonTitle: 'Black Clover', seriesTitle: 'Black Clover' };
    expect(await placeEpisode(byId(195604), hint, fetcher())).toMatchObject({ media: { id: 97940 }, episode: 170, via: 'title' });
  });
});

describe('otras series largas con secuela', () => {
  it('One Piece: la numeración corrida no cuenta la precuela de otro nombre (MONSTERS)', async () => {
    const hint: EpisodeHint = { title: 'Some New Egghead Episode', number: 65, absolute: 1150, seasonTitle: 'Egghead Island', seriesTitle: 'One Piece' };
    expect(await placeEpisode(byId(21), hint, fetcher())).toMatchObject({ media: { id: 21 }, episode: 1150, via: 'absolute' });
  });

  it('One Piece: su lista parcial de episodios usa el número del título, no la posición', async () => {
    const hint: EpisodeHint = { title: 'Scent of Danger! the Seventh Member Is Nico Robin!', number: 130, seasonTitle: null, seriesTitle: 'One Piece' };
    expect(await placeEpisode(byId(21), hint, fetcher())).toMatchObject({ media: { id: 21 }, episode: 130, via: 'title' });
  });

  it('Boruto: cuenta desde Boruto, no desde Naruto Shippuden', async () => {
    const series = 'BORUTO: NARUTO NEXT GENERATIONS';
    const late: EpisodeHint = { title: 'A Brand New Episode', number: 30, absolute: 250, seasonTitle: null, seriesTitle: series };
    expect(await placeEpisode(byId(97938), late, fetcher())).toMatchObject({ media: { id: 97938 }, episode: 250, via: 'absolute' });
    const first: EpisodeHint = { title: 'Boruto Uzumaki!', number: 1, seasonTitle: null, seriesTitle: series };
    expect(await placeEpisode(byId(97938), first, fetcher())).toMatchObject({ media: { id: 97938 }, episode: 1, via: 'title' });
  });

  it('Re:Zero: AniList repite los episodios de la 3.ª temporada en las anteriores; se ignoran y manda la numeración', async () => {
    const series = 'Re:ZERO -Starting Life in Another World-';
    // findSeason(S1, 3) cae en "2nd Season Part 2": de ahí parte la asociación.
    expect((await findSeason(byId(21355), 3, fetcher())).media.id).toBe(119661);
    const s3: EpisodeHint = { title: 'Theatrical Malice', number: 1, absolute: 51, seasonTitle: 'Re:ZERO Season 3', seriesTitle: series };
    expect(await placeEpisode(byId(119661), s3, fetcher())).toMatchObject({ media: { id: 163134 }, episode: 1, via: 'absolute' });
    const s4: EpisodeHint = { title: 'Something', number: 4, absolute: 70, seasonTitle: null, seriesTitle: series };
    expect(await placeEpisode(byId(163134), s4, fetcher())).toMatchObject({ media: { id: 189046 }, episode: 4 });
    const s2b: EpisodeHint = { title: null, number: 15, absolute: 40, seasonTitle: null, seriesTitle: series };
    expect(await placeEpisode(byId(108632), s2b, fetcher())).toMatchObject({ media: { id: 119661 }, episode: 2 });
  });

  it('Re:Zero sin numeración corrida: el nombre de la temporada elige la 3.ª aunque la asociada sea otra', async () => {
    const hint: EpisodeHint = {
      title: 'Theatrical Malice',
      number: 1,
      seasonTitle: 'Re:ZERO -Starting Life in Another World- Season 3',
      seriesTitle: 'Re:ZERO -Starting Life in Another World-',
    };
    expect(await placeEpisode(byId(119661), hint, fetcher())).toMatchObject({ media: { id: 163134 }, episode: 1 });
  });

  it('Dr. Stone: la temporada 3 de Crunchyroll llega a New World salteando el especial Ryuusui', async () => {
    expect(await findSeason(byId(105333), 3, fetcher())).toMatchObject({ media: { id: 131518 }, exact: true });
  });

  it('Dr. Stone: con la lista repetida en todas las temporadas, el ep 15 de New World va a la Part 2', async () => {
    const hint: EpisodeHint = { title: 'The Escape', number: 15, seasonTitle: 'Dr. STONE NEW WORLD', seriesTitle: 'Dr. STONE' };
    expect(await placeEpisode(byId(131518), hint, fetcher())).toMatchObject({ media: { id: 162670 }, episode: 4, via: 'overflow' });
  });
});
