import { describe, expect, it } from 'vitest';
import {
  applyRadarScan,
  describeRadarNotice,
  emptyRadarCache,
  findSequelAlerts,
  formatFuzzyDate,
  hiddenRadarItems,
  hideRadarItem,
  isRadarScanDue,
  mergeRadarItems,
  nextEpisodeText,
  parseRadarCache,
  radarCacheKey,
  radarDateText,
  radarFormatLabel,
  radarGroups,
  radarNextEpisode,
  radarRelationText,
  radarStage,
  radarStatusLabel,
  removeRadarItem,
  saveRadarPartial,
  unhideRadarItem,
  RADAR_MAX_AIRING_AT,
  RADAR_SCAN_INTERVAL_MS,
  type RadarItem,
  type RadarNode,
  type RadarSourceMedia,
} from '../src/index.ts';
import { FRIEREN } from './fixtures/anilist-frieren-relations.ts';

const T1 = 154587;
const T2 = 182255;
const T3 = 209939;
const MAHOU = 170068;
const MAHOU_2 = 189513;
const MAHOU_3 = 206425;
const MUSIC = [169811, 175691];

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 9, 15); // 9/12/2026, 12:00 en Argentina

const entries = (...ids: number[]) => ids.map((mediaId) => ({ mediaId }));
const ids = (items: RadarItem[]) => items.map((i) => i.id);

function node(id: number, extra: Partial<RadarNode> = {}): RadarNode {
  return {
    id,
    type: 'ANIME',
    format: 'TV',
    status: 'NOT_YET_RELEASED',
    isAdult: false,
    startDate: null,
    nextAiringEpisode: null,
    title: { english: `Anime ${id}`, romaji: `Anime romaji ${id}` },
    coverImage: { large: `https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx${id}.jpg`, color: '#123456' },
    ...extra,
  };
}

function source(id: number, edges: [string, RadarNode][]): RadarSourceMedia {
  return {
    id,
    title: { english: null, romaji: `Fuente ${id}` },
    relations: { edges: edges.map(([relationType, n]) => ({ relationType, node: n })) },
  };
}

function item(id: number, extra: Partial<RadarItem> = {}): RadarItem {
  return {
    id,
    title: `Anime ${id}`,
    format: 'TV',
    status: 'anunciada',
    relation: 'SEQUEL',
    source: { id: 1, title: 'Fuente' },
    startDate: null,
    nextAiringEpisode: null,
    cover: null,
    color: null,
    ...extra,
  };
}

describe('findSequelAlerts con Frieren (datos reales)', () => {
  it('terminada T1: T2 y las dos historias paralelas ONA salen como "Te falta"; MUSIC y manga no', () => {
    const items = findSequelAlerts(entries(T1), [FRIEREN.t1]);
    expect(ids(items)).toEqual([T2, MAHOU_2, MAHOU]); // la más nueva primero
    expect(items.every((i) => i.status === 'te-falta')).toBe(true);
    for (const id of [...MUSIC, 118586]) expect(ids(items)).not.toContain(id);

    const t2 = items[0]!;
    expect(t2).toMatchObject({
      title: 'Frieren: Beyond Journey’s End Season 2',
      format: 'TV',
      relation: 'SEQUEL',
      source: { id: T1, title: 'Frieren: Beyond Journey’s End' },
      startDate: { year: 2026, month: 1, day: 16 },
      nextAiringEpisode: null,
    });
    expect(t2.cover).toMatch(/bx182255/);
    // Sin título en inglés: romaji.
    expect(items[2]).toMatchObject({ title: 'Sousou no Frieren: ●● no Mahou', relation: 'SIDE_STORY', format: 'ONA' });
  });

  it('cadena: terminó T1 y no vio T2 → muestra T2, no la T3 anunciada', () => {
    const items = findSequelAlerts(entries(T1), [FRIEREN.t1]);
    expect(ids(items)).toContain(T2);
    expect(ids(items)).not.toContain(T3);
  });

  it('terminadas T1 y T2 → T3 "Anunciada" (secuela de T2); el PREQUEL no cuenta', () => {
    const items = findSequelAlerts(entries(T1, T2), [FRIEREN.t1, FRIEREN.t2]);
    expect(ids(items)).toEqual([T3, MAHOU_3, MAHOU_2, MAHOU]);
    expect(items[0]).toMatchObject({
      status: 'anunciada',
      title: 'Sousou no Frieren 3rd Season',
      startDate: { year: 2027, month: 10, day: null },
      source: { id: T2, title: 'Frieren: Beyond Journey’s End Season 2' },
    });
    expect(radarStage(items[0]!)).toBe('anunciada'); // sin día exacto todavía
  });

  it.each(['PLANNING', 'DROPPED', 'CURRENT', 'PAUSED', 'COMPLETED'])('la secuela ya está en la lista (%s) → no sale', (status) => {
    const items = findSequelAlerts([{ mediaId: T1, status: 'COMPLETED' }, { mediaId: T2, status }], [FRIEREN.t1]);
    expect(ids(items)).not.toContain(T2);
    expect(ids(items)).toEqual([MAHOU_2, MAHOU]);
  });

  it('lo terminado cuenta como tuyo aunque falte en la lista A', () => {
    expect(ids(findSequelAlerts([], [FRIEREN.t1, FRIEREN.t2]))).not.toContain(T2);
  });
});

