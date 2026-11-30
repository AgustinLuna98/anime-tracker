import { describe, expect, it } from 'vitest';
import { groupNetflixHistory, parseCsv, parseNetflixCsv, parseNetflixTitle } from '../src/index.ts';

describe('parseCsv', () => {
  it('maneja comillas, comas y BOM', () => {
    const rows = parseCsv('﻿"Title","Date"\r\n"Show: Season 1: Hola, mundo","1/2/24"\n"Dice ""hola""","3/4/24"\n');
    expect(rows).toEqual([
      ['Title', 'Date'],
      ['Show: Season 1: Hola, mundo', '1/2/24'],
      ['Dice "hola"', '3/4/24'],
    ]);
  });
});

describe('parseNetflixTitle', () => {
  it('separa serie, temporada y episodio', () => {
    expect(parseNetflixTitle('Demon Slayer: Kimetsu no Yaiba: Season 2: Episode Title')).toEqual({
      show: 'Demon Slayer: Kimetsu no Yaiba',
      season: 2,
      episodeTitle: 'Episode Title',
    });
  });
  it('entiende español y "Parte"', () => {
    expect(parseNetflixTitle('Jujutsu Kaisen: Temporada 1: Ryomen Sukuna')).toMatchObject({ show: 'Jujutsu Kaisen', season: 1 });
    expect(parseNetflixTitle('Baki: Parte 3: Pelea: final')).toEqual({ show: 'Baki', season: 3, episodeTitle: 'Pelea: final' });
    expect(parseNetflixTitle('Devilman Crybaby: Miniserie: Te necesito')).toMatchObject({ show: 'Devilman Crybaby', season: 1 });
  });
  it('trata un título sin ":" como película', () => {
    expect(parseNetflixTitle('Your Name')).toEqual({ show: 'Your Name', season: null, episodeTitle: null });
  });
  it('sin temporada explícita asume temporada 1', () => {
    expect(parseNetflixTitle('Cyberpunk Edgerunners: Let You Down')).toMatchObject({ show: 'Cyberpunk Edgerunners', season: 1 });
  });
});

describe('parseNetflixCsv', () => {
  it('detecta fechas día/mes', () => {
    const rows = parseNetflixCsv('Title,Date\n"A: Season 1: X","25/12/23"\n');
    expect(rows[0]!.date!.getMonth()).toBe(11);
    expect(rows[0]!.date!.getDate()).toBe(25);
  });
  it('detecta fechas mes/día', () => {
    const rows = parseNetflixCsv('Title,Date\n"A: Season 1: X","12/25/23"\n');
    expect(rows[0]!.date!.getMonth()).toBe(11);
  });
  it('usa encabezados en español', () => {
    const rows = parseNetflixCsv('Título,Fecha\n"A: Temporada 1: X","3/4/24"\n');
    expect(rows[0]).toMatchObject({ title: 'A: Temporada 1: X' });
    expect(rows[0]!.date!.getMonth()).toBe(3); // 3 de abril
  });
});

describe('groupNetflixHistory', () => {
  it('cuenta episodios distintos por temporada', () => {
    const csv = [
      'Title,Date',
      '"Naruto: Season 1: Ep A","1/3/24"',
      '"Naruto: Season 1: Ep B","2/3/24"',
      '"Naruto: Season 1: Ep A","3/3/24"',
      '"Naruto: Season 2: Ep C","4/3/24"',
      '"Your Name","5/1/24"',
    ].join('\n');
    const groups = groupNetflixHistory(parseNetflixCsv(csv));
    const s1 = groups.find((g) => g.show === 'Naruto' && g.season === 1)!;
    expect(s1.watched).toBe(2);
    expect(groups.find((g) => g.season === 2)!.watched).toBe(1);
    expect(groups.find((g) => g.show === 'Your Name')!.season).toBeNull();
    expect(groups).toHaveLength(3);
  });
  it('usa el número de episodio más alto si aparece en el título', () => {
    const csv = 'Title,Date\n"Show: Season 1: Episode 7","1/3/24"\n"Show: Season 1: Episode 8","1/3/24"\n';
    expect(groupNetflixHistory(parseNetflixCsv(csv))[0]!.watched).toBe(8);
  });
});

describe('parseNetflixEpisodeLabel', () => {
  it('lee la etiqueta del reproductor', async () => {
    const { parseNetflixEpisodeLabel } = await import('../src/index.ts');
    expect(parseNetflixEpisodeLabel('T2:E5')).toEqual({ season: 2, episode: 5 });
    expect(parseNetflixEpisodeLabel('S1:E12')).toEqual({ season: 1, episode: 12 });
    expect(parseNetflixEpisodeLabel('Temp. 3 Ep. 4')).toEqual({ season: 3, episode: 4 });
    expect(parseNetflixEpisodeLabel('Ep. 7')).toEqual({ season: 1, episode: 7 });
    expect(parseNetflixEpisodeLabel('Tráiler')).toBeNull();
  });
});
