import { describe, expect, it } from 'vitest';
import {
  activityLastEpisode,
  buildYearSummary,
  countActivities,
  defaultSummaryYear,
  parseActivityProgress,
  summarizeYear,
  summaryMediaIds,
  summaryYears,
  yearTotals,
  type SummaryEntry,
  type SummaryMedia,
  type YearActivity,
} from '../src/index.ts';

/** Segundos Unix de una hora de Argentina (UTC-3). */
const ar = (y: number, m: number, d: number, h = 12, min = 0) => Date.UTC(y, m - 1, d, h + 3, min) / 1000;

let nextId = 1;
function act(mediaId: number, status: string, progress: string | null, createdAt: number, extra: Partial<YearActivity> = {}): YearActivity {
  return { id: nextId++, mediaId, status, progress, createdAt, episodes: 12, duration: 24, format: 'TV', ...extra };
}
const watched = (mediaId: number, progress: string, at: number, extra: Partial<YearActivity> = {}) =>
  act(mediaId, 'watched episode', progress, at, extra);

function media(id: number, extra: Partial<SummaryMedia> = {}): SummaryMedia {
  return {
    id,
    title: { english: `Anime ${id}`, romaji: null },
    cover: `https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx${id}.jpg`,
    color: '#123456',
    genres: ['Action'],
    studios: ['MAPPA'],
    duration: 24,
    ...extra,
  };
}
const entry = (mediaId: number, score: number, completedAt: SummaryEntry['completedAt'], status = 'COMPLETED'): SummaryEntry => ({
  mediaId,
  status,
  score,
  completedAt,
});

describe('parseActivityProgress y activityLastEpisode', () => {
  it('"7" es 1 episodio, "1 - 5" son 5, vacío o roto son 0', () => {
    expect(parseActivityProgress('7')).toBe(1);
    expect(parseActivityProgress('1 - 5')).toBe(5);
    expect(parseActivityProgress(' 10-12 ')).toBe(3);
    expect(parseActivityProgress('')).toBe(0);
    expect(parseActivityProgress(null)).toBe(0);
    expect(parseActivityProgress(undefined)).toBe(0);
    expect(parseActivityProgress('5 - 1')).toBe(0);
    expect(parseActivityProgress('abc')).toBe(0);
    expect(parseActivityProgress('1.5')).toBe(0);
    expect(parseActivityProgress('1 - 99999999999')).toBe(0);
    expect(parseActivityProgress(42 as never)).toBe(0);
    // QA SUM-2: AniList numera desde 1; "0" no es un episodio visto.
    expect(parseActivityProgress('0')).toBe(0);
    expect(parseActivityProgress('0 - 5')).toBe(0);
    expect(parseActivityProgress('3 - 0')).toBe(0);
    expect(parseActivityProgress('00')).toBe(0);
    expect(activityLastEpisode('0')).toBeNull();
    expect(countActivities([watched(1, '0', ar(2026, 3, 1))])[0]).toMatchObject({ episodes: 0, minutes: 0 });
    // Un "0" antes no cuenta como origen: el completed sin episodios marcados sigue siendo ráfaga.
    expect(countActivities([watched(1, '0', ar(2026, 3, 1)), act(1, 'completed', null, ar(2026, 3, 2))])[1]).toMatchObject({ episodes: 12, burst: true });
  });

  it('el último episodio marcado', () => {
    expect(activityLastEpisode('1 - 5')).toBe(5);
    expect(activityLastEpisode('7')).toBe(7);
    expect(activityLastEpisode(null)).toBeNull();
    expect(activityLastEpisode('x')).toBeNull();
  });

  it('un rango con un extremo inválido o al revés no da último episodio (mismo criterio que SUM-2)', () => {
    expect(activityLastEpisode('0 - 5')).toBeNull();
    expect(activityLastEpisode('3 - 0')).toBeNull();
    expect(activityLastEpisode('10 - 5')).toBeNull();
    expect(activityLastEpisode('5 - 5')).toBe(5);
    expect(activityLastEpisode('4 - 200000')).toBeNull();
    // "0 - 5" no cuenta episodios ni sirve de origen: el completed posterior sigue siendo ráfaga entera.
    const [range, done] = countActivities([watched(1, '0 - 5', ar(2026, 3, 1)), act(1, 'completed', null, ar(2026, 3, 2))]);
    expect(range).toMatchObject({ episodes: 0 });
    expect(done).toMatchObject({ episodes: 12, burst: true });
  });
});

