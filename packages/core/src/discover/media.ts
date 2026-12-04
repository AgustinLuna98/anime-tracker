import type { ChainMedia, MediaSeason, RelationEdgeFull, RelationNode } from './types.ts';

// ---------------------------------------------------------------- temporada actual

/**
 * La temporada de AniList para una fecha: WINTER (ene–mar), SPRING (abr–jun),
 * SUMMER (jul–sep) y FALL (oct–dic). Se usa la fecha de Japón, que es la que usa AniList.
 */
export function currentSeason(date: Date = new Date()): { season: MediaSeason; year: number } {
  const japan = new Date(date.getTime() + 9 * 3600_000);
  const month = japan.getUTCMonth(); // 0–11
  const season: MediaSeason = month < 3 ? 'WINTER' : month < 6 ? 'SPRING' : month < 9 ? 'SUMMER' : 'FALL';
  return { season, year: japan.getUTCFullYear() };
}

// ---------------------------------------------------------------- cadena de temporadas

/** Formatos que cuentan como "temporada" en la línea PREQUEL → este → SEQUEL. */
export const CHAIN_FORMATS: ReadonlySet<string> = new Set(['TV', 'TV_SHORT', 'ONA', 'MOVIE']);

const isChainEdge = (e: RelationEdgeFull, kind: 'PREQUEL' | 'SEQUEL') =>
  e.relationType === kind && e.node.type === 'ANIME' && CHAIN_FORMATS.has(e.node.format ?? '');

export interface SeasonChain {
  /** De la primera a la última conocida; incluye el anime de partida. */
  items: RelationNode[];
  /** Posición del anime de partida en `items`. */
  currentIndex: number;
  /**
   * Extremos de los que todavía no se conocen sus relaciones: con `fetchMediaByIds(ids)`
   * (una consulta) y volver a llamar con `known`, la cadena se extiende hasta 2 niveles más.
   */
  pendingIds: number[];
}

/**
 * Arma la línea de temporadas PREQUEL → este → SEQUEL (solo TV/TV_SHORT/ONA/MOVIE de anime).
 * Usa las relaciones del anime de partida y, si se pasan, las de otros ya cargados
 * (`known`, por id). Corta ciclos y bifurcaciones (sigue la primera precuela/secuela).
 */
export function buildSeasonChain(start: ChainMedia, known: Map<number, ChainMedia> = new Map()): SeasonChain {
  const seen = new Set<number>([start.id]);
  const pending = new Set<number>();
  const full = (id: number) => (id === start.id ? start : known.get(id));

  const walk = (kind: 'PREQUEL' | 'SEQUEL'): RelationNode[] => {
    const out: RelationNode[] = [];
    let current: ChainMedia | undefined = start;
    while (current) {
      const edge: RelationEdgeFull | undefined = (current.relations?.edges ?? []).find(
        (e) => isChainEdge(e, kind) && !seen.has(e.node.id),
      );
      if (!edge) break;
      seen.add(edge.node.id);
      const loaded = full(edge.node.id);
      out.push(loaded ? stripRelations(loaded) : edge.node);
      if (!loaded) {
        pending.add(edge.node.id);
        break;
      }
      current = loaded;
    }
    return out;
  };

  const before = walk('PREQUEL').reverse();
  const after = walk('SEQUEL');
  return { items: [...before, stripRelations(start), ...after], currentIndex: before.length, pendingIds: [...pending] };
}

function stripRelations(m: ChainMedia): RelationNode {
  const { relations: _relations, ...node } = m;
  return node;
}

// ---------------------------------------------------------------- otras relaciones

// Map (no objeto plano): `relationType` viene de AniList y "constructor" o "__proto__"
// no pueden encontrar nada heredado.
const RELATION_LABELS: ReadonlyMap<string, string> = new Map([
  ['PREQUEL', 'Precuela'],
  ['SEQUEL', 'Secuela'],
  ['PARENT', 'Historia principal'],
  ['SIDE_STORY', 'Historia paralela'],
  ['SPIN_OFF', 'Spin-off'],
  ['ALTERNATIVE', 'Versión alternativa'],
  ['ADAPTATION', 'Adaptación'],
  ['SOURCE', 'Fuente original'],
  ['SUMMARY', 'Resumen'],
  ['COMPILATION', 'Recopilación'],
  ['CONTAINS', 'Contiene'],
  ['CHARACTER', 'Personajes en común'],
  ['OTHER', 'Otra relación'],
]);

const RELATION_ORDER = [...RELATION_LABELS.keys()];

export function relationLabel(relationType: string): string {
  return RELATION_LABELS.get(relationType) ?? 'Otra relación';
}

export interface RelationGroup {
  relationType: string;
  label: string;
  /** false para manga/novela: se muestran sin acciones (la app es de anime). */
  isAnime: boolean;
  items: RelationNode[];
}

