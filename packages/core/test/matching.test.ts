import { describe, expect, it } from 'vitest';
import { normalizeTitle, rankCandidates, similarity } from '../src/index.ts';
import { makeMedia } from './fixtures.ts';

describe('similarity', () => {
  it('normaliza acentos y signos', () => {
    expect(normalizeTitle('Shingeki no Kyojin: ¡Final!')).toBe('shingeki no kyojin final');
    expect(similarity('Pokémon', 'pokemon')).toBe(1);
  });
  it('da puntaje bajo a títulos distintos', () => {
    expect(similarity('Breaking Bad', 'Bleach')).toBeLessThan(0.35);
  });
});

describe('rankCandidates', () => {
  it('prefiere la serie TV con el título en inglés', () => {
    const tv = makeMedia({ romaji: 'Kimetsu no Yaiba', english: 'Demon Slayer: Kimetsu no Yaiba' });
    const movie = makeMedia({ romaji: 'Kimetsu no Yaiba Movie: Mugen Ressha-hen', english: 'Demon Slayer: Mugen Train', format: 'MOVIE' });
    const ranked = rankCandidates('Demon Slayer: Kimetsu no Yaiba', [movie, tv], false);
    expect(ranked[0]!.media.id).toBe(tv.id);
    expect(ranked[0]!.score).toBeGreaterThan(0.9);
  });
  it('prefiere la película si el título no tiene temporada', () => {
    const tv = makeMedia({ romaji: 'Kimi no Na wa', format: 'TV' });
    const movie = makeMedia({ romaji: 'Kimi no Na wa', english: 'Your Name', format: 'MOVIE' });
    expect(rankCandidates('Your Name', [tv, movie], true)[0]!.media.id).toBe(movie.id);
  });
});