describe('countActivities', () => {
  it('completar suma solo lo que faltaba desde el último episodio marcado', () => {
    const list = [watched(1, '1 - 11', ar(2026, 3, 1)), act(1, 'completed', null, ar(2026, 3, 2))];
    const counted = countActivities(list);
    expect(counted.map((c) => [c.episodes, c.burst, c.completes])).toEqual([
      [11, false, false],
      [1, false, true],
    ]);
  });

  it('completar sin episodios marcados antes cuenta la serie entera, siempre como ráfaga', () => {
    const counted = countActivities([act(1, 'completed', null, ar(2026, 3, 2), { episodes: 24 })]);
    expect(counted[0]).toMatchObject({ episodes: 24, burst: true });
    // "Ya lo vi" desde cero con una serie corta (2+ episodios): también ráfaga, aunque sea < 13.
    for (const episodes of [12, 3, 2]) {
      expect(countActivities([act(1, 'completed', null, ar(2026, 3, 2), { episodes })])[0]).toMatchObject({ episodes, burst: true });
    }
    expect(countActivities([act(1, 'rewatched', null, ar(2026, 3, 2), { episodes: 12 })])[0]!.burst).toBe(true);
    // Con episodios marcados antes en el año, lo que faltaba no es ráfaga.
    expect(countActivities([watched(1, '1', ar(2026, 3, 1)), act(1, 'completed', null, ar(2026, 3, 2))])[1]).toMatchObject({ episodes: 11, burst: false });
  });

  it('QA SUM-1: película u OVA de 1 episodio completada sin "watched" antes cuenta normal, no ráfaga', () => {
    const movie = act(1, 'completed', null, ar(2025, 4, 5), { episodes: 1, duration: 121, format: 'MOVIE' });
    const ova = act(2, 'completed', null, ar(2025, 6, 7), { episodes: 1, duration: 30, format: 'OVA' });
    const noTotal = act(3, 'completed', null, ar(2025, 8, 9), { episodes: null, duration: 105, format: 'MOVIE' });
    const rewatched = act(4, 'rewatched', null, ar(2025, 9, 1), { episodes: 1, duration: 90, format: 'MOVIE' });
    expect(countActivities([movie, ova, noTotal, rewatched]).map((c) => [c.mediaId, c.episodes, c.minutes, c.burst, c.completes])).toEqual([
      [1, 1, 121, false, true],
      [2, 1, 30, false, true],
      [3, 1, 105, false, true],
      [4, 1, 90, false, true],
    ]);
    // Entran por defecto al resumen: episodios, horas, meses y géneros.
    const s = buildYearSummary([movie, ova, noTotal], [], [media(1, { genres: ['Drama'] }), media(2), media(3)], 2025);
    expect(s).toMatchObject({ episodes: 3, minutes: 256, approximate: false, bursts: { episodes: 0, minutes: 0 } });
    expect(s.months.filter((m) => m.episodes).map((m) => m.month)).toEqual([4, 6, 8]);
    expect(s.genres.map((g) => g.name)).toEqual(['Action', 'Drama']);
    // Película sin duración: 24 min "aprox.", tampoco ráfaga.
    expect(countActivities([act(5, 'completed', null, ar(2025, 4, 5), { episodes: 1, duration: null, format: 'MOVIE' })])[0]).toMatchObject({ episodes: 1, minutes: 24, approximate: true, burst: false });
  });

  it('QA SUM-1: lo que no es película y no tiene total sigue sumando 0; 2+ episodios sin origen sigue siendo ráfaga', () => {
    expect(countActivities([act(1, 'completed', null, ar(2025, 4, 5), { episodes: null, format: 'TV' })])[0]).toMatchObject({ episodes: 0, burst: false });
    expect(countActivities([act(1, 'completed', null, ar(2025, 4, 5), { episodes: null, format: null })])[0]).toMatchObject({ episodes: 0, burst: false });
    expect(countActivities([act(1, 'completed', null, ar(2025, 4, 5), { episodes: 2, format: 'OVA' })])[0]).toMatchObject({ episodes: 2, burst: true });
    expect(countActivities([act(1, 'completed', null, ar(2025, 4, 5), { episodes: 2, format: 'MOVIE' })])[0]).toMatchObject({ episodes: 2, burst: true });
    // Muchas películas el mismo día siguen cayendo por el tope diario (> 40 episodios).
    const imported = Array.from({ length: 41 }, (_, i) => act(100 + i, 'completed', null, ar(2025, 4, 5, 10), { episodes: 1, format: 'MOVIE' }));
    expect(countActivities(imported).every((c) => c.burst)).toBe(true);
  });

  it('vio 1–11 en diciembre y terminó en enero: enero no se infla con 12 episodios', () => {
    const list = [watched(1, '1 - 11', ar(2025, 12, 20)), act(1, 'completed', null, ar(2026, 1, 5))];
    const totals = yearTotals(list, 2026);
    expect(totals.rows).toEqual([{ mediaId: 1, month: 1, episodes: 12, minutes: 288, approximate: false, burst: true }]);
    const s = summarizeYear(totals, [], []);
    expect(s).toMatchObject({ episodes: 0, minutes: 0, topMonth: null, bursts: { episodes: 12, minutes: 288 } });
    expect(summarizeYear(totals, [], [], { includeBursts: true }).months[0]!.episodes).toBe(12);
    // Se sigue anotando como terminado en el año.
    expect(totals.completedAt).toEqual({ 1: ar(2026, 1, 5) * 1000 });
  });

  it('una actividad de 13 episodios es ráfaga; de 12, no', () => {
    expect(countActivities([watched(1, '1 - 13', ar(2026, 3, 1))])[0]!.burst).toBe(true);
    expect(countActivities([watched(1, '1 - 12', ar(2026, 3, 1))])[0]!.burst).toBe(false);
  });

  it('un día con más de 40 episodios es ráfaga entero; con 40 justos, no', () => {
    const day = (n: number) => Array.from({ length: n }, (_, i) => watched(100 + i, '1 - 10', ar(2026, 5, 5, 10 + i)));
    expect(countActivities(day(4)).every((c) => !c.burst)).toBe(true); // 40
    const five = [...day(4), watched(200, '1', ar(2026, 5, 5, 23, 59))]; // 41
    expect(countActivities(five).every((c) => c.burst)).toBe(true);
    // El día es el de Argentina: 00:30 del 6 ya es otro día.
    const other = [...day(4), watched(200, '1', ar(2026, 5, 6, 0, 30))];
    expect(countActivities(other).every((c) => !c.burst)).toBe(true);
  });

  it('sin duración se asumen 24 min y queda aproximado', () => {
    const [c] = countActivities([watched(1, '1 - 2', ar(2026, 3, 1), { duration: null })]);
    expect(c).toMatchObject({ minutes: 48, approximate: true });
  });

  it('ignora otros estados y fechas rotas sin tirar errores', () => {
    const list = [act(1, 'plans to watch', null, ar(2026, 3, 1)), watched(1, '3', Number.NaN), watched(1, '3', -5), watched(1, '4', ar(2026, 3, 1))];
    expect(() => countActivities(list)).not.toThrow();
    expect(countActivities(list).map((c) => c.episodes)).toEqual([1]);
  });
});