describe('findSequelAlerts: reglas', () => {
  it('estados: anunciada, en emisión (con próximo episodio), te falta; CANCELLED y HIATUS no', () => {
    const next = { episode: 3, airingAt: NOW / 1000 + 3600 };
    const src = source(1, [
      ['SEQUEL', node(10, { status: 'NOT_YET_RELEASED' })],
      ['SEQUEL', node(11, { status: 'RELEASING', nextAiringEpisode: next })],
      ['SEQUEL', node(12, { status: 'FINISHED', nextAiringEpisode: next })],
      ['SEQUEL', node(13, { status: 'CANCELLED' })],
      ['SEQUEL', node(14, { status: 'HIATUS' })],
    ]);
    const items = findSequelAlerts([], [src]);
    expect(items.map((i) => [i.id, i.status])).toEqual([
      [11, 'en-emision'],
      [10, 'anunciada'],
      [12, 'te-falta'],
    ]);
    expect(items[0]!.nextAiringEpisode).toEqual(next);
    expect(items[2]!.nextAiringEpisode).toBeNull();
  });

  it('formatos: la secuela cuenta en OVA y película; las paralelas y spin-offs no en OVA; nunca MUSIC, SPECIAL ni adultos', () => {
    const src = source(1, [
      ['SEQUEL', node(20, { format: 'OVA' })],
      ['SEQUEL', node(21, { format: 'MOVIE' })],
      ['SEQUEL', node(22, { format: 'SPECIAL' })],
      ['SEQUEL', node(23, { format: 'MUSIC' })],
      ['SEQUEL', node(24, { isAdult: true })],
      ['SEQUEL', node(25, { type: 'MANGA', format: 'MANGA' })],
      ['SIDE_STORY', node(26, { format: 'OVA' })],
      ['SIDE_STORY', node(27, { format: 'TV_SHORT' })],
      ['SPIN_OFF', node(28, { format: 'MOVIE' })],
      ['SPIN_OFF', node(29, { format: 'SPECIAL' })],
      ['SEQUEL', node(30, { format: null })],
    ]);
    expect(ids(findSequelAlerts([], [src])).sort()).toEqual([20, 21, 27, 28]);
  });

  it.each(['PREQUEL', 'ALTERNATIVE', 'CHARACTER', 'OTHER', 'ADAPTATION', 'SOURCE', 'SUMMARY', 'PARENT', 'COMPILATION'])(
    '%s no cuenta',
    (relationType) => {
      expect(findSequelAlerts([], [source(1, [[relationType, node(40)]])])).toEqual([]);
    },
  );

  it('si llega por dos relaciones gana la secuela; nodos null se ignoran', () => {
    const a = source(1, [['SIDE_STORY', node(50)]]);
    const b = source(2, [['SEQUEL', node(50)]]);
    const broken: RadarSourceMedia = { id: 3, title: { english: 'X', romaji: null }, relations: { edges: [{ relationType: 'SEQUEL', node: null }] } };
    const items = findSequelAlerts([], [a, b, broken, { ...broken, id: 4, relations: null }]);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ relation: 'SEQUEL', source: { id: 2, title: 'Fuente 2' } });
    expect(mergeRadarItems([items[0]!], [{ ...items[0]!, relation: 'SPIN_OFF' }])[0]!.relation).toBe('SEQUEL');
  });
});

