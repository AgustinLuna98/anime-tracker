import { describe, expect, it } from 'vitest';
import { buildTasteProfile, entryWeight } from '../src/index.ts';
import { makeEntry } from './fixtures.ts';

describe('entryWeight', () => {
  it('completado pesa 1', () => {
    expect(entryWeight(makeEntry('COMPLETED', { episodes: 12 }))).toBe(1);
  });

  it('en curso o en pausa pesa progreso / episodios × 0,8', () => {
    expect(entryWeight(makeEntry('CURRENT', { episodes: 12 }, { progress: 6 }))).toBeCloseTo(0.4);
    expect(entryWeight(makeEntry('PAUSED', { episodes: 24 }, { progress: 6 }))).toBeCloseTo(0.2);
  });

  it('sin total de episodios asume 12', () => {
    expect(entryWeight(makeEntry('CURRENT', { episodes: null }, { progress: 6 }))).toBeCloseTo(0.4);
  });

  it('no pasa de 0,8 si el progreso supera los episodios', () => {
    expect(entryWeight(makeEntry('CURRENT', { episodes: null }, { progress: 30 }))).toBeCloseTo(0.8);
  });

  it('abandonado, pendiente y repitiendo no suman', () => {
    expect(entryWeight(makeEntry('DROPPED', {}, { progress: 5 }))).toBe(0);
    expect(entryWeight(makeEntry('PLANNING'))).toBe(0);
    expect(entryWeight(makeEntry('REPEATING', {}, { progress: 5 }))).toBe(0);
  });

  it('el puntaje propio multiplica por puntaje / 70', () => {
    expect(entryWeight(makeEntry('COMPLETED', {}, { score: 35 }))).toBeCloseTo(0.5);
    expect(entryWeight(makeEntry('COMPLETED', {}, { score: 0 }))).toBe(1);
  });
});

describe('buildTasteProfile', () => {
  it('reparte el peso de cada entrada entre sus géneros y normaliza a 1', () => {
    const profile = buildTasteProfile([
      makeEntry('COMPLETED', { genres: ['Action', 'Drama'], episodes: 12 }),
      makeEntry('CURRENT', { genres: ['Action'], episodes: 12 }, { progress: 6 }),
    ]);
    expect(profile.weights.Action).toBeCloseTo(1.4 / 2.4);
    expect(profile.weights.Drama).toBeCloseTo(1 / 2.4);
    expect(Object.values(profile.weights).reduce((a, b) => a + b, 0)).toBeCloseTo(1);
    expect(profile.topGenres).toEqual(['Action', 'Drama']);
  });

  it('los abandonados y pendientes no cambian el perfil', () => {
    const profile = buildTasteProfile([
      makeEntry('COMPLETED', { genres: ['Action'] }),
      makeEntry('DROPPED', { genres: ['Horror'] }, { progress: 10 }),
      makeEntry('PLANNING', { genres: ['Romance'] }),
    ]);
    expect(profile.weights).toEqual({ Action: 1 });
  });

  it('los géneros principales son hasta 5, cada uno con al menos 5 %', () => {
    const genres = ['A', 'B', 'C', 'D', 'E', 'F'];
    const entries = genres.flatMap((g, i) => Array.from({ length: 6 - i }, () => makeEntry('COMPLETED', { genres: [g] })));
    entries.push(makeEntry('CURRENT', { genres: ['Tiny'], episodes: 12 }, { progress: 1 }));
    const profile = buildTasteProfile(entries);
    expect(profile.topGenres).toEqual(['A', 'B', 'C', 'D', 'E']);
    expect(profile.weights.Tiny).toBeLessThan(0.05);

    const few = buildTasteProfile([
      ...Array.from({ length: 30 }, () => makeEntry('COMPLETED', { genres: ['Action'] })),
      makeEntry('COMPLETED', { genres: ['Drama'] }),
    ]);
    expect(few.topGenres).toEqual(['Action']);
  });

  it('favoritos: hasta 10 ids con más peso, sin los que no suman', () => {
    const completed = Array.from({ length: 12 }, (_, i) => makeEntry('COMPLETED', { genres: ['Action'] }, { score: 50 + i }));
    const current = makeEntry('CURRENT', { genres: ['Action'], episodes: 12 }, { progress: 3 });
    const dropped = makeEntry('DROPPED', { genres: ['Action'] });
    const profile = buildTasteProfile([current, dropped, ...completed]);
    expect(profile.favorites).toHaveLength(10);
    expect(profile.favorites[0]).toBe(completed[11]!.mediaId);
    expect(profile.favorites).not.toContain(dropped.mediaId);
    expect(profile.favorites).not.toContain(current.mediaId);
  });

  it('lista vacía o sin nada visto da un perfil vacío', () => {
    const empty = { weights: {}, topGenres: [], favorites: [] };
    expect(buildTasteProfile([])).toEqual(empty);
    expect(buildTasteProfile([makeEntry('PLANNING', { genres: ['Action'] })])).toEqual(empty);
  });
});
