import { describe, expect, it } from 'vitest';
import {
  ROW_SIZE,
  buildRows,
  buildTasteProfile,
  filterRow,
  genreLabel,
  genresToFetch,
  isRecommendable,
  passesScore,
  resumeReason,
  seasonIndex,
  type ProfileEntry,
  type RecMedia,
  type TasteProfile,
} from '../src/index.ts';
import { makeEntry, makeRecMedia } from './fixtures.ts';

const listOf = (...entries: ProfileEntry[]) => new Map(entries.map((e) => [e.mediaId, e]));
const prequel = (id: number, format = 'TV') => ({
  relations: { edges: [{ relationType: 'PREQUEL', node: { id, format, type: 'ANIME' } }] },
});
const profile = (weights: Record<string, number>, favorites: number[] = []): TasteProfile => ({
  weights,
  topGenres: Object.keys(weights),
  favorites,
});
const ids = (items: { media: RecMedia }[]) => items.map((i) => i.media.id);

describe('isRecommendable', () => {
  it('descarta lo que ya está en la lista salvo los pendientes', () => {
    for (const status of ['COMPLETED', 'DROPPED', 'REPEATING', 'CURRENT', 'PAUSED'] as const) {
      const entry = makeEntry(status);
      expect(isRecommendable(entry.media, listOf(entry)), status).toBe(false);
    }
    const planned = makeEntry('PLANNING');
    expect(isRecommendable(planned.media, listOf(planned))).toBe(true);
    expect(isRecommendable(makeRecMedia(), listOf())).toBe(true);
  });

  it('descarta adultos, lo que no salió y formatos que no son TV, TV corta, ONA ni película', () => {
    expect(isRecommendable(makeRecMedia({ isAdult: true }), listOf())).toBe(false);
    expect(isRecommendable(makeRecMedia({ status: 'NOT_YET_RELEASED' }), listOf())).toBe(false);
    expect(isRecommendable(makeRecMedia({ format: 'SPECIAL' }), listOf())).toBe(false);
    expect(isRecommendable(makeRecMedia({ format: 'OVA' }), listOf())).toBe(false);
    for (const format of ['TV', 'TV_SHORT', 'ONA', 'MOVIE']) {
      expect(isRecommendable(makeRecMedia({ format }), listOf()), format).toBe(true);
    }
  });

  it('descarta una secuela si no terminaste la precuela', () => {
    const s1 = makeEntry('CURRENT', {}, { progress: 3 });
    expect(isRecommendable(makeRecMedia(prequel(s1.mediaId)), listOf(s1))).toBe(false);
    expect(isRecommendable(makeRecMedia(prequel(99_999)), listOf())).toBe(false);
  });

  it('acepta una secuela si terminaste la precuela', () => {
    const s1 = makeEntry('COMPLETED');
    expect(isRecommendable(makeRecMedia(prequel(s1.mediaId)), listOf(s1))).toBe(true);
  });

  it('ignora precuelas que son especiales u OVA', () => {
    expect(isRecommendable(makeRecMedia(prequel(99_998, 'OVA')), listOf())).toBe(true);
  });
});

describe('seasonIndex', () => {
  it('es 1 si no tiene precuela', () => {
    expect(seasonIndex(makeRecMedia(), listOf())).toBe(1);
  });

  it('es 2 si la precuela completada no tiene precuela', () => {
    const s1 = makeEntry('COMPLETED');
    expect(seasonIndex(makeRecMedia(prequel(s1.mediaId)), listOf(s1))).toBe(2);
  });

  it('sigue la cadena dentro de tu lista', () => {
    const s1 = makeEntry('COMPLETED');
    const s2 = makeEntry('COMPLETED', prequel(s1.mediaId));
    expect(seasonIndex(makeRecMedia(prequel(s2.mediaId)), listOf(s1, s2))).toBe(3);
  });

  it('es null si la precuela no está en tu lista o es una película', () => {
    expect(seasonIndex(makeRecMedia(prequel(99_997)), listOf())).toBeNull();
    expect(seasonIndex(makeRecMedia({ format: 'MOVIE' }), listOf())).toBeNull();
  });
});

