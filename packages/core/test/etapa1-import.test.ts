import { describe, expect, it, vi } from 'vitest';
import {
  AniListError,
  buildImportCandidates,
  CSV_LIMITS,
  CsvError,
  isCrunchyrollWatched,
  parseCsv,
  parseHistoryPage,
  parseNetflixCsv,
  type CrunchyrollEpisodeInfo,
  type WatchGroup,
} from '../src/index.ts';
import { makeMedia } from './fixtures.ts';

const limits = (over: Partial<typeof CSV_LIMITS>) => ({ ...CSV_LIMITS, ...over });

describe('B2 · límites del CSV', () => {
  it('rechaza un archivo demasiado grande antes de procesarlo', () => {
    expect(() => parseCsv('a'.repeat(101), limits({ maxBytes: 100 }))).toThrow(CsvError);
    expect(() => parseCsv('a'.repeat(101), limits({ maxBytes: 100 }))).toThrow(expect.objectContaining({ code: 'too-large' }));
  });

  it('rechaza demasiadas filas (el encabezado no cuenta)', () => {
    const csv = ['Title,Date', ...Array.from({ length: 4 }, (_, i) => `T${i},1/1/24`)].join('\n');
    expect(parseCsv(csv, limits({ maxRows: 4 }))).toHaveLength(5);
    expect(() => parseCsv(`${csv}\nT9,1/1/24`, limits({ maxRows: 4 }))).toThrow(expect.objectContaining({ code: 'too-many-rows' }));
  });

  it('rechaza un campo demasiado largo, también entre comillas', () => {
    expect(() => parseCsv(`Title\n"${'x'.repeat(50)}"`, limits({ maxFieldChars: 20 }))).toThrow(
      expect.objectContaining({ code: 'field-too-long' }),
    );
  });

  it('los límites por defecto alcanzan para un historial grande real', () => {
    const csv = ['Title,Date', ...Array.from({ length: 5000 }, (_, i) => `"Serie ${i}: Temporada 1: Ep ${i}","1/1/24"`)].join('\n');
    expect(parseNetflixCsv(csv)).toHaveLength(5000);
  });
});

describe('E5 · un archivo que no es el historial de Netflix', () => {
  it('sin encabezado ni fechas da un error claro en vez de buscar en AniList', () => {
    expect(() => parseNetflixCsv('esto no es un csv de netflix\nnada que ver')).toThrow(
      expect.objectContaining({ code: 'not-netflix' }),
    );
    expect(() => parseNetflixCsv('\u0000\u0001PK\u0003\u0004binario')).toThrow(CsvError);
  });

  it('sin encabezado pero con fechas se sigue aceptando', () => {
    expect(parseNetflixCsv('"A: Temporada 1: X","25/12/23"\n"B","1/1/24"')).toHaveLength(2);
  });

  it('el CSV vacío sigue devolviendo una lista vacía', () => {
    expect(parseNetflixCsv('')).toEqual([]);
  });
});

describe('E4 · fechas imposibles', () => {
  it('un mes 13 no pasa al año siguiente', () => {
    // "12/25/24" fija el orden mes/día, como en el CSV de QA; "13/02/25" queda imposible.
    const rows = parseNetflixCsv('Title,Date\n"B","12/25/24"\n"A","13/02/25"');
    expect(rows[0]!.date).toEqual(new Date(2024, 11, 25));
    expect(rows[1]!.date).toBeNull();
  });

  it('un 31 de febrero o un 30 de febrero ISO se descartan', () => {
    const rows = parseNetflixCsv('Título,Fecha\n"A","31/02/24"\n"B","2025-02-30"\n"C","29/02/24"');
    expect(rows.map((r) => r.date && r.date.getDate())).toEqual([null, null, 29]);
  });

  it('las fechas válidas siguen igual', () => {
    const [row] = parseNetflixCsv('Title,Date\n"A","12/25/23"');
    expect(row!.date).toEqual(new Date(2023, 11, 25));
  });
});

describe('B2 · búsqueda acotada y cancelable', () => {
  const group = (i: number): WatchGroup => ({ key: `k${i}`, show: `Show ${i}`, season: 1, episodeTitles: [], watched: 1, lastWatched: null });
  const deps = { search: vi.fn(async (q: string) => [makeMedia({ romaji: q })]), fetchById: vi.fn() };

  it('avisa si son demasiados títulos sin buscar ninguno', async () => {
    deps.search.mockClear();
    await expect(buildImportCandidates([group(1), group(2), group(3)], deps, undefined, { maxGroups: 2 })).rejects.toMatchObject({
      code: 'too-many-titles',
    });
    expect(deps.search).not.toHaveBeenCalled();
  });

  it('se puede cancelar a mitad de camino', async () => {
    const ctl = new AbortController();
    deps.search.mockClear();
    deps.search.mockImplementationOnce(async (q: string) => {
      ctl.abort();
      return [makeMedia({ romaji: q })];
    });
    await expect(buildImportCandidates([group(1), group(2), group(3)], deps, undefined, { signal: ctl.signal })).rejects.toMatchObject({
      code: 'aborted',
    });
    expect(deps.search).toHaveBeenCalledTimes(1);
  });

  it('una sesión inválida corta la búsqueda en vez de marcar cada título con error', async () => {
    const failing = { search: vi.fn(async () => Promise.reject(new AniListError('Invalid token', 401))), fetchById: vi.fn() };
    await expect(buildImportCandidates([group(1), group(2)], failing)).rejects.toMatchObject({ code: 'auth' });
    expect(failing.search).toHaveBeenCalledTimes(1);
  });
});

describe('isCrunchyrollWatched (QA: prioridad alta)', () => {
  const info = (durationMs: number | null): CrunchyrollEpisodeInfo => ({
    episodeId: 'E1',
    kind: 'episode',
    seriesId: 'S',
    seriesTitle: 'Serie',
    seasonId: null,
    seasonNumber: 1,
    seasonTitle: null,
    episodeNumber: 1,
    episodeTitle: null,
    durationMs,
  });

  it('cuenta lo que Crunchyroll marca como visto', () => {
    expect(isCrunchyrollWatched({ fully_watched: true, playhead: 0 }, info(null))).toBe(true);
  });

  it('cuenta desde el 85 % del episodio (playhead en segundos, duración en ms)', () => {
    expect(isCrunchyrollWatched({ playhead: 1224 }, info(1_440_000))).toBe(true); // 85 % de 24 min
    expect(isCrunchyrollWatched({ playhead: 1223 }, info(1_440_000))).toBe(false);
  });

  it('sin duración o sin avance no lo da por visto', () => {
    expect(isCrunchyrollWatched({ playhead: 9999 }, info(null))).toBe(false);
    expect(isCrunchyrollWatched({ playhead: 0 }, info(1_440_000))).toBe(false);
    expect(isCrunchyrollWatched({}, info(1_440_000))).toBe(false);
  });
});

describe('M7 · formato del historial de Crunchyroll', () => {
  it('distingue una página vacía de una respuesta que no entendemos', () => {
    expect(parseHistoryPage({ data: [] })).toEqual([]);
    expect(parseHistoryPage({ items: [{ id: 'a' }] })).toHaveLength(1);
    expect(parseHistoryPage([{ id: 'a' }])).toHaveLength(1);
    expect(parseHistoryPage({ error: 'cambió la API' })).toBeNull();
    expect(parseHistoryPage(null)).toBeNull();
    expect(parseHistoryPage('<html>')).toBeNull();
  });
});
