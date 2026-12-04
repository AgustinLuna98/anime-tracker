import { describe, expect, it } from 'vitest';
import { buildSeasonChain, currentSeason, groupRelations, relationLabel, sanitizeSynopsis, type ChainMedia, type RelationEdgeFull, type RelationNode } from '../src/index.ts';

const node = (id: number, format = 'TV', type = 'ANIME'): RelationNode => ({
  id,
  type,
  format,
  title: { romaji: `S${id}`, english: null, native: null, userPreferred: `S${id}` },
  season: null,
  seasonYear: 2000 + id,
  status: 'FINISHED',
  episodes: 12,
  coverImage: { large: null },
  siteUrl: null,
  mediaListEntry: null,
});
const edge = (relationType: string, n: RelationNode): RelationEdgeFull => ({ relationType, node: n });
const media = (id: number, edges: RelationEdgeFull[], format = 'TV'): ChainMedia => ({ ...node(id, format), relations: { edges } });

describe('currentSeason', () => {
  it('usa los cortes de AniList con la fecha de Japón', () => {
    expect(currentSeason(new Date('2026-12-03T12:00:00Z'))).toEqual({ season: 'FALL', year: 2026 });
    expect(currentSeason(new Date('2026-01-15T00:00:00Z'))).toEqual({ season: 'WINTER', year: 2026 });
    expect(currentSeason(new Date('2026-04-01T00:00:00Z'))).toEqual({ season: 'SPRING', year: 2026 });
    expect(currentSeason(new Date('2026-07-31T23:00:00Z'))).toEqual({ season: 'SUMMER', year: 2026 });
    // 31 dic 20:00 en Argentina ya es 1 de enero en Japón.
    expect(currentSeason(new Date('2026-12-31T23:30:00Z'))).toEqual({ season: 'WINTER', year: 2027 });
  });
});

describe('buildSeasonChain', () => {
  it('ordena PREQUEL → este → SEQUEL solo con las relaciones del anime y marca los extremos pendientes', () => {
    const start = media(2, [edge('PREQUEL', node(1)), edge('SEQUEL', node(3)), edge('SIDE_STORY', node(9, 'OVA'))]);
    const chain = buildSeasonChain(start);
    expect(chain.items.map((n) => n.id)).toEqual([1, 2, 3]);
    expect(chain.currentIndex).toBe(1);
    expect(chain.pendingIds.sort()).toEqual([1, 3]);
    expect('relations' in chain.items[1]!).toBe(false);
  });

  it('con los extremos cargados se extiende (2 niveles más de cada lado con una consulta)', () => {
    const start = media(3, [edge('PREQUEL', node(2)), edge('SEQUEL', node(4))]);
    const known = new Map<number, ChainMedia>([
      [2, media(2, [edge('PREQUEL', node(1)), edge('SEQUEL', node(3))])],
      [4, media(4, [edge('PREQUEL', node(3)), edge('SEQUEL', node(5, 'MOVIE'))])],
    ]);
    const chain = buildSeasonChain(start, known);
    expect(chain.items.map((n) => n.id)).toEqual([1, 2, 3, 4, 5]);
    expect(chain.currentIndex).toBe(2);
    expect(chain.pendingIds.sort()).toEqual([1, 5]);
  });

  it('ignora OVA/especiales, manga y ciclos', () => {
    const start = media(2, [
      edge('PREQUEL', node(7, 'OVA')),
      edge('PREQUEL', node(8, 'MANGA', 'MANGA')),
      edge('SEQUEL', node(3)),
    ]);
    const known = new Map<number, ChainMedia>([[3, media(3, [edge('SEQUEL', node(2))])]]); // ciclo 3 → 2
    expect(buildSeasonChain(start, known).items.map((n) => n.id)).toEqual([2, 3]);
  });

  it('un anime suelto es una cadena de uno', () => {
    expect(buildSeasonChain(media(5, []))).toMatchObject({ items: [{ id: 5 }], currentIndex: 0, pendingIds: [] });
  });
});

describe('groupRelations', () => {
  it('agrupa lo que no es temporada, con etiqueta en castellano, anime antes que manga', () => {
    const groups = groupRelations([
      edge('PREQUEL', node(1)),
      edge('SEQUEL', node(3)),
      edge('SIDE_STORY', node(4, 'OVA')),
      edge('SIDE_STORY', node(5, 'SPECIAL')),
      edge('SOURCE', node(6, 'MANGA', 'MANGA')),
      edge('SEQUEL', node(7, 'OVA')),
      edge('SPIN_OFF', node(8, 'ONA')),
    ]);
    expect(groups.map((g) => [g.label, g.isAnime, g.items.map((n) => n.id)])).toEqual([
      ['Secuela', true, [7]],
      ['Historia paralela', true, [4, 5]],
      ['Spin-off', true, [8]],
      ['Fuente original', false, [6]],
    ]);
    expect(relationLabel('ALGO_NUEVO')).toBe('Otra relación');
  });
});

