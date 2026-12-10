import { describe, expect, it } from 'vitest';
import {
  SUMMARY_CURRENT_MAX_AGE_MS,
  SUMMARY_MEDIA_MAX_AGE_MS,
  addToMediaCache,
  missingMediaIds,
  parseMediaCache,
  parseYearCache,
  serializeMediaCache,
  serializeYearCache,
  summaryCacheKey,
  summaryMediaCacheKey,
  yearCacheAction,
  yearCacheAfterRead,
  yearCacheTotals,
  yearTotals,
  type SummaryMedia,
  type YearActivity,
} from '../src/index.ts';

const ar = (y: number, m: number, d: number, h = 12) => Date.UTC(y, m - 1, d, h + 3) / 1000;
const NOW = ar(2026, 12, 9) * 1000;
const COVER = 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx1.jpg';
const json = <T>(v: T): unknown => JSON.parse(JSON.stringify(v));

const a = (id: number, createdAt: number, extra: Partial<YearActivity> = {}): YearActivity => ({
  id,
  mediaId: 100 + id,
  status: 'watched episode',
  progress: '1 - 2',
  createdAt,
  episodes: 12,
  duration: 24,
  ...extra,
});
const media = (id: number, extra: Partial<SummaryMedia> = {}): SummaryMedia => ({
  id,
  title: { english: `Anime ${id}`, romaji: null },
  cover: COVER,
  color: '#123456',
  genres: ['Action'],
  studios: ['MAPPA'],
  duration: 24,
  ...extra,
});