describe('yearTotals: meses y años en hora de Argentina', () => {
  it('el 31 de enero a las 23:00 en Argentina es enero aunque en UTC sea febrero', () => {
    const at = ar(2026, 1, 31, 23);
    expect(new Date(at * 1000).getUTCMonth()).toBe(1); // febrero en UTC
    expect(yearTotals([watched(1, '1', at)], 2026).rows).toEqual([
      { mediaId: 1, month: 1, episodes: 1, minutes: 24, approximate: false, burst: false },
    ]);
  });

  it('el 31 de diciembre a las 23:30 en Argentina es del año que termina', () => {
    const at = ar(2026, 12, 31, 23, 30);
    expect(yearTotals([watched(1, '1', at)], 2026).activities).toBe(1);
    expect(yearTotals([watched(1, '1', at)], 2027).activities).toBe(0);
    expect(yearTotals([watched(1, '1', ar(2027, 1, 1, 0, 10))], 2026).activities).toBe(0);
  });

  it('separa ráfagas por anime y mes, y anota cuándo se completó', () => {
    const totals = yearTotals(
      [watched(1, '1 - 3', ar(2026, 4, 1)), watched(1, '1 - 20', ar(2026, 4, 2)), act(2, 'completed', null, ar(2026, 6, 3))],
      2026,
    );
    expect(totals.rows).toEqual([
      { mediaId: 1, month: 4, episodes: 3, minutes: 72, approximate: false, burst: false },
      { mediaId: 1, month: 4, episodes: 20, minutes: 480, approximate: false, burst: true },
      { mediaId: 2, month: 6, episodes: 12, minutes: 288, approximate: false, burst: true },
    ]);
    expect(totals.completedAt).toEqual({ 2: ar(2026, 6, 3) * 1000 });
  });
});

