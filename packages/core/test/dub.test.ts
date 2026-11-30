import { describe, expect, it } from 'vitest';
import {
  crDubFrom,
  crunchyrollSeriesId,
  dubBadge,
  dubLabel,
  parseCrAudioLocales,
  parseCrSearch,
  parseCrSeasons,
  passesDub,
} from '../src/index.ts';

const cr = (latam: boolean, spain: boolean, level: 'season' | 'series' = 'season') => ({
  onCrunchyroll: true,
  latam,
  spain,
  level,
});
const notOnCr = { onCrunchyroll: false, latam: false, spain: false, level: 'series' as const };

describe('dubBadge', () => {
  it('Crunchyroll con es-419 es doblaje latino', () => {
    expect(dubBadge(false, cr(true, true))).toBe('latam');
  });

  it('Crunchyroll con solo es-ES es doblaje España', () => {
    expect(dubBadge(true, cr(false, true))).toBe('spain');
  });

  it('si Crunchyroll no confirma pero AniList tiene voces en español, es "en español"', () => {
    expect(dubBadge(true, cr(false, false))).toBe('spanish');
    expect(dubBadge(true, notOnCr)).toBe('spanish');
    expect(dubBadge(true, 'unknown')).toBe('spanish');
    expect(dubBadge(true, undefined)).toBe('spanish');
  });

  it('sin ninguna fuente no hay marca', () => {
    expect(dubBadge(false, undefined)).toBeNull();
    expect(dubBadge(false, notOnCr)).toBeNull();
    expect(dubBadge(false, 'unknown')).toBeNull();
  });
});

describe('dubLabel', () => {
  it('muestra la marca y aclara cuando es dato de la serie', () => {
    expect(dubLabel('latam')).toBe('Doblaje latino');
    expect(dubLabel('latam', 'series')).toBe('Doblaje latino (serie)');
    expect(dubLabel('spain', 'season')).toBe('Doblaje España');
    expect(dubLabel('spanish', 'series')).toBe('Doblaje en español');
    expect(dubLabel(null)).toBeNull();
  });
});

describe('passesDub', () => {
  it('"Con doblaje en español" acepta cualquier marca; "Solo latino", solo la latina', () => {
    expect(passesDub(null, 'all')).toBe(true);
    expect(passesDub('spanish', 'spanish')).toBe(true);
    expect(passesDub('spain', 'spanish')).toBe(true);
    expect(passesDub(null, 'spanish')).toBe(false);
    expect(passesDub('latam', 'latam')).toBe(true);
    expect(passesDub('spain', 'latam')).toBe(false);
    expect(passesDub('spanish', 'latam')).toBe(false);
  });
});

describe('crunchyrollSeriesId', () => {
  it('saca el id de serie del link', () => {
    expect(crunchyrollSeriesId('https://www.crunchyroll.com/series/GG5H5XQ7D/frieren')).toBe('GG5H5XQ7D');
    expect(crunchyrollSeriesId('https://www.crunchyroll.com/es/series/G4PH0WXVJ')).toBe('G4PH0WXVJ');
    expect(crunchyrollSeriesId('https://www.crunchyroll.com/frieren')).toBeNull();
  });
});

describe('parseCrAudioLocales', () => {
  it('acepta { data: [{ audio_locales }] }', () => {
    expect(parseCrAudioLocales({ data: [{ id: 'G1', audio_locales: ['ja-JP', 'es-419'] }] })).toEqual(['ja-JP', 'es-419']);
  });

  it('acepta { audio_locales }', () => {
    expect(parseCrAudioLocales({ audio_locales: ['ja-JP'] })).toEqual(['ja-JP']);
  });

  it('acepta series_metadata.audio_locales', () => {
    expect(parseCrAudioLocales({ data: [{ series_metadata: { audio_locales: ['es-ES'] } }] })).toEqual(['es-ES']);
    expect(parseCrAudioLocales({ series_metadata: { audio_locales: ['en-US'] } })).toEqual(['en-US']);
  });

  it('devuelve null con una forma desconocida, sin tirar error', () => {
    expect(parseCrAudioLocales({ foo: 1 })).toBeNull();
    expect(parseCrAudioLocales(null)).toBeNull();
    expect(parseCrAudioLocales('hola')).toBeNull();
    expect(parseCrAudioLocales({ data: [] })).toBeNull();
    expect(parseCrAudioLocales({ data: [{ audio_locales: 'es-419' }] })).toBeNull();
  });
});

