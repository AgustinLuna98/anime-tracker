import { describe, expect, it } from 'vitest';
import { crunchyrollEpisodeInfo, crunchyrollSeasonStart, extractHistoryItems, groupCrunchyrollHistory, reviveWatchGroups } from '../src/index.ts';

const v2 = (series: string, season: number, ep: number, extra: Record<string, unknown> = {}) => ({
  id: `h${series}${season}${ep}`,
  fully_watched: true,
  playhead: 1400,
  date_played: `2026-11-${String(ep).padStart(2, '0')}T20:00:00Z`,
  panel: {
    id: `E${season}${ep}`,
    type: 'episode',
    title: `Título ${ep}`,
    episode_metadata: {
      series_id: `S-${series}`,
      series_title: series,
      season_number: season,
      season_title: `${series} Season ${season}`,
      episode: String(ep),
      episode_number: ep,
      duration_ms: 1_440_000,
    },
  },
  ...extra,
});

describe('crunchyrollEpisodeInfo', () => {
  it('lee el formato v2', () => {
    expect(crunchyrollEpisodeInfo(v2('Frieren', 1, 8).panel)).toMatchObject({
      seriesTitle: 'Frieren',
      seasonNumber: 1,
      episodeNumber: 8,
      kind: 'episode',
    });
  });
  it('lee el formato v1 (campos planos)', () => {
    expect(
      crunchyrollEpisodeInfo({ id: 'X', title: 'Ep', series_title: 'Bleach', season_number: 2, episode: '5', episode_number: null }),
    ).toMatchObject({ seriesTitle: 'Bleach', seasonNumber: 2, episodeNumber: 5 });
  });
  it('reconoce películas', () => {
    expect(crunchyrollEpisodeInfo({ type: 'movie', title: 'Jujutsu Kaisen 0', movie_metadata: { movie_listing_title: 'Jujutsu Kaisen 0' } })).toMatchObject({
      kind: 'movie',
      seriesTitle: 'Jujutsu Kaisen 0',
    });
  });
});

describe('extractHistoryItems', () => {
  it('acepta data, items o una lista', () => {
    expect(extractHistoryItems({ data: [1] })).toHaveLength(1);
    expect(extractHistoryItems({ items: [1, 2] })).toHaveLength(2);
    expect(extractHistoryItems([1, 2, 3])).toHaveLength(3);
    expect(extractHistoryItems(null)).toEqual([]);
  });
});

describe('groupCrunchyrollHistory', () => {
  it('agrupa por serie y temporada y usa el episodio más alto', () => {
    const groups = groupCrunchyrollHistory([
      v2('Frieren', 1, 1),
      v2('Frieren', 1, 2),
      v2('Frieren', 1, 7),
      v2('Frieren', 1, 8, { fully_watched: false, playhead: 30 }),
      v2('Jujutsu Kaisen', 2, 3),
    ]);
    const frieren = groups.find((g) => g.show === 'Frieren')!;
    expect(frieren.watched).toBe(7);
    expect(frieren.season).toBe(1);
    expect(frieren.lastWatched?.toISOString()).toBe('2026-11-08T20:00:00.000Z');
    // Solo el ep 3 en el historial: no asumimos que viste el 1 y el 2.
    expect(groups.find((g) => g.show === 'Jujutsu Kaisen')!.watched).toBe(1);
  });
  it('cuenta episodios si la numeración no arranca en 1', () => {
    const groups = groupCrunchyrollHistory([v2('Show', 2, 13), v2('Show', 2, 14)]);
    expect(groups[0]!.watched).toBe(2);
  });
  it('cuenta como visto al 85 % aunque no esté marcado', () => {
    const groups = groupCrunchyrollHistory([v2('Show', 1, 1, { fully_watched: false, playhead: 1300 })]);
    expect(groups[0]!.watched).toBe(1);
  });
  it('omite series sin ningún episodio terminado', () => {
    expect(groupCrunchyrollHistory([v2('Show', 1, 1, { fully_watched: false, playhead: 10 })])).toEqual([]);
  });
  it('sobrevive a pasar por JSON', () => {
    const groups = groupCrunchyrollHistory([v2('Show', 1, 1)]);
    const revived = reviveWatchGroups(JSON.parse(JSON.stringify(groups)));
    expect(revived[0]!.lastWatched).toBeInstanceOf(Date);
  });
});

describe('crunchyrollSeasonStart', () => {
  it('devuelve el primer número de la temporada', () => {
    const body = { data: [14, 13, 15].map((n) => ({ id: `E${n}`, title: `Ep ${n}`, series_title: 'X', episode_number: n })) };
    expect(crunchyrollSeasonStart(body)).toBe(13);
    expect(crunchyrollSeasonStart({ data: [] })).toBeNull();
  });
});
