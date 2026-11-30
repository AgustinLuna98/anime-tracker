import { describe, expect, it } from 'vitest';
import { canFinish, canMarkWatched, maxProgress, progressUpdate, watchedUpdate } from '../src/index.ts';
import { makeMedia } from './fixtures.ts';

const airing = (next: number, episodes: number | null = null) =>
  makeMedia({ episodes, status: 'RELEASING', nextAiringEpisode: { episode: next, airingAt: 0, timeUntilAiring: 0 } });

describe('maxProgress', () => {
  it('es el total, o lo emitido si está en emisión, o null sin dato', () => {
    expect(maxProgress(makeMedia({ episodes: 12 }))).toBe(12);
    expect(maxProgress(airing(8))).toBe(7);
    expect(maxProgress(airing(8, 12))).toBe(7);
    expect(maxProgress(makeMedia({ episodes: null }))).toBeNull();
  });
});

describe('progressUpdate', () => {
  const twelve = makeMedia({ episodes: 12 });

  it('con total conocido, guarda el capítulo y completa al llegar al total', () => {
    expect(progressUpdate(twelve, 5)).toEqual({ status: 'CURRENT', progress: 5 });
    expect(progressUpdate(twelve, 12)).toEqual({ status: 'COMPLETED', progress: 12 });
  });

  it('ajusta al rango en vez de guardar algo imposible', () => {
    expect(progressUpdate(twelve, 40)).toEqual({ status: 'COMPLETED', progress: 12 });
    expect(progressUpdate(twelve, -3)).toEqual({ status: 'CURRENT', progress: 0 });
  });

  it('no acepta un número que no sea entero', () => {
    expect(progressUpdate(twelve, Number.NaN)).toBeNull();
    expect(progressUpdate(twelve, 4.5)).toBeNull();
    expect(progressUpdate(twelve, Number.POSITIVE_INFINITY)).toBeNull();
  });

  it('en emisión no pasa de lo emitido ni completa', () => {
    expect(progressUpdate(airing(8), 9)).toEqual({ status: 'CURRENT', progress: 7 });
    expect(progressUpdate(airing(8, 12), 12)).toEqual({ status: 'CURRENT', progress: 7 });
  });

  it('nunca baja de lo que ya tenías por el tope de emisión (Netflix puede ir adelantado)', () => {
    expect(progressUpdate(airing(8), 11, 10)).toEqual({ status: 'CURRENT', progress: 10 });
    expect(progressUpdate(airing(8), 5, 10)).toEqual({ status: 'CURRENT', progress: 5 });
    expect(progressUpdate(airing(8), 9, 3)).toEqual({ status: 'CURRENT', progress: 7 });
  });

  it('sin total ni emisión no hay tope', () => {
    expect(progressUpdate(makeMedia({ episodes: null }), 30)).toEqual({ status: 'CURRENT', progress: 30 });
  });
});

describe('watchedUpdate', () => {
  it('con total lo completa entero', () => {
    expect(watchedUpdate(makeMedia({ episodes: 24 }))).toEqual({ status: 'COMPLETED', progress: 24 });
  });

  it('en emisión te deja al día, sin completar', () => {
    expect(watchedUpdate(airing(8))).toEqual({ status: 'CURRENT', progress: 7 });
    expect(watchedUpdate(airing(8, 12))).toEqual({ status: 'CURRENT', progress: 7 });
  });

  it('sin ningún dato lo completa con 0', () => {
    expect(watchedUpdate(makeMedia({ episodes: null }))).toEqual({ status: 'COMPLETED', progress: 0 });
  });
});

const unscheduled = (status: string, episodes: number | null = 24) => makeMedia({ status, episodes, nextAiringEpisode: null });

describe('canFinish', () => {
  it('solo con total conocido y fuera de emisión', () => {
    expect(canFinish(makeMedia({ episodes: 12 }))).toBe(true);
    expect(canFinish(makeMedia({ episodes: null }))).toBe(false);
    expect(canFinish(airing(8, 12))).toBe(false);
  });

  it('en emisión o en pausa aunque AniList no tenga fecha del próximo', () => {
    expect(canFinish(unscheduled('RELEASING'))).toBe(false);
    expect(canFinish(unscheduled('HIATUS'))).toBe(false);
  });
});

describe('canMarkWatched', () => {
  it('se puede en un toque si terminó o si se sabe cuánto salió', () => {
    expect(canMarkWatched(makeMedia({ episodes: 12 }))).toBe(true);
    expect(canMarkWatched(makeMedia({ episodes: null }))).toBe(true);
    expect(canMarkWatched(airing(8))).toBe(true);
  });

  it('no, si está en emisión y no se sabe cuánto salió (hay que decir hasta qué ep)', () => {
    expect(canMarkWatched(unscheduled('RELEASING'))).toBe(false);
    expect(canMarkWatched(unscheduled('HIATUS', null))).toBe(false);
  });
});
