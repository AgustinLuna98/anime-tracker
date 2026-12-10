import { describe, expect, it } from 'vitest';
import {
  SUMMARY_CURRENT_MAX_AGE_MS,
  SUMMARY_MEDIA_MAX_AGE_MS,
  SUMMARY_CACHE_PREFIX,
  SUMMARY_MEDIA_MAX,
  addToMediaCache,
  clearSummaryCache,
  mergeYearActivities,
  missingMediaIds,
  refreshCursor,
  parseMediaCache,
  parseYearCache,
  serializeMediaCache,
  serializeYearCache,
  summaryCacheKey,
  summaryMediaCacheKey,
  summarizeYear,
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
  format: 'TV',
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
    expect((stored as { activities: unknown[] }).activities[0]).toEqual([1, 101, 'watched episode', '1 - 2', ar(2026, 3, 1), 12, 24, 'TV']);
    expect(parseYearCache(stored, 2026)).toEqual(cache);
    expect(yearCacheTotals(cache)).toEqual(yearTotals(read.activities, 2026));
  });

  it('el formato (para las películas) va en la caché; las tuplas viejas sin formato quedan en null', () => {
    const movie = a(1, ar(2026, 3, 1), { status: 'completed', progress: null, episodes: null, duration: 110, format: 'MOVIE' });
    const cache = yearCacheAfterRead(2026, { activities: [movie], cursor: null, done: true }, NOW, 2026);
    const stored = json(serializeYearCache(cache)) as Record<string, unknown>;
    const parsed = parseYearCache(stored, 2026)!;
    expect(parsed.kind === 'activities' && parsed.activities).toEqual([movie]);
    // La película sin total cuenta 1 episodio normal también desde la caché.
    expect(yearCacheTotals(parsed).rows).toEqual([{ mediaId: 101, month: 3, episodes: 1, minutes: 110, approximate: false, burst: false }]);
    const old = parseYearCache({ ...stored, activities: [[2, 102, 'watched episode', '1', ar(2026, 3, 2), 12, 24]] }, 2026)!;
    expect(old.kind === 'activities' && old.activities[0]!.format).toBeNull();
    const bad = parseYearCache({ ...stored, activities: [[2, 102, 'watched episode', '1', ar(2026, 3, 2), 12, 24, '<b>']] }, 2026)!;
    expect(bad.kind === 'activities' && bad.activities[0]!.format).toBeNull();
  });

  it('completedAt enorme o de otro año en la caché se descarta: el resumen no tira RangeError', () => {
    const good = json(serializeYearCache(yearCacheAfterRead(2025, { activities: [a(1, ar(2025, 3, 1))], cursor: null, done: true }, NOW, 2026))) as Record<string, unknown>;
    const totals = good.totals as Record<string, unknown>;
    const ok = ar(2025, 12, 31, 23) * 1000; // 1/1/2026 en UTC: entra por el margen de zona horaria
    const completedAt = { '1': Number.MAX_SAFE_INTEGER, '2': 8.64e15 + 1, '3': ar(2024, 6, 1) * 1000, '4': ar(2027, 6, 1) * 1000, '5': ok };
    const cache = parseYearCache({ ...good, totals: { ...totals, completedAt } }, 2025)!;
    expect(cache.kind === 'totals' && cache.totals.completedAt).toEqual({ 5: ok });
    const entries = [1, 2, 3, 4, 5].map((mediaId) => ({ mediaId, status: 'COMPLETED', score: 80, completedAt: null }));
    const s = summarizeYear(yearCacheTotals(cache), entries, []);
    expect(s.completed.map((c) => [c.mediaId, c.date])).toEqual([[5, { year: 2025, month: 12, day: 31 }]]);
  });

  it('Revisor: horas ≥ 1e14 ms y minutos imposibles se descartan', () => {
    const good = json(serializeYearCache(yearCacheAfterRead(2025, { activities: [a(1, ar(2025, 3, 1))], cursor: null, done: true }, NOW, 2026))) as Record<string, unknown>;
    expect(parseYearCache({ ...good, savedAt: Number.MAX_SAFE_INTEGER }, 2025)).toBeNull();
    expect(parseYearCache({ ...good, savedAt: 1e14 }, 2025)).toBeNull();
    expect(parseYearCache({ ...good, savedAt: 1e14 - 1 }, 2025)).not.toBeNull();

    const current = json(serializeYearCache(yearCacheAfterRead(2026, { activities: [], cursor: { at: ar(2026, 3, 1), ids: [1] }, done: false }, NOW, 2026))) as Record<string, unknown>;
    expect(parseYearCache({ ...current, cursor: { at: Number.MAX_SAFE_INTEGER, ids: [1] } }, 2026)).toMatchObject({ cursor: null });

    const totals = good.totals as Record<string, unknown>;
    const row = { mediaId: 5, month: 3, approximate: false, burst: false };
    const rows = [
      { ...row, episodes: 2, minutes: 2880 }, // 2 × 1440: el máximo posible
      { ...row, episodes: 2, minutes: 2881 },
      { ...row, episodes: 0, minutes: 1 },
      { ...row, episodes: 1, minutes: 1e300 },
      { ...row, episodes: 1, minutes: 12.5 },
    ];
    const parsed = parseYearCache({ ...good, totals: { ...totals, rows } }, 2025)!;
    expect(parsed.kind === 'totals' && parsed.totals.rows).toEqual([rows[0]]);
  });

  it('borra todas las claves del resumen (cerrar o cambiar de sesión) y ninguna otra', () => {
    const store = new Map<string, string>([
      [summaryCacheKey(42, 2025), '{}'],
      [summaryCacheKey(42, 2026), '{}'],
      [summaryMediaCacheKey(42), '{}'],
      [summaryCacheKey(7, 2026), '{}'],
      ['anime-tracker.resumen.v2.42.2026', '{}'],
      ['anime-tracker.auth', 'x'],
      ['anime-tracker.radar.v1.42', 'x'],
      ['otra-app.resumen.v1', 'x'],
    ]);
    const storage = {
      get length() {
        return store.size;
      },
      key: (i: number) => [...store.keys()][i] ?? null,
      removeItem: (k: string) => void store.delete(k),
    };
    expect(clearSummaryCache(storage)).toBe(5);
    expect([...store.keys()]).toEqual(['anime-tracker.auth', 'anime-tracker.radar.v1.42', 'otra-app.resumen.v1']);
    expect(clearSummaryCache(storage)).toBe(0);
    expect(summaryCacheKey(42, 2026).startsWith(SUMMARY_CACHE_PREFIX)).toBe(true);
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

  it('cierre del año: el primer cálculo después del 31/12 relee el final y compacta a totales', () => {
    // Última lectura del año en curso: 31/12 a las 20:00.
    const saved = [a(1, ar(2026, 6, 1)), a(2, ar(2026, 12, 31, 19))];
    const before = yearCacheAfterRead(2026, { activities: saved, cursor: { at: ar(2026, 12, 31, 19), ids: [2] }, done: true }, ar(2026, 12, 31, 20) * 1000, 2026);
    expect(before.kind).toBe('activities');

    // 1/1 a las 00:30: pasaron menos de 12 h, pero el año terminó → refrescar igual.
    const after = (ar(2027, 1, 1, 0) + 1800) * 1000;
    const stored = parseYearCache(json(serializeYearCache(before)), 2026)!;
    expect(yearCacheAction(stored, after, 2027)).toBe('refresh');
    expect(refreshCursor(stored.kind === 'activities' ? stored.cursor : null)).toEqual({ at: ar(2026, 12, 30, 19), ids: [] });

    // Lo releído: la del 31 cambió (AniList la juntó), una nueva a las 23:30, y nada del 2027.
    const fresh = [a(2, ar(2026, 12, 31, 19), { progress: '1 - 3' }), a(3, ar(2026, 12, 31, 23) + 1800)];
    const activities = mergeYearActivities(stored.kind === 'activities' ? stored.activities : [], fresh);

    // Si la relectura se corta, sigue en actividades y se reanuda.
    const cut = yearCacheAfterRead(2026, { activities, cursor: { at: fresh[1]!.createdAt, ids: [3] }, done: false }, after, 2027);
    expect(cut.kind).toBe('activities');
    expect(yearCacheAction(cut, after, 2027)).toBe('resume');

    // Leída entera: se compacta a totales (sin actividades) y queda para siempre.
    const closed = yearCacheAfterRead(2026, { activities, cursor: { at: fresh[1]!.createdAt, ids: [3] }, done: true }, after, 2027);
    expect(closed).toEqual({ kind: 'totals', year: 2026, savedAt: after, totals: yearTotals(activities, 2026) });
    const totals = closed.kind === 'totals' ? closed.totals : null;
    expect(totals?.rows.map((r) => [r.mediaId, r.month, r.episodes])).toEqual([
      [101, 6, 2],
      [102, 12, 3],
      [103, 12, 2],
    ]);
    const roundTrip = parseYearCache(json(serializeYearCache(closed)), 2026)!;
    expect(roundTrip).toEqual(closed);
    expect('activities' in (json(serializeYearCache(closed)) as object)).toBe(false);
    expect(yearCacheAction(roundTrip, after + 400 * 86_400_000, 2028)).toBe('ok');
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
    const T = ar(2025, 5, 1) * 1000;
    const broken = parseYearCache(
      {
        ...good,
        totals: {
          ...totals,
          rows: [...(totals.rows as unknown[]), { mediaId: -1, month: 3, episodes: 1, minutes: 24 }, { mediaId: 5, month: 13, episodes: 1, minutes: 24 }, { mediaId: 5, month: 3, episodes: 1.5, minutes: 24 }, { mediaId: 5, month: 3, episodes: 1, minutes: Number.NaN }],
          completedAt: { '': T, '-1': T, '1.5': T, '012': T, '7': T, '8': 'x' },
        },
      },
      2025,
    );
    expect(broken!.kind === 'totals' && broken!.totals.rows).toEqual(totals.rows);
    expect(broken!.kind === 'totals' && broken!.totals.completedAt).toEqual({ 7: T });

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

  it(`Revisor: al leer también hay tope de ${SUMMARY_MEDIA_MAX}, y quedan las más nuevas`, () => {
    const items: Record<number, unknown> = {};
    // 3.100 medias: la id más alta es la más nueva.
    for (let id = 1; id <= SUMMARY_MEDIA_MAX + 100; id++) items[id] = { media: media(id), at: NOW - (SUMMARY_MEDIA_MAX + 100 - id) * 1000 };
    const cache = parseMediaCache({ v: 1, items }, NOW);
    const ids = Object.keys(cache.items).map(Number);
    expect(ids).toHaveLength(SUMMARY_MEDIA_MAX);
    expect(Math.min(...ids)).toBe(101);
    expect(Math.max(...ids)).toBe(SUMMARY_MEDIA_MAX + 100);
  });
});
