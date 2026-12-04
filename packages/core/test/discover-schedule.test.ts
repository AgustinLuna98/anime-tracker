import { describe, expect, it } from 'vitest';
import {
  groupScheduleByDay,
  isMainstreamAiring,
  localDateKey,
  newAiredEpisodes,
  updateNotified,
  weekRange,
  zonedMidnight,
  type AiringItem,
} from '../src/index.ts';

const at = (iso: string) => Math.floor(Date.parse(iso) / 1000);
const item = (id: number, airingAt: number, mediaId = id, extra: Partial<AiringItem['media']> = {}): AiringItem => ({
  id,
  episode: id,
  airingAt,
  media: {
    id: mediaId,
    title: { romaji: `A${mediaId}`, english: null, native: null, userPreferred: `A${mediaId}` },
    format: 'TV',
    isAdult: false,
    coverImage: null,
    siteUrl: null,
    mediaListEntry: null,
    externalLinks: [],
    ...extra,
  },
});

describe('zonas horarias', () => {
  it('medianoche y fecha local en Argentina (UTC−3)', () => {
    expect(new Date(zonedMidnight(2026, 12, 7, 'America/Argentina/Buenos_Aires')).toISOString()).toBe('2026-12-07T03:00:00.000Z');
    expect(localDateKey(Date.parse('2026-12-08T02:30:00Z'))).toBe('2026-12-07');
  });

  it('respeta cambios de horario (Madrid, 29 mar 2026)', () => {
    expect(new Date(zonedMidnight(2026, 3, 29, 'Europe/Madrid')).toISOString()).toBe('2026-03-28T23:00:00.000Z');
    expect(new Date(zonedMidnight(2026, 3, 30, 'Europe/Madrid')).toISOString()).toBe('2026-03-29T22:00:00.000Z');
  });
});

describe('weekRange', () => {
  it('va de lunes a lunes en hora de Argentina, en segundos', () => {
    const w = weekRange(new Date('2026-12-03T15:00:00Z')); // jueves
    expect(w.start).toBe(at('2026-11-30T03:00:00Z'));
    expect(w.end).toBe(at('2026-12-07T03:00:00Z'));
    expect(w.days).toEqual(['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
  });

  it('un domingo a la noche sigue siendo la misma semana, y se puede correr', () => {
    const sunday = weekRange(new Date('2026-12-07T02:00:00Z')); // domingo 23:00 en Argentina
    expect(sunday.days[0]).toBe('2026-11-30');
    expect(weekRange(new Date('2026-12-03T15:00:00Z'), undefined, 1).days[0]).toBe('2026-12-07');
    expect(weekRange(new Date('2026-12-03T15:00:00Z'), undefined, -1).days[0]).toBe('2026-11-23');
  });
});

describe('groupScheduleByDay', () => {
  it('agrupa por día local con la hora, y el cambio de día por zona horaria', () => {
    const items = [
      item(2, at('2026-12-02T16:30:00Z')), // miércoles 2/12 13:30
      item(1, at('2026-12-02T03:00:00Z')), // miércoles 2/12 00:00 en Argentina
      item(3, at('2026-12-02T02:59:00Z')), // martes 1/12 23:59 en Argentina (miércoles en Japón)
    ];
    const days = groupScheduleByDay(items);
    expect(days.map((d) => [d.date, d.weekday, d.items.map((i) => [i.id, i.localTime])])).toEqual([
      ['2026-12-01', 2, [[3, '23:59']]],
      ['2026-12-02', 3, [[1, '00:00'], [2, '13:30']]],
    ]);
  });

  it('con los días de la semana, devuelve también los vacíos', () => {
    const w = weekRange(new Date('2026-12-03T15:00:00Z'));
    const days = groupScheduleByDay([item(1, at('2026-12-03T12:00:00Z'))], undefined, w.days);
    expect(days).toHaveLength(7);
    expect(days.map((d) => d.weekday)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(days[3]!.items).toHaveLength(1);
  });

  it('"Toda la temporada" descarta adultos y videoclips', () => {
    expect(isMainstreamAiring(item(1, 0))).toBe(true);
    expect(isMainstreamAiring(item(2, 0, 2, { isAdult: true }))).toBe(false);
    expect(isMainstreamAiring(item(3, 0, 3, { format: 'MUSIC' }))).toBe(false);
  });
});

describe('newAiredEpisodes (avisos)', () => {
  const now = Date.parse('2026-12-10T12:00:00Z');
  const hoursAgo = (h: number) => Math.floor((now - h * 3600_000) / 1000);

  it('avisa lo nuevo, una sola vez', () => {
    const items = [item(1, hoursAgo(2)), item(2, hoursAgo(1))];
    const first = newAiredEpisodes(items, { now, notified: [] });
    expect(first.notification).toMatchObject({ kind: 'episodes', items: [{ id: 1 }, { id: 2 }] });
    expect(first.markNotified.sort()).toEqual([1, 2]);
    expect(newAiredEpisodes(items, { now, notified: first.markNotified }).notification).toBeNull();
  });

  it('nunca avisa episodios de más de 3 días, pero los anota para no avisarlos después', () => {
    const r = newAiredEpisodes([item(1, hoursAgo(80)), item(2, hoursAgo(5))], { now, notified: [] });
    expect(r.notification).toMatchObject({ kind: 'episodes', items: [{ id: 2 }] });
    expect(r.markNotified.sort()).toEqual([1, 2]);
  });

  it('más de 3 nuevos (volver de vacaciones) → un solo resumen', () => {
    const items = [1, 2, 3, 4, 5, 6, 7, 8].map((i) => item(i, hoursAgo(i), i % 5));
    const r = newAiredEpisodes(items, { now, notified: [] });
    expect(r.notification).toMatchObject({ kind: 'summary', episodes: 8, animes: 5 });
  });

  it('ignora lo que todavía no salió y duplicados', () => {
    const r = newAiredEpisodes([item(1, hoursAgo(-1)), item(2, hoursAgo(1)), item(2, hoursAgo(1))], { now, notified: [] });
    expect(r.notification).toMatchObject({ kind: 'episodes', items: [{ id: 2 }] });
  });

  it('los avisados se guardan 30 días', () => {
    const day = 86_400_000;
    const kept = updateNotified([{ id: 1, at: now - 31 * day }, { id: 2, at: now - day }], [2, 3], now);
    expect(kept.map((e) => e.id).sort()).toEqual([2, 3]);
  });
});