describe('sanitizeSynopsis', () => {
  it('deja solo <br>, <i> y <b> sin atributos', () => {
    expect(sanitizeSynopsis('Uno<br><br/>dos <i class="x">tres</i> <b onclick="x()">cuatro</b> <strong>cinco</strong>')).toBe(
      'Uno<br><br>dos <i>tres</i> <b>cuatro</b> <b>cinco</b>',
    );
  });

  it('quita etiquetas peligrosas y su contenido cuando corresponde', () => {
    const out = sanitizeSynopsis('Hola <script>alert(1)</script><img src=x onerror=alert(1)><a href="javascript:x">link</a><iframe src=x></iframe>fin');
    expect(out).toBe('Hola linkfin');
    expect(out).not.toMatch(/<(?!\/?(b|i|br)>)/);
  });

  it('escapa < > & y comillas sueltos y conserva entidades válidas', () => {
    expect(sanitizeSynopsis('a < b && c > d &mdash; "x" &#39;y&#39; & z')).toBe('a &lt; b &amp;&amp; c &gt; d &mdash; &quot;x&quot; &#39;y&#39; &amp; z');
  });

  it('balancea etiquetas abiertas o cruzadas y elimina comentarios', () => {
    expect(sanitizeSynopsis('<b>uno <i>dos</b> tres')).toBe('<b>uno <i>dos</i></b> tres');
    expect(sanitizeSynopsis('</i>sin abrir<i>abierta')).toBe('sin abrir<i>abierta</i>');
    expect(sanitizeSynopsis('x<!-- <script>alert(1)</script> -->y')).toBe('xy');
    expect(sanitizeSynopsis(null)).toBe('');
  });
});

describe('sanitizeSynopsis: claves heredadas y etiquetas raras (M3-3)', () => {
  it('etiquetas con nombre de propiedades de Object no inyectan nada', () => {
    expect(sanitizeSynopsis('<constructor>hola</constructor>')).toBe('hola');
    expect(sanitizeSynopsis('<toString>x</toString> <valueOf>y</valueOf> <hasOwnProperty>z')).toBe('x y z');
    expect(sanitizeSynopsis('<__proto__>hola</__proto__>')).toBe('&lt;__proto__&gt;hola&lt;/__proto__&gt;');
    expect(sanitizeSynopsis('<constructor>a</constructor>')).not.toContain('function');
  });

  it('script/style autocerrados o sin cierre no se comen el resto del texto', () => {
    expect(sanitizeSynopsis('<script/>hola')).toBe('hola');
    expect(sanitizeSynopsis('<script />hola <b>mundo</b>')).toBe('hola <b>mundo</b>');
    expect(sanitizeSynopsis('antes <script>hola')).toBe('antes hola');
    expect(sanitizeSynopsis('<style>p{}</style>uno <style/>dos')).toBe('uno dos');
  });

  it('<script>…</script> se descarta con su contenido, también en mayúsculas o con espacios', () => {
    expect(sanitizeSynopsis('a<script>alert(1)</script>b')).toBe('ab');
    expect(sanitizeSynopsis('a<SCRIPT type="x">alert(1)</SCRIPT >b')).toBe('ab');
    expect(sanitizeSynopsis('a<script><b>x</b></script>b')).toBe('ab');
  });

  it('<img onerror> y otras etiquetas desconocidas se quitan solas', () => {
    expect(sanitizeSynopsis('a<img src=x onerror=alert(1)>b')).toBe('ab');
    expect(sanitizeSynopsis('a<img src="x" onerror="alert(1)"/>b<svg onload=alert(1)>c</svg>')).toBe('abc');
    expect(sanitizeSynopsis('<a href="javascript:alert(1)">link</a>')).toBe('link');
  });

  it('a <b> e <i> se les sacan los atributos', () => {
    expect(sanitizeSynopsis('<b style="x" onmouseover="alert(1)">uno</b> <i class=a id=b>dos</i> <em title="t">tres</em>')).toBe(
      '<b>uno</b> <i>dos</i> <i>tres</i>',
    );
  });

  it('etiquetas sin cerrar o mal formadas no rompen el resto', () => {
    expect(sanitizeSynopsis('<b>uno <i>dos')).toBe('<b>uno <i>dos</i></b>');
    expect(sanitizeSynopsis('uno <b dos')).toBe('uno &lt;b dos');
    expect(sanitizeSynopsis('uno <<b>>dos</b>')).toBe('uno &lt;<b>&gt;dos</b>');
    expect(sanitizeSynopsis('x </script> y')).toBe('x  y');
    const out = sanitizeSynopsis('<img src=x onerror=alert(1) <b>texto</b>');
    expect(out).toContain('texto');
    expect(out).not.toMatch(/<(?!\/?(b|i|br)>)/);
  });
});

describe('relationLabel: claves heredadas (M3-3)', () => {
  it('"constructor", "__proto__" y "toString" caen en "Otra relación"', () => {
    expect(relationLabel('constructor')).toBe('Otra relación');
    expect(relationLabel('__proto__')).toBe('Otra relación');
    expect(relationLabel('toString')).toBe('Otra relación');
    expect(relationLabel('SEQUEL')).toBe('Secuela');
  });

  it('groupRelations con un tipo "constructor" no se rompe', () => {
    const groups = groupRelations([edge('constructor', node(1, 'OVA')), edge('__proto__', node(2, 'OVA'))]);
    expect(groups.map((g) => g.label)).toEqual(['Otra relación', 'Otra relación']);
  });
});