describe('orden y grupos', () => {
  const airingSoon = item(1, { status: 'en-emision', nextAiringEpisode: { episode: 2, airingAt: 100 } });
  const airingLater = item(2, { status: 'en-emision', nextAiringEpisode: { episode: 5, airingAt: 200 } });
  const exact = item(3, { startDate: { year: 2027, month: 1, day: 16 } });
  const month = item(4, { startDate: { year: 2027, month: 4, day: null } });
  const yearOnly = item(5, { startDate: { year: 2027, month: null, day: null } });
  const noDate = item(6);
  const missingOld = item(7, { status: 'te-falta', startDate: { year: 2020, month: 1, day: 1 } });
  const missingNew = item(8, { status: 'te-falta', startDate: { year: 2025, month: 1, day: 1 } });

  it('en emisión → fecha más cercana → sin fecha; después "Te falta" (la más nueva primero)', () => {
    const shuffled = [noDate, missingOld, yearOnly, airingLater, exact, missingNew, month, airingSoon];
    expect(ids(mergeRadarItems([], shuffled))).toEqual([1, 2, 3, 4, 5, 6, 8, 7]);
  });

  it('radarGroups separa los dos grupos y saca las ocultas', () => {
    const groups = radarGroups([missingNew, exact, airingSoon, missingOld], [3, 7]);
    expect(ids(groups.active)).toEqual([1]);
    expect(ids(groups.missing)).toEqual([8]);
  });

  it('radarStage: anunciada, con fecha (día exacto), en emisión; "Te falta" no avisa', () => {
    expect(radarStage(noDate)).toBe('anunciada');
    expect(radarStage(month)).toBe('anunciada');
    expect(radarStage(exact)).toBe('con-fecha');
    expect(radarStage(airingSoon)).toBe('en-emision');
    expect(radarStage(missingNew)).toBeNull();
  });
});

describe('applyRadarScan: etapas y avisos', () => {
  const announced = item(100);
  const dated = item(100, { startDate: { year: 2027, month: 1, day: 16 } });
  const airing = item(100, { status: 'en-emision', nextAiringEpisode: { episode: 1, airingAt: 1 } });
  const finished = item(100, { status: 'te-falta' });

  it('el primer escaneo marca todo como visto sin avisar', () => {
    const { cache, notices } = applyRadarScan(null, [announced, item(101, { status: 'en-emision' }), item(102, { status: 'te-falta' })], NOW);
    expect(notices).toEqual([]);
    expect(cache.escaneadoEn).toBe(NOW);
    expect(cache.vistos).toEqual({ 100: { etapa: 'anunciada', avisadoEn: NOW }, 101: { etapa: 'en-emision', avisadoEn: NOW } });
    expect(ids(cache.items)).toEqual([101, 100, 102]);
  });

  it('avisa una vez por etapa: anunciada → con fecha → en emisión (3 como mucho)', () => {
    let { cache } = applyRadarScan(emptyRadarCache(), [], NOW);
    const etapas: string[] = [];
    for (const [i, state] of [announced, announced, dated, dated, airing, airing, dated].entries()) {
      const r = applyRadarScan(cache, [state], NOW + (i + 1) * DAY);
      cache = r.cache;
      etapas.push(...r.notices.map((n) => n.etapa));
    }
    expect(etapas).toEqual(['anunciada', 'con-fecha', 'en-emision']);
    expect(cache.vistos[100]!.etapa).toBe('en-emision');
  });

  it('si aparece ya en emisión avisa una sola vez (no repite las etapas anteriores)', () => {
    const { cache } = applyRadarScan(null, [], NOW);
    const r = applyRadarScan(cache, [airing], NOW + DAY);
    expect(r.notices.map((n) => [n.item.id, n.etapa, n.at])).toEqual([[100, 'en-emision', NOW + DAY]]);
    expect(applyRadarScan(r.cache, [dated], NOW + 2 * DAY).notices).toEqual([]);
  });

  it('pasa a FINISHED → baja a "Te falta" sin aviso; CANCELLED → desaparece en silencio', () => {
    const first = applyRadarScan(null, [airing, item(101)], NOW).cache;
    const r = applyRadarScan(first, [finished], NOW + DAY);
    expect(r.notices).toEqual([]);
    expect(r.cache.items).toEqual([finished]);
  });

  it('ocultas: no avisan, se registran en silencio y al deshacer no avisan lo viejo', () => {
    let cache = applyRadarScan(null, [announced], NOW).cache;
    cache = hideRadarItem(cache, 100);
    expect(hideRadarItem(cache, 100)).toBe(cache);
    const r = applyRadarScan(cache, [dated], NOW + DAY);
    expect(r.notices).toEqual([]);
    expect(r.cache.ocultos).toEqual([100]);
    expect(radarGroups(r.cache.items, r.cache.ocultos).active).toEqual([]);
    expect(ids(hiddenRadarItems(r.cache))).toEqual([100]);
    const back = unhideRadarItem(r.cache, 100);
    expect(back.ocultos).toEqual([]);
    expect(applyRadarScan(back, [dated], NOW + 2 * DAY).notices).toEqual([]);
  });

  it('"Agregar a Pendientes" la saca en el momento y conserva lo visto', () => {
    const cache = saveRadarPartial(applyRadarScan(null, [announced, item(101)], NOW).cache, {
      offset: 100,
      perChunk: 100,
      startedAt: NOW,
      items: [announced],
    });
    const after = removeRadarItem(cache, 100);
    expect(ids(after.items)).toEqual([101]);
    expect(after.pendiente!.items).toEqual([]);
    expect(after.vistos[100]).toBeDefined();
  });

  it('una obra nueva después del primer escaneo avisa; lo visto de las que se fueron se olvida a los 180 días', () => {
    let cache = applyRadarScan(null, [announced], NOW).cache;
    const r = applyRadarScan(cache, [item(200, { status: 'en-emision' })], NOW + DAY);
    expect(r.notices.map((n) => n.item.id)).toEqual([200]);
    expect(Object.keys(r.cache.vistos)).toEqual(['100', '200']);
    cache = applyRadarScan(r.cache, [], NOW + 181 * DAY).cache;
    expect(cache.vistos).toEqual({});
  });
});

