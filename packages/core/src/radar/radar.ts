/*
 * Radar de secuelas (anexo 2026-12-09-radar-y-resumen-design, función 1): qué secuelas,
 * historias paralelas y spin-offs de lo que ya terminaste todavía no están en tu lista, en qué
 * etapa están y qué avisos ya se dieron. Todo son funciones puras; las consultas están en api.ts.
 */

import { anilistImage } from '../discover/api.ts';

export type RadarRelation = 'SEQUEL' | 'SIDE_STORY' | 'SPIN_OFF';
/** Lo que muestra el chip de estado. */
export type RadarStatus = 'anunciada' | 'en-emision' | 'te-falta';
/** Cada etapa avisa una sola vez, en este orden. */
export type RadarStage = 'anunciada' | 'con-fecha' | 'en-emision';

/** Fecha de AniList: cualquiera de las partes puede faltar. */
export interface FuzzyDate {
  year: number | null;
  month: number | null;
  day: number | null;
}

export interface RadarTitle {
  english: string | null;
  romaji: string | null;
}

/** El nodo de una relación, tal como lo trae la consulta B. */
export interface RadarNode {
  id: number;
  type: string | null;
  format: string | null;
  status: string | null;
  isAdult: boolean | null;
  startDate: FuzzyDate | null;
  nextAiringEpisode: { episode: number; airingAt: number } | null;
  title: RadarTitle;
  coverImage: { large: string | null; color: string | null } | null;
}

/** Un anime terminado con sus relaciones directas. */
export interface RadarSourceMedia {
  id: number;
  title: RadarTitle;
  relations: { edges: { relationType: string; node: RadarNode | null }[] } | null;
}

export interface RadarItem {
  id: number;
  /** En inglés; si no hay, romaji. */
  title: string;
  format: string;
  status: RadarStatus;
  relation: RadarRelation;
  /** El anime terminado del que sale ("Secuela de …"). */
  source: { id: number; title: string };
  startDate: FuzzyDate | null;
  nextAiringEpisode: { episode: number; airingAt: number } | null;
  cover: string | null;
  color: string | null;
}

/** Formatos que cuentan para cada relación (decisión de Agustín: sin OVA ni especiales en las paralelas). */
export const RADAR_FORMATS: Readonly<Record<RadarRelation, ReadonlySet<string>>> = {
  SEQUEL: new Set(['TV', 'TV_SHORT', 'ONA', 'MOVIE', 'OVA']),
  SIDE_STORY: new Set(['TV', 'TV_SHORT', 'ONA', 'MOVIE']),
  SPIN_OFF: new Set(['TV', 'TV_SHORT', 'ONA', 'MOVIE']),
};

/** Si una obra llega por dos relaciones, gana la de menor número. */
const RELATION_PRIORITY: Record<RadarRelation, number> = { SEQUEL: 0, SIDE_STORY: 1, SPIN_OFF: 2 };

const STATUS_BY_MEDIA: Record<string, RadarStatus> = {
  NOT_YET_RELEASED: 'anunciada',
  RELEASING: 'en-emision',
  FINISHED: 'te-falta',
};

export function radarTitle(title: RadarTitle | null | undefined): string {
  return title?.english?.trim() || title?.romaji?.trim() || 'Sin título';
}

function isRadarRelation(type: string): type is RadarRelation {
  return type === 'SEQUEL' || type === 'SIDE_STORY' || type === 'SPIN_OFF';
}

// ---------------------------------------------------------------- validación (API y caché)

/** Id de AniList: entero positivo seguro (nada de -1, 1.5 ni 1e+25 en `#/anime/{id}`). */
export function isAnimeId(v: unknown): v is number {
  return typeof v === 'number' && Number.isSafeInteger(v) && v > 0;
}

const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Color de portada: solo hex CSS. */
export function radarColor(v: unknown): string | null {
  return typeof v === 'string' && HEX_COLOR.test(v) ? v : null;
}

const intIn = (v: unknown, min: number, max: number): number | null =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max ? v : null;

/** Fecha parcial limpia: cada parte es un entero en rango o null; sin año no hay fecha. */
export function radarFuzzyDate(v: unknown): FuzzyDate | null {
  if (typeof v !== 'object' || v === null) return null;
  const d = v as Record<string, unknown>;
  const year = intIn(d.year, 1, 9999);
  if (year === null) return null;
  const month = intIn(d.month, 1, 12);
  return { year, month, day: month === null ? null : intIn(d.day, 1, 31) };
}

/** Tope de `airingAt` (1/1/2100, en segundos): más allá Date tira RangeError o no tiene sentido. */
export const RADAR_MAX_AIRING_AT = Date.UTC(2100, 0, 1) / 1000;