describe('summarizeYear y buildYearSummary', () => {
  const activities = [
    watched(1, '1 - 4', ar(2026, 3, 1)),
    watched(1, '5 - 8', ar(2026, 3, 8)),
    watched(2, '1 - 2', ar(2026, 7, 1), { duration: null }), // + 10 al completarlo (12 eps)
    watched(3, '1 - 24', ar(2026, 9, 1)), // importación
    act(2, 'completed', null, ar(2026, 7, 2)),
  ];
  const medias = [
    media(1, { genres: ['Action', 'Fantasy'], studios: ['MAPPA'] }),
    media(2, { genres: ['Drama', 'Action'], studios: ['Kyoto Animation'], title: { english: null, romaji: 'Romaji 2' } }),
    media(3, { genres: ['Comedy'] }),
  ];

  it('sin ráfagas por defecto: horas, episodios, meses, géneros y estudios; las ráfagas aparte', () => {
    const s = buildYearSummary(activities, [], medias, 2026);
    expect(s).toMatchObject({ year: 2026, hasActivity: true, includeBursts: false, episodes: 20, minutes: 480, hours: 8, approximate: true });
    expect(s.months.map((m) => m.episodes)).toEqual([0, 0, 8, 0, 0, 0, 12, 0, 0, 0, 0, 0]);
    expect(s.topMonth).toBe(7);
    expect(s.bursts).toEqual({ episodes: 24, minutes: 576 });
    expect(s.genres).toEqual([
      { name: 'Action', minutes: 480, share: 1 },
      { name: 'Drama', minutes: 288, share: 288 / 480 },
      { name: 'Fantasy', minutes: 192, share: 192 / 480 },
    ]);
    expect(s.studios.map((x) => x.name)).toEqual(['Kyoto Animation', 'MAPPA']);
  });

  it('"Incluirlos" suma las ráfagas', () => {
    const s = buildYearSummary(activities, [], medias, 2026, undefined, { includeBursts: true });
    expect(s.episodes).toBe(44);
    expect(s.topMonth).toBe(9);
    expect(s.genres.map((g) => g.name)).toContain('Comedy');
  });

  it('terminados: completedAt del año, o la actividad "completed" si falta; ordenados por fecha', () => {
    const entries = [
      entry(1, 90, { year: 2026, month: 3, day: 9 }),
      entry(2, 0, null), // sin fecha: la actividad del 2/7
      entry(4, 70, { year: 2025, month: 12, day: 31 }), // de otro año
      entry(5, 80, null), // sin fecha ni actividad
    ];
    const s = buildYearSummary(activities, entries, medias, 2026);
    expect(s.completed.map((c) => [c.mediaId, c.title, c.date])).toEqual([
      [1, 'Anime 1', { year: 2026, month: 3, day: 9 }],
      [2, 'Romaji 2', { year: 2026, month: 7, day: 2 }],
    ]);
    expect(summaryMediaIds(yearTotals(activities, 2026), entries)).toEqual([1, 2, 3]);
  });

  it('mejores notas: solo las propias (> 0) de lo terminado en el año, top 5', () => {
    const many = Array.from({ length: 7 }, (_, i) => entry(10 + i, 50 + i, { year: 2026, month: 1, day: 1 + i }));
    const s = buildYearSummary([], [...many, entry(30, 0, { year: 2026, month: 2, day: 1 })], [], 2026);
    expect(s.topScores.map((t) => [t.mediaId, t.score])).toEqual([
      [16, 56],
      [15, 55],
      [14, 54],
      [13, 53],
      [12, 52],
    ]);
    expect(buildYearSummary([], [entry(30, 0, { year: 2026, month: 2, day: 1 })], [], 2026).topScores).toEqual([]);
  });

  it('un año sin actividad lo dice', () => {
    const s = summarizeYear(yearTotals([], 2025), [], []);
    expect(s).toMatchObject({ hasActivity: false, episodes: 0, hours: 0, topMonth: null, genres: [], completed: [] });
  });
});

describe('selector de año', () => {
  it('del 1 al 15 de enero abre el año anterior (en hora de Argentina)', () => {
    expect(defaultSummaryYear(ar(2027, 1, 1, 0, 5) * 1000)).toBe(2026);
    expect(defaultSummaryYear(ar(2027, 1, 15, 23, 59) * 1000)).toBe(2026);
    expect(defaultSummaryYear(ar(2027, 1, 16, 0, 0) * 1000)).toBe(2027);
    expect(defaultSummaryYear(ar(2026, 12, 9) * 1000)).toBe(2026);
  });

  it('años desde la primera actividad hasta hoy, con un piso razonable', () => {
    const now = ar(2026, 12, 9) * 1000;
    expect(summaryYears(ar(2023, 5, 1), now)).toEqual([2023, 2024, 2025, 2026]);
    expect(summaryYears(null, now)).toEqual([2026]);
    expect(summaryYears(0, now)).toEqual([2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026]);
    expect(summaryYears(Number.NaN, now)).toEqual([2026]);
    expect(summaryYears(ar(2030, 1, 1), now)).toEqual([2026]);
  });
});