describe('caché del año', () => {
  it('claves por usuario y año', () => {
    expect(summaryCacheKey(42, 2026)).toBe('anime-tracker.resumen.v1.42.2026');
    expect(summaryMediaCacheKey(42)).toBe('anime-tracker.resumen.v1.42.medias');
  });

  it('año en curso: guarda actividades compactas y cursor; ida y vuelta por JSON', () => {
    const read = { activities: [a(1, ar(2026, 3, 1)), a(2, ar(2026, 3, 2), { duration: null, progress: null, status: 'completed' })], cursor: { at: ar(2026, 3, 2), ids: [2] }, done: true };
    const cache = yearCacheAfterRead(2026, read, NOW, 2026);
    expect(cache.kind).toBe('activities');
    const stored = json(serializeYearCache(cache));
    expect((stored as { activities: unknown[] }).activities[0]).toEqual([1, 101, 'watched episode', '1 - 2', ar(2026, 3, 1), 12, 24]);
    expect(parseYearCache(stored, 2026)).toEqual(cache);
    expect(yearCacheTotals(cache)).toEqual(yearTotals(read.activities, 2026));
  });

  it('año pasado leído entero: solo los totales, para siempre', () => {
    const read = { activities: [a(1, ar(2025, 3, 1)), a(2, ar(2025, 7, 2), { status: 'completed', progress: null })], cursor: null, done: true };
    const cache = yearCacheAfterRead(2025, read, NOW, 2026);
    expect(cache).toEqual({ kind: 'totals', year: 2025, savedAt: NOW, totals: yearTotals(read.activities, 2025) });
    expect(parseYearCache(json(serializeYearCache(cache)), 2025)).toEqual(cache);
    expect(yearCacheAction(cache, NOW + 400 * 86_400_000, 2027)).toBe('ok');
  });

  it('una lectura cortada guarda actividades y cursor aunque el año haya terminado', () => {
    const cache = yearCacheAfterRead(2025, { activities: [a(1, ar(2025, 3, 1))], cursor: { at: ar(2025, 3, 1), ids: [1] }, done: false }, NOW, 2026);
    expect(cache).toMatchObject({ kind: 'activities', done: false });
    expect(yearCacheAction(cache, NOW, 2026)).toBe('resume');
  });

  it('qué hacer al abrir: leer, usar, refrescar a las 12 h o cerrar el año que terminó', () => {
    const current = yearCacheAfterRead(2026, { activities: [], cursor: null, done: true }, NOW, 2026);
    expect(yearCacheAction(null, NOW, 2026)).toBe('read');
    expect(yearCacheAction(current, NOW + SUMMARY_CURRENT_MAX_AGE_MS - 1, 2026)).toBe('ok');
    expect(yearCacheAction(current, NOW + SUMMARY_CURRENT_MAX_AGE_MS, 2026)).toBe('refresh');
    expect(yearCacheAction(current, NOW + 1, 2027)).toBe('refresh');
  });

  it('descarta lo roto: otra versión, otro año, filas y actividades inválidas, claves de completedAt raras', () => {
    const good = json(serializeYearCache(yearCacheAfterRead(2025, { activities: [a(1, ar(2025, 3, 1))], cursor: null, done: true }, NOW, 2026))) as Record<string, unknown>;
    expect(parseYearCache(good, 2025)).not.toBeNull();
    expect(parseYearCache({ ...good, v: 2 }, 2025)).toBeNull();
    expect(parseYearCache(good, 2024)).toBeNull();
    expect(parseYearCache({ ...good, savedAt: 'ayer' }, 2025)).toBeNull();
    expect(parseYearCache({ ...good, kind: 'otro' }, 2025)).toBeNull();
    expect(parseYearCache(null, 2025)).toBeNull();
    expect(parseYearCache('x', 2025)).toBeNull();

    const totals = good.totals as Record<string, unknown>;
    const broken = parseYearCache(
      {
        ...good,
        totals: {
          ...totals,
          rows: [...(totals.rows as unknown[]), { mediaId: -1, month: 3, episodes: 1, minutes: 24 }, { mediaId: 5, month: 13, episodes: 1, minutes: 24 }, { mediaId: 5, month: 3, episodes: 1.5, minutes: 24 }, { mediaId: 5, month: 3, episodes: 1, minutes: Number.NaN }],
          completedAt: { '': 5, '-1': 5, '1.5': 5, '012': 5, '7': 5, '8': 'x' },
        },
      },
      2025,
    );
    expect(broken!.kind === 'totals' && broken!.totals.rows).toEqual(totals.rows);
    expect(broken!.kind === 'totals' && broken!.totals.completedAt).toEqual({ 7: 5 });

    const acts = parseYearCache(
      {
        v: 1,
        kind: 'activities',
        year: 2026,
        savedAt: NOW,
        done: 'sí',
        cursor: { at: 'x', ids: [] },
        activities: [[1, 101, 'watched episode', '1', ar(2026, 3, 1), 12, 24], [2, -5, 'watched episode', '1', ar(2026, 3, 1), 12, 24], [3, 103, 'watched episode', '1', 'roto', 12, 24], 'x', [4, 104, '', '1', ar(2026, 3, 1), 12, 24]],
      },
      2026,
    );
    expect(acts).toMatchObject({ done: false, cursor: null });
    expect(acts!.kind === 'activities' && acts!.activities.map((x) => x.id)).toEqual([1]);
  });
});

describe('caché de medias (30 días)', () => {
  it('ida y vuelta, vencimiento y lo que falta pedir', () => {
    let cache = addToMediaCache({ items: {} }, [media(1), media(2)], NOW);
    cache = parseMediaCache(json(serializeMediaCache(cache)), NOW);
    expect(Object.keys(cache.items)).toEqual(['1', '2']);
    expect(missingMediaIds(cache, [1, 2, 3, 3, -1, 2.5])).toEqual([3]);
    expect(parseMediaCache(json(serializeMediaCache(cache)), NOW + SUMMARY_MEDIA_MAX_AGE_MS).items).toEqual({});
  });

  it('descarta medias rotas y portadas que no son de AniList', () => {
    const stored = {
      v: 1,
      items: {
        1: { media: media(1, { cover: 'javascript:alert(1)', color: 'red' }), at: NOW },
        2: { media: media(3), at: NOW }, // la clave no coincide
        '-4': { media: media(4), at: NOW },
        5: { media: { ...media(5), id: 5.5 }, at: NOW },
        6: { media: media(6), at: 'x' },
        7: { media: media(7), at: NOW + 86_400_000 }, // del futuro
      },
    };
    const cache = parseMediaCache(stored, NOW);
    expect(Object.keys(cache.items)).toEqual(['1']);
    expect(cache.items[1]!.media).toMatchObject({ cover: null, color: null });
    expect(parseMediaCache({ v: 2, items: {} }, NOW).items).toEqual({});
  });
});