describe('parseCrSeasons', () => {
  it('junta las variantes de doblaje con el mismo número de temporada', () => {
    const body = {
      data: [
        { id: 'S1', season_number: 1, audio_locales: ['ja-JP', 'es-419'] },
        { id: 'S2', season_number: 2, audio_locale: 'ja-JP', audio_locales: ['ja-JP'] },
        { id: 'S2es', season_number: 2, audio_locale: 'es-419', audio_locales: [] },
      ],
    };
    expect(parseCrSeasons(body)).toEqual([
      { seasonNumber: 1, audioLocales: ['ja-JP', 'es-419'], episodes: null },
      { seasonNumber: 2, audioLocales: ['ja-JP', 'es-419'], episodes: null },
    ]);
  });

  it('lee también las versiones de cada temporada', () => {
    const body = { items: [{ season_number: 1, audio_locale: 'ja-JP', versions: [{ audio_locale: 'es-ES' }] }] };
    expect(parseCrSeasons(body)).toEqual([{ seasonNumber: 1, audioLocales: ['ja-JP', 'es-ES'], episodes: null }]);
  });

  it('guarda la cantidad de episodios de la temporada (la mayor entre variantes)', () => {
    const body = {
      data: [
        { season_number: 1, audio_locales: ['ja-JP'], number_of_episodes: 12 },
        { season_number: 1, audio_locale: 'es-419', number_of_episodes: 10 },
      ],
    };
    expect(parseCrSeasons(body)).toEqual([{ seasonNumber: 1, audioLocales: ['ja-JP', 'es-419'], episodes: 12 }]);
  });

  it('saltea temporadas sin ningún dato de idioma (no las toma como "sin doblaje")', () => {
    expect(parseCrSeasons({ data: [{ season_number: 1, title: 'Temporada 1' }] })).toEqual([]);
    expect(parseCrSeasons({ data: [{ season_number: 1, audio_locales: [] }] })).toEqual([]);
  });

  it('con una forma desconocida devuelve una lista vacía', () => {
    expect(parseCrSeasons({ foo: 1 })).toEqual([]);
    expect(parseCrSeasons(null)).toEqual([]);
    expect(parseCrSeasons({ data: [{ title: 'sin número' }, 5] })).toEqual([]);
  });
});

describe('parseCrSearch', () => {
  const item = { id: 'GG5H5XQ7D', type: 'series', title: 'Frieren', series_metadata: { audio_locales: ['ja-JP', 'es-419'] } };

  it('acepta { data: [{ items }] }', () => {
    expect(parseCrSearch({ data: [{ type: 'series', items: [item] }] })).toEqual([
      { id: 'GG5H5XQ7D', title: 'Frieren', audioLocales: ['ja-JP', 'es-419'] },
    ]);
  });

  it('acepta { items } y saltea lo que no es serie', () => {
    expect(parseCrSearch({ items: [{ id: 'E1', type: 'episode', title: 'Ep 1' }, item] })).toEqual([
      { id: 'GG5H5XQ7D', title: 'Frieren', audioLocales: ['ja-JP', 'es-419'] },
    ]);
  });

  it('con una forma desconocida devuelve una lista vacía', () => {
    expect(parseCrSearch({ foo: 1 })).toEqual([]);
    expect(parseCrSearch(undefined)).toEqual([]);
  });
});

describe('crDubFrom', () => {
  it('detecta latino (es-419 o es-LA) y España (es-ES)', () => {
    expect(crDubFrom(['ja-JP', 'es-419'], 'season')).toEqual({ onCrunchyroll: true, latam: true, spain: false, level: 'season' });
    expect(crDubFrom(['es-LA'], 'series')).toMatchObject({ latam: true });
    expect(crDubFrom(['ja-JP', 'es-ES'], 'series')).toEqual({ onCrunchyroll: true, latam: false, spain: true, level: 'series' });
    expect(crDubFrom(['ja-JP'], 'season')).toMatchObject({ latam: false, spain: false });
  });
});
