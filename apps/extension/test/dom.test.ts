import { describe, expect, it } from 'vitest';
import { readCrunchyrollPage, readNetflixTitle } from '../lib/dom.ts';

function doc(html: string): Document {
  document.body.innerHTML = html;
  return document;
}

describe('readNetflixTitle', () => {
  it('lee serie, temporada y episodio', () => {
    const d = doc('<div data-uia="video-title"><h4>Kakegurui</h4><span>T2:E5</span><span>La mujer que apuesta</span></div>');
    expect(readNetflixTitle(d)).toEqual({ show: 'Kakegurui', season: 2, episode: 5 });
  });
  it('trata solo-título como película', () => {
    expect(readNetflixTitle(doc('<div data-uia="video-title"><h4>Your Name</h4></div>'))).toEqual({
      show: 'Your Name',
      season: null,
      episode: null,
    });
    expect(readNetflixTitle(doc('<div data-uia="video-title">Suzume</div>'))).toMatchObject({ show: 'Suzume' });
  });
  it('no adivina si no entiende la etiqueta', () => {
    expect(readNetflixTitle(doc('<div data-uia="video-title"><h4>Show</h4><span>Avance</span></div>'))).toBeNull();
    expect(readNetflixTitle(doc('<div></div>'))).toBeNull();
  });
});

describe('readCrunchyrollPage', () => {
  it('lee la serie y el número del encabezado', () => {
    const d = doc('<a href="/series/GG5H5XQX4/frieren"><h4>Frieren</h4></a><h1>E8 - Frieren el entierro</h1>');
    expect(readCrunchyrollPage(d)).toEqual({ seriesTitle: 'Frieren', episodeNumber: 8, episodeTitle: 'Frieren el entierro' });
  });
  it('devuelve null sin serie', () => {
    expect(readCrunchyrollPage(doc('<h1>E1</h1>'))).toBeNull();
  });
});