/** Próximo episodio limpio: episodio entero positivo y hora (segundos) entera entre 1970 y 2100. */
export function radarNextEpisode(v: unknown): { episode: number; airingAt: number } | null {
  if (typeof v !== 'object' || v === null) return null;
  const n = v as Record<string, unknown>;
  const episode = intIn(n.episode, 1, Number.MAX_SAFE_INTEGER);
  const airingAt = intIn(n.airingAt, 0, RADAR_MAX_AIRING_AT);
  return episode === null || airingAt === null ? null : { episode, airingAt };
}

/** El ítem del radar para una relación, o null si no cuenta. */
export function radarItemFrom(source: RadarSourceMedia, relationType: string, node: RadarNode | null): RadarItem | null {
  if (!node || !isRadarRelation(relationType)) return null;
  if (!isAnimeId(node.id) || !isAnimeId(source.id)) return null;
  if (node.type !== 'ANIME' || node.isAdult) return null;
  if (!node.format || !RADAR_FORMATS[relationType].has(node.format)) return null;
  const status = node.status ? STATUS_BY_MEDIA[node.status] : undefined;
  if (!status) return null;
  return {
    id: node.id,
    title: radarTitle(node.title),
    format: node.format,
    status,
    relation: relationType,
    source: { id: source.id, title: radarTitle(source.title) },
    startDate: radarFuzzyDate(node.startDate),
    nextAiringEpisode: status === 'en-emision' ? radarNextEpisode(node.nextAiringEpisode) : null,
    cover: anilistImage(node.coverImage?.large),
    color: radarColor(node.coverImage?.color),
  };
}

function better(a: RadarItem, b: RadarItem): RadarItem {
  return RELATION_PRIORITY[b.relation] < RELATION_PRIORITY[a.relation] ? b : a;
}

/** Junta dos tandas del radar (por ejemplo, un escaneo repartido en dos aperturas). */
export function mergeRadarItems(a: readonly RadarItem[], b: readonly RadarItem[]): RadarItem[] {
  const byId = new Map<number, RadarItem>();
  for (const item of [...a, ...b]) {
    const prev = byId.get(item.id);
    byId.set(item.id, prev ? better(prev, item) : item);
  }
  return sortRadarItems([...byId.values()]);
}

/**
 * Las secuelas (y paralelas/spin-offs) directas de lo terminado que no están en tu lista en
 * ningún estado. Solo relaciones directas: si terminaste T1 y no viste T2, sale T2, no T3.
 */
export function findSequelAlerts(
  list: Iterable<{ mediaId: number; status?: string }>,
  completed: readonly RadarSourceMedia[],
): RadarItem[] {
  const owned = new Set<number>();
  for (const entry of list) owned.add(entry.mediaId);
  for (const media of completed) owned.add(media.id);
  const found: RadarItem[] = [];
  for (const media of completed) {
    for (const edge of media.relations?.edges ?? []) {
      if (!edge.node || owned.has(edge.node.id)) continue;
      const item = radarItemFrom(media, edge.relationType, edge.node);
      if (item) found.push(item);
    }
  }
  return mergeRadarItems([], found);
}

// ---------------------------------------------------------------- orden

/** Para ordenar fechas parciales: lo que falta va al final de su rango ("2027" después de "abril 2027"). */
export function fuzzyDateKey(date: FuzzyDate | null | undefined): number | null {
  if (!date || !isAnimeId(date.year)) return null;
  return date.year * 10_000 + (date.month ?? 13) * 100 + (date.month ? date.day ?? 32 : 32);
}

function compareNullable(a: number | null, b: number | null, dir: 1 | -1): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return (a - b) * dir;
}

/**
 * Anunciadas y en emisión primero (en emisión → fecha más cercana → sin fecha), después "Te falta"
 * (la más nueva primero).
 */
export function compareRadarItems(a: RadarItem, b: RadarItem): number {
  const group = (i: RadarItem) => (i.status === 'te-falta' ? 1 : 0);
  if (group(a) !== group(b)) return group(a) - group(b);
  if (a.status === 'te-falta') {
    const byDate = compareNullable(fuzzyDateKey(a.startDate), fuzzyDateKey(b.startDate), -1);
    if (byDate) return byDate;
  } else {
    const airing = (i: RadarItem) => (i.status === 'en-emision' ? 0 : 1);
    if (airing(a) !== airing(b)) return airing(a) - airing(b);
    const key = (i: RadarItem) =>
      i.status === 'en-emision' ? i.nextAiringEpisode?.airingAt ?? null : fuzzyDateKey(i.startDate);
    const byDate = compareNullable(key(a), key(b), 1);
    if (byDate) return byDate;
  }
  return a.title.localeCompare(b.title) || a.id - b.id;
}

