import { describe, expect, it } from 'vitest';
import { findStreamingEpisode, parseEpisodeNumber, releasedEpisodes } from '../src/index.ts';

const ep = (title: string) => ({ title, thumbnail: `img-${title}`, url: null, site: 'Crunchyroll' });

describe('parseEpisodeNumber', () => {
  it('reconoce varios formatos', () => {
    expect(parseEpisodeNumber('Episode 5 - Hola')).toBe(5);
    expect(parseEpisodeNumber('Episodio 12 - Chau')).toBe(12);
    expect(parseEpisodeNumber('Capítulo 3')).toBe(3);
    expect(parseEpisodeNumber('Sin número')).toBeNull();
  });
});

describe('findStreamingEpisode', () => {
  it('encuentra por número aunque estén desordenados', () => {
    const list = [ep('Episode 3 - C'), ep('Episode 1 - A'), ep('Episode 2 - B')];
    expect(findStreamingEpisode(list, 2)?.title).toBe('Episode 2 - B');
  });
  it('compensa la numeración continua de temporadas', () => {
    const list = [ep('Episode 13 - A'), ep('Episode 14 - B'), ep('Episode 15 - C')];
    expect(findStreamingEpisode(list, 2)?.title).toBe('Episode 14 - B');
  });
  it('devuelve null si no existe', () => {
    expect(findStreamingEpisode([ep('Episode 1 - A')], 5)).toBeNull();
    expect(findStreamingEpisode(null, 1)).toBeNull();
  });
});

describe('releasedEpisodes', () => {
  it('usa el próximo episodio en emisión', () => {
    expect(releasedEpisodes({ episodes: 24, nextAiringEpisode: { episode: 8, airingAt: 0, timeUntilAiring: 0 } })).toBe(7);
    expect(releasedEpisodes({ episodes: 12, nextAiringEpisode: null })).toBe(12);
  });
});