describe('buildRows', () => {
  it('"Para vos" pone primero lo que más se parece a tus géneros aunque tenga menos puntaje', () => {
    const action = makeRecMedia({ genres: ['Action'], averageScore: 70 });
    const romance = makeRecMedia({ genres: ['Romance'], averageScore: 90 });
    const rows = buildRows({
      profile: profile({ Action: 0.9, Romance: 0.1 }),
      list: [],
      recommendations: [],
      genreRows: { Action: [action], Romance: [romance] },
    });
    expect(ids(rows.forYou)).toEqual([action.id, romance.id]);
    expect(rows.forYou[1]!.reason).toBe('Te gusta Romance');
  });

  it('"Para vos" usa las recomendaciones de tus favoritos, sin repetir, con el motivo', () => {
    const frieren = makeEntry('COMPLETED', { romaji: 'Frieren', genres: ['Fantasy'] });
    const other = makeEntry('COMPLETED', { romaji: 'Otro', genres: ['Fantasy'] });
    const rec = makeRecMedia({ genres: ['Fantasy', 'Drama'], averageScore: 80 });
    const plain = makeRecMedia({ genres: ['Fantasy', 'Drama'], averageScore: 80 });
    const rows = buildRows({
      profile: profile({ Fantasy: 0.6, Drama: 0.4 }, [frieren.mediaId, other.mediaId]),
      list: [frieren, other],
      recommendations: [
        { sourceId: other.mediaId, rating: 10, media: rec },
        { sourceId: frieren.mediaId, rating: 60, media: rec },
      ],
      genreRows: { Fantasy: [rec, plain], Drama: [plain] },
    });
    expect(ids(rows.forYou)).toEqual([rec.id, plain.id]);
    expect(rows.forYou[0]!.reason).toBe('Porque te gustó Frieren');
    expect(rows.forYou[1]!.reason).toBe('Te gusta Fantasía y Drama');
  });

  it('"Para vos" no trae lo que ya viste y marca los pendientes', () => {
    const seen = makeEntry('COMPLETED', { genres: ['Action'] });
    const planned = makeEntry('PLANNING', { genres: ['Action'] });
    const rows = buildRows({
      profile: profile({ Action: 1 }),
      list: [seen, planned],
      recommendations: [],
      genreRows: { Action: [seen.media, planned.media] },
    });
    expect(ids(rows.forYou)).toEqual([planned.mediaId]);
    expect(rows.forYou[0]!.planned).toBe(true);
  });

  it('las filas guardan más de lo que se ve para que los filtros no las vacíen', () => {
    const many = Array.from({ length: 30 }, () => makeRecMedia({ genres: ['Action'] }));
    const rows = buildRows({ profile: profile({ Action: 1 }), list: [], recommendations: [], genreRows: { Action: many } });
    expect(rows.byGenre[0]!.items).toHaveLength(30);
    expect(rows.forYou.length).toBeGreaterThan(ROW_SIZE);
    expect(filterRow(rows.forYou, () => true)).toHaveLength(ROW_SIZE);
  });

  it('"Para retomar" trae solo lo que dejaste por la mitad, primero lo que menos te falta', () => {
    const far = makeEntry('CURRENT', { genres: ['Action'], episodes: 24 }, { progress: 2 });
    const close = makeEntry('PAUSED', { genres: ['Action'], episodes: 24 }, { progress: 22 });
    const done = makeEntry('CURRENT', { genres: ['Action'], episodes: 12 }, { progress: 12 });
    const completed = makeEntry('COMPLETED', { genres: ['Action'] });
    const rows = buildRows({ profile: profile({ Action: 1 }), list: [far, close, done, completed], recommendations: [], genreRows: {} });
    expect(ids(rows.resume)).toEqual([close.mediaId, far.mediaId]);
    expect(rows.resume[0]).toMatchObject({ progress: 22, reason: 'Vas por el ep 22 de 24' });
  });

  it('"Para retomar" con una serie en emisión usa los episodios que ya salieron', () => {
    const airing = makeEntry(
      'CURRENT',
      { episodes: null, nextAiringEpisode: { episode: 8, airingAt: 0, timeUntilAiring: 0 } },
      { progress: 4 },
    );
    const caughtUp = makeEntry(
      'CURRENT',
      { episodes: null, nextAiringEpisode: { episode: 5, airingAt: 0, timeUntilAiring: 0 } },
      { progress: 4 },
    );
    const rows = buildRows({ profile: profile({}), list: [airing, caughtUp], recommendations: [], genreRows: {} });
    expect(ids(rows.resume)).toEqual([airing.mediaId]);
    expect(rows.resume[0]!.reason).toBe('Vas por el ep 4 de ?');
  });

  it('una fila por género principal, sin lo no recomendable', () => {
    const seen = makeEntry('COMPLETED', { genres: ['Drama'] });
    const a = makeRecMedia({ genres: ['Action'], averageScore: 86 });
    const d = makeRecMedia({ genres: ['Drama'] });
    const rows = buildRows({
      profile: profile({ Action: 0.6, Drama: 0.4 }),
      list: [seen],
      recommendations: [],
      genreRows: { Action: [a], Drama: [seen.media, d], Comedy: [makeRecMedia()] },
    });
    expect(rows.byGenre.map((r) => [r.genre, ids(r.items)])).toEqual([
      ['Action', [a.id]],
      ['Drama', [d.id]],
    ]);
    expect(rows.byGenre[0]!.items[0]!.reason).toBe('★ 86 en AniList');
  });

  it('con el perfil vacío, "Para vos" son los mejor puntuados y no hay filas por género', () => {
    const empty = buildTasteProfile([]);
    const low = makeRecMedia({ genres: ['Action'], averageScore: 60 });
    const high = makeRecMedia({ genres: ['Drama'], averageScore: 90 });
    const rows = buildRows({ profile: empty, list: [], recommendations: [], genreRows: { Action: [low], Drama: [high] } });
    expect(ids(rows.forYou)).toEqual([high.id, low.id]);
    expect(rows.forYou[0]!.reason).toBe('★ 90 en AniList');
    expect(rows.byGenre).toEqual([]);
    expect(rows.resume).toEqual([]);
    expect(genresToFetch(empty).length).toBeGreaterThan(0);
    expect(genresToFetch(profile({ Action: 1 }))).toEqual(['Action']);
  });

  it('da el número de temporada a cada recomendación', () => {
    const s1 = makeEntry('COMPLETED', { genres: ['Action'] });
    const s2 = makeRecMedia({ genres: ['Action'], ...prequel(s1.mediaId) });
    const rows = buildRows({ profile: profile({ Action: 1 }), list: [s1], recommendations: [], genreRows: { Action: [s2] } });
    expect(rows.forYou[0]!.seasonIndex).toBe(2);
  });
});

describe('resumeReason', () => {
  it('dice por qué capítulo vas, con "?" si no se sabe el total', () => {
    expect(resumeReason(7, 12)).toBe('Vas por el ep 7 de 12');
    expect(resumeReason(3, null)).toBe('Vas por el ep 3 de ?');
  });
});

describe('passesScore', () => {
  it('filtra por el puntaje promedio de AniList', () => {
    expect(passesScore(makeRecMedia({ averageScore: 75 }), 70)).toBe(true);
    expect(passesScore(makeRecMedia({ averageScore: 75 }), 80)).toBe(false);
  });

  it('sin puntaje pasa solo con "Todos"', () => {
    expect(passesScore(makeRecMedia({ averageScore: null }), 0)).toBe(true);
    expect(passesScore(makeRecMedia({ averageScore: null }), 60)).toBe(false);
  });
});

describe('genreLabel', () => {
  it('traduce los géneros conocidos y deja los demás', () => {
    expect(genreLabel('Action')).toBe('Acción');
    expect(genreLabel('Slice of Life')).toBe('Recuentos de la vida');
    expect(genreLabel('Ecchi')).toBe('Ecchi');
  });
});