export function sortRadarItems(items: RadarItem[]): RadarItem[] {
  return items.sort(compareRadarItems);
}

/** Los dos grupos de la fila "Vuelven", sin las ocultas. */
export function radarGroups(
  items: readonly RadarItem[],
  hidden: Iterable<number> = [],
): { active: RadarItem[]; missing: RadarItem[] } {
  const skip = new Set(hidden);
  const visible = sortRadarItems(items.filter((i) => !skip.has(i.id)));
  return {
    active: visible.filter((i) => i.status !== 'te-falta'),
    missing: visible.filter((i) => i.status === 'te-falta'),
  };
}

// ---------------------------------------------------------------- etapas y avisos

const STAGE_RANK: Record<RadarStage, number> = { anunciada: 1, 'con-fecha': 2, 'en-emision': 3 };

/** La etapa que avisa la campanita, o null si no avisa ("Te falta" no es novedad). */
export function radarStage(item: RadarItem): RadarStage | null {
  if (item.status === 'en-emision') return 'en-emision';
  if (item.status !== 'anunciada') return null;
  const d = item.startDate;
  return d?.year && d.month && d.day ? 'con-fecha' : 'anunciada';
}

export interface RadarSeen {
  etapa: RadarStage;
  avisadoEn: number;
}

/** Un escaneo que no entró en el tope de pedidos: sigue en la próxima apertura. */
export interface RadarPartial {
  /** Cuántas entradas terminadas ya se recorrieron. */
  offset: number;
  perChunk: number;
  items: RadarItem[];
  startedAt: number;
}

/** Lo que se guarda en localStorage (`radarCacheKey(userId)`). */
export interface RadarCache {
  /** null hasta que termina el primer escaneo completo. */
  escaneadoEn: number | null;
  items: RadarItem[];
  vistos: Record<number, RadarSeen>;
  ocultos: number[];
  pendiente?: RadarPartial | null;
}

export interface RadarNotice {
  item: RadarItem;
  etapa: RadarStage;
  at: number;
}

export const RADAR_SCAN_INTERVAL_MS = 24 * 60 * 60 * 1000;
/** Un escaneo a medias más viejo que esto se descarta y se empieza de nuevo. */
export const RADAR_PARTIAL_MAX_AGE_MS = 2 * RADAR_SCAN_INTERVAL_MS;
/** Lo visto de una obra que ya no está en el radar se recuerda este tiempo (por si vuelve). */
export const RADAR_SEEN_KEEP_MS = 180 * RADAR_SCAN_INTERVAL_MS;

export function radarCacheKey(userId: number): string {
  return `anime-tracker.radar.v1.${userId}`;
}

export function emptyRadarCache(): RadarCache {
  return { escaneadoEn: null, items: [], vistos: {}, ocultos: [], pendiente: null };
}

/** Toca escanear: nunca se hizo, pasaron 24 h o quedó uno a medias. */
export function isRadarScanDue(cache: RadarCache | null, now: number): boolean {
  if (!cache || cache.escaneadoEn === null) return true;
  if (cache.pendiente) return true;
  return now - cache.escaneadoEn >= RADAR_SCAN_INTERVAL_MS;
}

/**
 * Aplica un escaneo completo: reemplaza los ítems y devuelve los avisos nuevos (una vez por
 * etapa). El primer escaneo marca todo como visto sin avisar. Las ocultas se registran en
 * silencio, así al mostrarlas de nuevo no avisan cosas viejas.
 */
export function applyRadarScan(
  cache: RadarCache | null,
  items: readonly RadarItem[],
  now: number,
): { cache: RadarCache; notices: RadarNotice[] } {
  const first = !cache || cache.escaneadoEn === null;
  const hidden = new Set(cache?.ocultos ?? []);
  const vistos: Record<number, RadarSeen> = {};
  const present = new Set(items.map((i) => i.id));
  for (const [id, seen] of Object.entries(cache?.vistos ?? {})) {
    const key = Number(id);
    if (present.has(key) || hidden.has(key) || now - seen.avisadoEn < RADAR_SEEN_KEEP_MS) vistos[key] = seen;
  }

  const sorted = sortRadarItems([...items]);
  const notices: RadarNotice[] = [];
  for (const item of sorted) {
    const etapa = radarStage(item);
    if (!etapa) continue;
    const seen = vistos[item.id];
    if (seen && STAGE_RANK[seen.etapa] >= STAGE_RANK[etapa]) continue;
    vistos[item.id] = { etapa, avisadoEn: now };
    if (!first && !hidden.has(item.id)) notices.push({ item, etapa, at: now });
  }

  return {
    cache: { escaneadoEn: now, items: sorted, vistos, ocultos: [...hidden], pendiente: null },
    notices,
  };
}