describe('caché', () => {
  it('toca escanear sin caché, sin escaneo completo, a las 24 h o con uno a medias', () => {
    expect(isRadarScanDue(null, NOW)).toBe(true);
    expect(isRadarScanDue(emptyRadarCache(), NOW)).toBe(true);
    const done = applyRadarScan(null, [], NOW).cache;
    expect(isRadarScanDue(done, NOW + RADAR_SCAN_INTERVAL_MS - 1)).toBe(false);
    expect(isRadarScanDue(done, NOW + RADAR_SCAN_INTERVAL_MS)).toBe(true);
    expect(isRadarScanDue(saveRadarPartial(done, { offset: 500, perChunk: 100, items: [], startedAt: NOW }), NOW + 1)).toBe(true);
    expect(radarCacheKey(42)).toBe('anime-tracker.radar.v1.42');
  });

  it('parseRadarCache: ida y vuelta por JSON, y descarta lo roto', () => {
    const { cache } = applyRadarScan(null, findSequelAlerts(entries(T1, T2), [FRIEREN.t1, FRIEREN.t2]), NOW);
    const withHidden = saveRadarPartial(hideRadarItem(cache, MAHOU), { offset: 100, perChunk: 50, items: [item(9)], startedAt: NOW });
    expect(parseRadarCache(JSON.parse(JSON.stringify(withHidden)))).toEqual(withHidden);

    expect(parseRadarCache(null)).toBeNull();
    expect(parseRadarCache('x')).toBeNull();
    expect(
      parseRadarCache({
        escaneadoEn: 'ayer',
        items: [item(1), { id: 2 }, null],
        vistos: { 1: { etapa: 'anunciada', avisadoEn: 5 }, 2: { etapa: 'otra', avisadoEn: 5 }, x: { etapa: 'anunciada', avisadoEn: 5 } },
        ocultos: [3, 3, 'x'],
        pendiente: { offset: -1, perChunk: 100, startedAt: 1 },
      }),
    ).toEqual({ escaneadoEn: null, items: [item(1)], vistos: { 1: { etapa: 'anunciada', avisadoEn: 5 } }, ocultos: [3], pendiente: null });
  });
});

