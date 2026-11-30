import { describe, expect, it } from 'vitest';
import { buildImportCandidates, findSeason, planImport, type ImportCandidate, type Media } from '../src/index.ts';
import { makeMedia } from './fixtures.ts';

function chain(): Media[] {
  const s3 = makeMedia({ romaji: 'Show 3rd Season' });
  const s2 = makeMedia({ romaji: 'Show 2nd Season', relations: { edges: [{ relationType: 'SEQUEL', node: { id: s3.id, format: 'TV', type: 'ANIME' } }] } });
  const s1 = makeMedia({
    romaji: 'Show',
    relations: {
      edges: [
        { relationType: 'SEQUEL', node: { id: 999, format: 'MOVIE', type: 'ANIME' } },
        { relationType: 'SEQUEL', node: { id: s2.id, format: 'TV', type: 'ANIME' } },
      ],
    },
  });
  return [s1, s2, s3];
}

describe('findSeason', () => {
  it('sigue la cadena de secuelas TV', async () => {
    const all = chain();
    const byId = async (id: number) => all.find((m) => m.id === id)!;
    expect((await findSeason(all[0]!, 3, byId)).media.id).toBe(all[2]!.id);
    const missing = await findSeason(all[0]!, 5, byId);
    expect(missing).toMatchObject({ media: all[2], exact: false });
  });
});

describe('buildImportCandidates', () => {
  it('empareja y preselecciona solo coincidencias buenas', async () => {
    const all = chain();
    const candidates = await buildImportCandidates(
      [
        { key: 'a', show: 'Show', season: 2, episodeTitles: [], watched: 4, lastWatched: null },
        { key: 'b', show: 'Breaking Bad', season: 1, episodeTitles: [], watched: 4, lastWatched: null },
      ],
      {
        search: async (q) => (q === 'Show' ? [all[0]!] : [makeMedia({ romaji: 'Bleach' })]),
        fetchById: async (id) => all.find((m) => m.id === id)!,
      },
    );
    expect(candidates[0]).toMatchObject({ selected: true, seasonExact: true });
    expect(candidates[0]!.media!.id).toBe(all[1]!.id);
    expect(candidates[1]).toMatchObject({ media: null, selected: false });
  });
});

describe('planImport', () => {
  const base = (media: Media, watched: number, lastWatched: Date | null = new Date('2026-11-01')): ImportCandidate => ({
    key: String(media.id), show: 'x', season: 1, watched, lastWatched, media, score: 1, seasonExact: true, alternatives: [], selected: true,
  });
  const now = new Date('2026-11-29');

  it('marca completados y en pausa', () => {
    const done = makeMedia({ episodes: 12 });
    const old = makeMedia({ episodes: 24 });
    const recent = makeMedia({ episodes: null });
    const plans = planImport([base(done, 15), base(old, 3, new Date('2024-01-01')), base(recent, 5)], new Map(), now);
    expect(plans.map((p) => [p.status, p.progress])).toEqual([
      ['COMPLETED', 12],
      ['PAUSED', 3],
      ['CURRENT', 5],
    ]);
  });

  it('junta duplicados y no pisa progreso mayor', () => {
    const a = makeMedia({ episodes: 24 });
    const b = makeMedia({ episodes: 24 });
    const plans = planImport(
      [base(a, 3), base(a, 6), base(b, 2), { ...base(makeMedia(), 1), selected: false }],
      new Map([[b.id, { mediaId: b.id, status: 'CURRENT', progress: 10 }]]),
      now,
    );
    expect(plans).toHaveLength(1);
    expect(plans[0]).toMatchObject({ mediaId: a.id, progress: 6 });
  });
});

describe('buildImportCandidates con errores', () => {
  it('marca para reintentar en vez de descartar en silencio', async () => {
    const [c] = await buildImportCandidates(
      [{ key: 'a', show: 'Frieren', season: 1, episodeTitles: [], watched: 3, lastWatched: null }],
      { search: async () => { throw new Error('Too Many Requests.'); }, fetchById: async () => makeMedia() },
    );
    expect(c).toMatchObject({ media: null, selected: false, error: 'Too Many Requests.' });
  });
});