/** Guarda un escaneo a medias sin tocar lo que ya se mostraba. */
export function saveRadarPartial(cache: RadarCache | null, partial: RadarPartial): RadarCache {
  return { ...(cache ?? emptyRadarCache()), pendiente: partial };
}

/** "No me interesa": no vuelve a aparecer ni a avisar. */
export function hideRadarItem(cache: RadarCache, id: number): RadarCache {
  if (!isAnimeId(id)) return cache;
  return cache.ocultos.includes(id) ? cache : { ...cache, ocultos: [...cache.ocultos, id] };
}

/** Deshacer desde "Ocultas (N)". */
export function unhideRadarItem(cache: RadarCache, id: number): RadarCache {
  return { ...cache, ocultos: cache.ocultos.filter((x) => x !== id) };
}

/** "Agregar a Pendientes": sale del radar en el momento (lo visto se conserva). */
export function removeRadarItem(cache: RadarCache, id: number): RadarCache {
  return {
    ...cache,
    items: cache.items.filter((i) => i.id !== id),
    pendiente: cache.pendiente
      ? { ...cache.pendiente, items: cache.pendiente.items.filter((i) => i.id !== id) }
      : cache.pendiente,
  };
}

export function hiddenRadarItems(cache: RadarCache): RadarItem[] {
  const hidden = new Set(cache.ocultos);
  return cache.items.filter((i) => hidden.has(i.id));
}

// ---------------------------------------------------------------- lectura de la caché

const STAGES = new Set<string>(['anunciada', 'con-fecha', 'en-emision']);
const STATUSES = new Set<string>(['anunciada', 'en-emision', 'te-falta']);

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/** Claves de `vistos`: un id escrito tal cual ("12"), sin "", "-1", "1.5" ni "012". */
const ID_KEY = /^[1-9]\d*$/;

/** Reconstruye un ítem campo por campo; si algo esencial no cierra, null (se descarta). */
function parseRadarItem(v: unknown): RadarItem | null {
  if (!isObject(v) || !isObject(v.source)) return null;
  const { id, title, format, status, relation, source } = v;
  if (!isAnimeId(id) || !isAnimeId(source.id)) return null;
  if (typeof title !== 'string' || typeof source.title !== 'string') return null;
  if (typeof relation !== 'string' || !isRadarRelation(relation)) return null;
  if (typeof format !== 'string' || !RADAR_FORMATS[relation].has(format)) return null;
  if (typeof status !== 'string' || !STATUSES.has(status)) return null;
  return {
    id,
    title,
    format,
    status: status as RadarStatus,
    relation,
    source: { id: source.id, title: source.title },
    startDate: radarFuzzyDate(v.startDate),
    nextAiringEpisode: status === 'en-emision' ? radarNextEpisode(v.nextAiringEpisode) : null,
    cover: anilistImage(v.cover),
    color: radarColor(v.color),
  };
}

function parseItems(v: unknown): RadarItem[] {
  if (!Array.isArray(v)) return [];
  return v.map(parseRadarItem).filter((i): i is RadarItem => i !== null);
}

/** Lee la caché guardada; si está rota o es de otra versión, null (se escanea de cero). */
export function parseRadarCache(raw: unknown): RadarCache | null {
  if (!isObject(raw)) return null;
  const escaneadoEn = isNum(raw.escaneadoEn) ? raw.escaneadoEn : null;
  const vistos: Record<number, RadarSeen> = {};
  if (isObject(raw.vistos)) {
    for (const [key, seen] of Object.entries(raw.vistos)) {
      const id = Number(key);
      if (!ID_KEY.test(key) || !isAnimeId(id)) continue;
      if (isObject(seen) && STAGES.has(seen.etapa as string) && isNum(seen.avisadoEn)) {
        vistos[id] = { etapa: seen.etapa as RadarStage, avisadoEn: seen.avisadoEn };
      }
    }
  }
  const ocultos = Array.isArray(raw.ocultos) ? [...new Set(raw.ocultos.filter(isAnimeId))] : [];
  const p = raw.pendiente;
  const pendiente: RadarPartial | null =
    isObject(p) && intIn(p.offset, 0, Number.MAX_SAFE_INTEGER) !== null && intIn(p.perChunk, 1, 500) !== null && isNum(p.startedAt)
      ? { offset: p.offset as number, perChunk: p.perChunk as number, startedAt: p.startedAt, items: parseItems(p.items) }
      : null;
  return { escaneadoEn, items: parseItems(raw.items), vistos, ocultos, pendiente };
}