describe('textos', () => {
  it('fecha con la precisión que haya', () => {
    expect(formatFuzzyDate({ year: 2027, month: 1, day: 16 })).toBe('16 ene 2027');
    expect(formatFuzzyDate({ year: 2027, month: 4, day: null })).toBe('Abril 2027');
    expect(formatFuzzyDate({ year: 2027, month: null, day: null })).toBe('2027');
    expect(formatFuzzyDate({ year: 2027, month: null, day: 3 })).toBe('2027');
    expect(formatFuzzyDate({ year: null, month: 4, day: 1 })).toBe('Sin fecha');
    expect(formatFuzzyDate(null)).toBe('Sin fecha');
  });

  it('próximo episodio en días de calendario de Argentina', () => {
    const at = (ms: number) => ({ episode: 3, airingAt: Math.floor(ms / 1000) });
    expect(nextEpisodeText(at(NOW + 2 * DAY), NOW)).toBe('Ep 3 sale en 2 días');
    expect(nextEpisodeText(at(NOW + DAY), NOW)).toBe('Ep 3 sale mañana');
    // 9/12 23:30 en Argentina (02:30 UTC del 10/12) sigue siendo hoy.
    expect(nextEpisodeText(at(Date.UTC(2026, 11, 10, 2, 30)), NOW)).toBe('Ep 3 sale hoy');
    expect(nextEpisodeText(at(Date.UTC(2026, 11, 10, 3, 30)), NOW)).toBe('Ep 3 sale mañana');
    expect(nextEpisodeText(at(NOW - 1000), NOW)).toBe('Ep 3 ya salió');
  });

  it('chips, relación y línea de fecha', () => {
    expect(['TV', 'TV_SHORT', 'ONA', 'MOVIE', 'OVA'].map(radarFormatLabel)).toEqual(['Temporada', 'Temporada', 'Temporada', 'Película', 'OVA']);
    expect(['anunciada', 'en-emision', 'te-falta'].map((s) => radarStatusLabel(s as RadarItem['status']))).toEqual([
      'Anunciada',
      'En emisión',
      'Te falta',
    ]);
    const [t3, mahou3] = findSequelAlerts(entries(T1, T2), [FRIEREN.t1, FRIEREN.t2]);
    expect(radarRelationText(t3!)).toBe('Secuela de Frieren: Beyond Journey’s End Season 2');
    expect(radarRelationText(mahou3!)).toBe('Historia paralela de Frieren: Beyond Journey’s End Season 2');
    expect(radarRelationText({ relation: 'SPIN_OFF', source: { id: 1, title: 'X' } })).toBe('Spin-off de X');
    expect(radarDateText(t3!, NOW)).toBe('Octubre 2027');
    const airing = item(1, { status: 'en-emision', startDate: { year: 2026, month: 10, day: 1 }, nextAiringEpisode: { episode: 3, airingAt: (NOW + 2 * DAY) / 1000 } });
    expect(radarDateText(airing, NOW)).toBe('Ep 3 sale en 2 días');
    expect(radarDateText({ ...airing, nextAiringEpisode: null }, NOW)).toBe('1 oct 2026');
  });

  it('aviso de la campanita', () => {
    const [t3] = findSequelAlerts(entries(T1, T2), [FRIEREN.t1, FRIEREN.t2]);
    expect(describeRadarNotice({ item: t3!, etapa: 'anunciada', at: NOW })).toEqual({
      animeId: T3,
      href: `#/anime/${T3}`,
      cover: t3!.cover,
      color: t3!.color,
      before: 'Anunciaron ',
      title: 'Sousou no Frieren 3rd Season',
      after: '',
      subtitle: 'Secuela de Frieren: Beyond Journey’s End Season 2',
      date: 'Octubre 2027',
      etapa: 'anunciada',
      at: NOW,
    });
    expect(describeRadarNotice({ item: t3!, etapa: 'con-fecha', at: NOW })).toMatchObject({ before: '', after: ' ya tiene fecha' });
    expect(describeRadarNotice({ item: t3!, etapa: 'en-emision', at: NOW })).toMatchObject({ before: 'Empezó ', after: '' });
  });
});