/**
 * Las relaciones que NO van en la línea de temporadas, agrupadas por tipo con la
 * etiqueta en castellano (Historia paralela, Spin-off, Película, Fuente…). Anime y
 * manga/novela van en grupos separados.
 */
export function groupRelations(edges: RelationEdgeFull[]): RelationGroup[] {
  const groups = new Map<string, RelationGroup>();
  for (const e of edges) {
    if (isChainEdge(e, 'PREQUEL') || isChainEdge(e, 'SEQUEL')) continue;
    const isAnime = e.node.type === 'ANIME';
    const key = `${e.relationType}|${isAnime}`;
    let g = groups.get(key);
    if (!g) {
      g = { relationType: e.relationType, label: relationLabel(e.relationType), isAnime, items: [] };
      groups.set(key, g);
    }
    if (!g.items.some((n) => n.id === e.node.id)) g.items.push(e.node);
  }
  const rank = (t: string) => {
    const i = RELATION_ORDER.indexOf(t);
    return i < 0 ? RELATION_ORDER.length : i;
  };
  return [...groups.values()].sort((a, b) => Number(b.isAnime) - Number(a.isAnime) || rank(a.relationType) - rank(b.relationType));
}

// ---------------------------------------------------------------- sinopsis

// Map (no objeto plano): el nombre de la etiqueta viene de la sinopsis; <constructor> o
// <toString> no pueden encontrar nada heredado del prototipo.
const ALLOWED: ReadonlyMap<string, 'b' | 'i' | 'br'> = new Map([
  ['b', 'b'],
  ['strong', 'b'],
  ['i', 'i'],
  ['em', 'i'],
  ['br', 'br'],
]);
const DROP_CONTENT = new Set(['script', 'style', 'iframe', 'object', 'noscript', 'template']);
const ENTITY = /^&(#\d{1,7}|#x[0-9a-f]{1,6}|[a-z][a-z0-9]{1,31});/i;

/**
 * Sinopsis de AniList (HTML) lista para mostrar: solo <br>, <i> y <b>, sin atributos.
 * El resto de las etiquetas se quita (se conserva el texto); el contenido de
 * script/style/iframe… se descarta solo si la etiqueta se abre y se cierra (un
 * `<script/>` autocerrado o sin cierre se quita solo, sin perder lo que sigue). Los
 * comentarios se eliminan, `<` `>` `&` y comillas sueltos se escapan, las etiquetas
 * quedan balanceadas y lo que no parece una etiqueta ("<__proto__>", "a < b") queda como
 * texto escapado. El resultado es seguro para insertar como HTML.
 */
export function sanitizeSynopsis(html: string | null | undefined): string {
  if (!html) return '';
  const src = html.replace(/<!--[\s\S]*?(-->|$)/g, '');
  let out = '';
  const open: ('b' | 'i')[] = [];
  let dropping: string | null = null;
  let i = 0;
  while (i < src.length) {
    const c = src[i]!;
    if (c === '<') {
      // Como en HTML: "<" seguido de un espacio (p. ej. "a < b") no abre una etiqueta.
      const m = /^<(\/?)([a-z][a-z0-9]*)\b[^<>]*?(\/?)\s*>/i.exec(src.slice(i));
      if (m) {
        i += m[0].length;
        const closing = m[1] === '/';
        const name = m[2]!.toLowerCase();
        if (dropping) {
          if (closing && name === dropping) dropping = null;
          continue;
        }
        if (!closing && DROP_CONTENT.has(name)) {
          // Solo se descarta el contenido si hay un cierre más adelante; autocerrada o sin
          // cierre, se quita únicamente la etiqueta.
          const selfClosing = m[3] === '/';
          if (!selfClosing && new RegExp(`</${name}\\s*>`, 'i').test(src.slice(i))) dropping = name;
          continue;
        }
        const tag = ALLOWED.get(name);
        if (tag === 'br') out += '<br>';
        else if (tag && !closing) {
          open.push(tag);
          out += `<${tag}>`;
        } else if (tag && closing) {
          const at = open.lastIndexOf(tag);
          if (at >= 0) {
            // Cierra también lo que quedó abierto adentro, para no dejar etiquetas cruzadas.
            for (const t of open.splice(at).reverse()) out += `</${t}>`;
          }
        }
        continue;
      }
      if (!dropping) out += '&lt;';
      i++;
      continue;
    }
    if (dropping) {
      i++;
      continue;
    }
    if (c === '>') out += '&gt;';
    else if (c === '&') {
      const ent = ENTITY.exec(src.slice(i));
      if (ent) {
        out += ent[0];
        i += ent[0].length;
        continue;
      }
      out += '&amp;';
    } else if (c === '"') out += '&quot;';
    else out += c;
    i++;
  }
  for (const t of open.reverse()) out += `</${t}>`;
  return out.trim();
}