describe('validación de datos de AniList y de la caché (revisión y QA de la fase 10)', () => {
  const COVER = 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx9.jpg';
  const BAD_COVERS = ['javascript:alert(1)', 'https://evil.example/pixel.png', 'http://s4.anilist.co/x.jpg', 42];
  const BAD_IDS = [0, -1, -3.5, 1.5, 1e25, Number.NaN, Infinity, '12'];
  const single = (n: RadarNode, src = source(1, [])) => findSequelAlerts([], [{ ...src, relations: { edges: [{ relationType: 'SEQUEL', node: n }] } }]);

  it('radarItemFrom: la portada solo si es de AniList por https, y el color solo hex', () => {
    for (const large of BAD_COVERS) {
      expect(single(node(9, { coverImage: { large: large as string, color: '#fff' } }))[0]!.cover).toBeNull();
    }
    expect(single(node(9, { coverImage: { large: COVER, color: '#fff' } }))[0]).toMatchObject({ cover: COVER, color: '#fff' });
    for (const color of ['red', 'url(x)', '#12345', '#1234567', 'expression(alert(1))']) {
      expect(single(node(9, { coverImage: { large: COVER, color } }))[0]!.color).toBeNull();
    }
  });

  it('radarItemFrom: id del anime y de la fuente, enteros positivos seguros', () => {
    for (const id of BAD_IDS) {
      expect(single(node(id as number))).toEqual([]);
      expect(single(node(9), { ...source(1, []), id: id as number })).toEqual([]);
    }
    expect(ids(single(node(Number.MAX_SAFE_INTEGER)))).toEqual([Number.MAX_SAFE_INTEGER]);
  });

  it('radarItemFrom: fechas y próximo episodio rotos quedan en null', () => {
    const [anunciada] = single(node(9, { startDate: { year: 'abc', month: 1, day: 1 } as never }));
    expect(anunciada!.startDate).toBeNull();
    const [emision] = single(node(9, { status: 'RELEASING', nextAiringEpisode: { episode: 3, airingAt: 'roto' } as never }));
    expect(emision!.nextAiringEpisode).toBeNull();
    const [fecha] = single(node(9, { startDate: { year: 2027, month: 13, day: 5 } }));
    expect(fecha!.startDate).toEqual({ year: 2027, month: null, day: null });
  });

  it('parseRadarCache reconstruye cada ítem: sin campos extra, portada, color, formato, fechas y episodio validados', () => {
    const raw = {
      escaneadoEn: NOW,
      items: [
        { ...item(1), cover: 'javascript:alert(1)', color: 'red', extra: '<img onerror=x>' },
        { ...item(2), cover: COVER, color: '#ABCDEF', startDate: { year: 'abc', month: 1, day: 1 } },
        { ...item(3), status: 'en-emision', nextAiringEpisode: { episode: 3, airingAt: 'roto' } },
        { ...item(4), status: 'anunciada', nextAiringEpisode: { episode: 1, airingAt: 1 } },
        { ...item(5), format: 'MUSIC' },
        { ...item(6), relation: 'SIDE_STORY', format: 'OVA' },
        { ...item(7), relation: 'PREQUEL' },
        { ...item(8), title: 5 },
      ],
    };
    const cache = parseRadarCache(raw)!;
    expect(cache.items).toEqual([
      item(1),
      { ...item(2), cover: COVER, color: '#ABCDEF', startDate: null },
      { ...item(3), status: 'en-emision', nextAiringEpisode: null },
      item(4),
    ]);
    expect(Object.keys(cache.items[0]!)).not.toContain('extra');
  });

  it('parseRadarCache descarta ítems con id o source.id que no son enteros positivos seguros', () => {
    for (const id of BAD_IDS) {
      expect(parseRadarCache({ items: [{ ...item(1), id }] })!.items).toEqual([]);
      expect(parseRadarCache({ items: [{ ...item(1), source: { id, title: 'Fuente' } }] })!.items).toEqual([]);
      expect(parseRadarCache({ pendiente: { offset: 0, perChunk: 100, startedAt: NOW, items: [{ ...item(1), id }] } })!.pendiente!.items).toEqual([]);
    }
  });

  it('parseRadarCache: vistos con claves de id escritas tal cual; ocultos enteros positivos; pendiente con enteros', () => {
    const seen = { etapa: 'anunciada', avisadoEn: 5 };
    const cache = parseRadarCache({
      vistos: { '': seen, '-1': seen, '1.5': seen, '012': seen, '1e3': seen, '99999999999999999999': seen, '0': seen, '12': seen },
      ocultos: [0, -2, 1.5, 1e25, Number.NaN, 4, 4],
    })!;
    expect(cache.vistos).toEqual({ 12: seen });
    expect(cache.ocultos).toEqual([4]);
    const pend = (p: object) => parseRadarCache({ pendiente: { offset: 0, perChunk: 100, startedAt: NOW, ...p } })!.pendiente;
    expect(pend({})).toMatchObject({ offset: 0, perChunk: 100 });
    expect(pend({ offset: 1.5 })).toBeNull();
    expect(pend({ perChunk: 0.5 })).toBeNull();
    expect(pend({ perChunk: 0 })).toBeNull();
    expect(pend({ perChunk: 501 })).toBeNull();
    expect(pend({ offset: -1 })).toBeNull();
  });

  it('QA: airingAt "roto" no tira RangeError; cae a la fecha', () => {
    const cached = parseRadarCache({
      items: [{ ...item(3), status: 'en-emision', startDate: { year: 2027, month: 1, day: 16 }, nextAiringEpisode: { episode: 3, airingAt: 'roto' } }],
    })!.items[0]!;
    expect(radarDateText(cached, NOW)).toBe('16 ene 2027');
    // Aunque el ítem no pase por la caché.
    const raw = item(3, { status: 'en-emision', nextAiringEpisode: { episode: 3, airingAt: 'roto' as never } });
    expect(() => radarDateText(raw, NOW)).not.toThrow();
    expect(radarDateText(raw, NOW)).toBe('Sin fecha');
    expect(nextEpisodeText({ episode: 3, airingAt: Number.NaN }, NOW)).toBe('Ep 3 sin fecha');
    expect(nextEpisodeText({ episode: 3, airingAt: Infinity }, NOW)).toBe('Ep 3 sin fecha');
  });

  it('Revisor: airingAt enorme (más allá de 2100) no tira RangeError; cae a la fecha', () => {
    expect(RADAR_MAX_AIRING_AT).toBe(4_102_444_800);
    expect(radarNextEpisode({ episode: 3, airingAt: RADAR_MAX_AIRING_AT })).toEqual({ episode: 3, airingAt: RADAR_MAX_AIRING_AT });
    for (const airingAt of [RADAR_MAX_AIRING_AT + 1, 8.64e12 + 1, Number.MAX_SAFE_INTEGER]) {
      expect(radarNextEpisode({ episode: 3, airingAt })).toBeNull();
      const raw = item(3, { status: 'en-emision', startDate: { year: 2027, month: 1, day: 16 }, nextAiringEpisode: { episode: 3, airingAt } });
      expect(() => radarDateText(raw, NOW)).not.toThrow();
      expect(radarDateText(raw, NOW)).toBe('16 ene 2027');
      expect(parseRadarCache({ items: [raw] })!.items[0]!.nextAiringEpisode).toBeNull();
      expect(single(node(9, { status: 'RELEASING', nextAiringEpisode: { episode: 3, airingAt } }))[0]!.nextAiringEpisode).toBeNull();
      // Llamada directa con un valor sin limpiar: tampoco tira.
      expect(() => nextEpisodeText({ episode: 3, airingAt }, NOW)).not.toThrow();
    }
    expect(nextEpisodeText({ episode: 3, airingAt: Number.MAX_SAFE_INTEGER }, NOW)).toBe('Ep 3 sin fecha');
  });

  it('QA: año "abc" no se muestra como "1 ene abc"', () => {
    expect(formatFuzzyDate({ year: 'abc', month: 1, day: 1 } as never)).toBe('Sin fecha');
    expect(formatFuzzyDate({ year: 2027, month: 1, day: 1.5 })).toBe('Enero 2027');
    expect(formatFuzzyDate({ year: 2027.5, month: 1, day: 1 })).toBe('Sin fecha');
    expect(parseRadarCache({ items: [{ ...item(2), startDate: { year: 'abc', month: 1, day: 1 } }] })!.items[0]!.startDate).toBeNull();
  });

  it('QA: describeRadarNotice solo arma #/anime/{entero positivo}; si no, null', () => {
    for (const id of BAD_IDS) expect(describeRadarNotice({ item: item(id as number), etapa: 'anunciada', at: NOW })).toBeNull();
    const ok = describeRadarNotice({ item: item(7, { cover: 'javascript:alert(1)', color: 'red' }), etapa: 'anunciada', at: NOW })!;
    expect(ok.href).toMatch(/^#\/anime\/[1-9]\d*$/);
    expect(ok).toMatchObject({ href: '#/anime/7', cover: null, color: null });
  });

  it('hideRadarItem ignora ids inválidos', () => {
    const cache = emptyRadarCache();
    for (const id of BAD_IDS) expect(hideRadarItem(cache, id as number)).toBe(cache);
  });
});
