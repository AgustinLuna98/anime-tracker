import type { ExternalLink } from '../discover/types.ts';
import { normalizeTitle } from '../matching.ts';
import type { TmdbMediaType, TmdbProvider, TmdbRegionProviders } from './api.ts';

/*
 * "Dónde verlo" (§4, §4.3, §4.5): junta TMDB (región AR, datos de JustWatch), la
 * confirmación de Crunchyroll de la extensión y, de respaldo, los links STREAMING de
 * AniList filtrados con las plataformas que existen en Argentina.
 */

export interface ArPlatform {
  key: string;
  name: string;
  /** Nombres con los que aparece en AniList o TMDB, normalizados. */
  aliases: string[];
}

/**
 * Plataformas con anime que funcionan en Argentina. Propuesta de Backend: falta
 * validarla con lo que devuelva TMDB para AR con un token real (§10, pendiente menor).
 * Afuera a propósito: Hulu, HIDIVE, Bilibili, Muse Asia, Ani-One, iQIYI, Tubi.
 */
export const PLATAFORMAS_AR: readonly ArPlatform[] = [
  { key: 'crunchyroll', name: 'Crunchyroll', aliases: ['crunchyroll'] },
  { key: 'netflix', name: 'Netflix', aliases: ['netflix', 'netflix basic with ads'] },
  { key: 'prime-video', name: 'Prime Video', aliases: ['amazon prime video', 'prime video', 'amazon video', 'amazon'] },
  { key: 'disney-plus', name: 'Disney+', aliases: ['disney plus', 'disney', 'star plus', 'star'] },
  { key: 'max', name: 'Max', aliases: ['max', 'hbo max', 'hbo'] },
  { key: 'apple-tv', name: 'Apple TV+', aliases: ['apple tv plus', 'apple tv', 'apple tv store'] },
  { key: 'paramount-plus', name: 'Paramount+', aliases: ['paramount plus', 'paramount'] },
  { key: 'pluto-tv', name: 'Pluto TV', aliases: ['pluto tv'] },
  { key: 'youtube', name: 'YouTube', aliases: ['youtube', 'youtube premium'] },
  { key: 'anime-onegai', name: 'Anime Onegai', aliases: ['anime onegai'] },
  { key: 'claro-video', name: 'Claro video', aliases: ['claro video'] },
  { key: 'google-play', name: 'Google Play Películas', aliases: ['google play movies', 'google play peliculas', 'google play'] },
];

const ALIASES: ReadonlyMap<string, ArPlatform> = /* @__PURE__ */ new Map(PLATAFORMAS_AR.flatMap((p) => p.aliases.map((a) => [a, p] as const)));

/** La plataforma de Argentina para un nombre de AniList o TMDB, o null si no es una de ellas. */
export function arPlatform(name: string): ArPlatform | null {
  return ALIASES.get(normalizeTitle(name)) ?? null;
}

const platformKey = (name: string) => arPlatform(name)?.key ?? `x:${normalizeTitle(name)}`;

export interface WatchChip {
  key: string;
  name: string;
  logoUrl: string | null;
  /** Link a la serie en la plataforma (de AniList) o, si no hay, a la página de TMDB. */
  url: string | null;
  /** La extensión lo confirmó con tu sesión de Crunchyroll. */
  confirmedInAccount: boolean;
}

/** Lo que se sabe de TMDB para este anime. */
export type TmdbWatchState =
  /** Emparejado: `providers` null = TMDB no tiene datos para Argentina. */
  | { status: 'matched'; mediaType: TmdbMediaType; providers: TmdbRegionProviders | null; seasons?: number | null }
  /** Sin token, sin emparejamiento seguro o TMDB falló: se usa AniList. */
  | { status: 'unavailable' };

export interface WatchSources {
  source: 'tmdb' | 'anilist';
  /** "Incluido en". */
  included: WatchChip[];
  /** "Gratis" (gratis o con anuncios). */
  free: WatchChip[];
  /** "Alquiler o compra" (colapsado). */
  rentOrBuy: WatchChip[];
  /** Links de AniList que no son de Argentina, o todos si TMDB no tiene datos de AR ("Otras regiones", colapsado). */
  otherRegions: WatchChip[];
  /** Aclaración debajo de los chips, si hace falta. */
  notice: string | null;
  /** Leyenda de la fuente (obligatoria con TMDB: JustWatch). */
  attribution: { text: string; url: string | null };
  /** Serie con varias temporadas en TMDB: "Disponible en (la serie)". */
  wholeSeries: boolean;
}

export const JUSTWATCH_ATTRIBUTION = { text: 'Datos de disponibilidad: JustWatch', url: 'https://www.justwatch.com/' } as const;
export const ANILIST_ATTRIBUTION = { text: 'Según AniList', url: null } as const;
/** Texto obligatorio de los términos de TMDB (Ajustes → Acerca de). */
export const TMDB_NOTICE = 'This product uses the TMDB API but is not endorsed or certified by TMDB.';
export const NOT_IN_AR_NOTICE = 'No figura en plataformas de Argentina según JustWatch';
export const ANILIST_NOTICE = 'Según AniList; puede no estar disponible en Argentina';

function httpsUrl(raw: string | null | undefined): string | null {
  if (!raw || raw.length > 2000 || /[\s\\]/.test(raw)) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.port || url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

/** Links STREAMING de AniList, https y habilitados, uno por plataforma (sin íconos externos). */
function anilistStreaming(links: ExternalLink[]): WatchChip[] {
  const out = new Map<string, WatchChip>();
  for (const l of links) {
    if (l.type !== 'STREAMING' || l.isDisabled) continue;
    const url = httpsUrl(l.url);
    if (!url) continue;
    const key = platformKey(l.site);
    if (!out.has(key)) {
      out.set(key, { key, name: arPlatform(l.site)?.name ?? l.site, logoUrl: null, url, confirmedInAccount: false });
    }
  }
  return [...out.values()];
}

function chipsFrom(providers: TmdbProvider[], taken: Set<string>, anilistUrl: Map<string, string>, tmdbLink: string | null): WatchChip[] {
  const out: WatchChip[] = [];
  for (const p of providers) {
    const key = platformKey(p.name);
    if (taken.has(key)) continue;
    taken.add(key);
    out.push({ key, name: arPlatform(p.name)?.name ?? p.name, logoUrl: p.logoUrl, url: anilistUrl.get(key) ?? tmdbLink, confirmedInAccount: false });
  }
  return out;
}

/** Marca Crunchyroll como confirmado, o lo agrega a "Incluido en" si la extensión lo vio y nadie más lo lista. */
function withCrunchyroll(result: WatchSources, confirmed: boolean, anilistUrl: Map<string, string>): WatchSources {
  if (!confirmed) return result;
  for (const list of [result.included, result.free, result.rentOrBuy]) {
    const chip = list.find((c) => c.key === 'crunchyroll');
    if (chip) {
      chip.confirmedInAccount = true;
      return result;
    }
  }
  result.included.unshift({
    key: 'crunchyroll',
    name: 'Crunchyroll',
    logoUrl: null,
    url: anilistUrl.get('crunchyroll') ?? null,
    confirmedInAccount: true,
  });
  result.otherRegions = result.otherRegions.filter((c) => c.key !== 'crunchyroll');
  return result;
}

/**
 * Las fuentes de "Dónde verlo", en el orden del spec: TMDB (AR) si está emparejado;
 * la confirmación de Crunchyroll de la extensión se suma y nunca se contradice; AniList
 * filtrado como respaldo, con su aclaración.
 */
export function mergeWatchSources(
  tmdb: TmdbWatchState | null | undefined,
  anilistLinks: ExternalLink[] | null | undefined,
  crunchyrollConfirmed: boolean,
): WatchSources {
  const streaming = anilistStreaming(anilistLinks ?? []);
  const anilistUrl = new Map(streaming.filter((c) => c.url).map((c) => [c.key, c.url!] as const));

  if (tmdb?.status === 'matched') {
    const wholeSeries = tmdb.mediaType === 'tv' && (tmdb.seasons ?? 1) > 1;
    const p = tmdb.providers;
    if (!p) {
      return withCrunchyroll(
        {
          source: 'tmdb',
          included: [],
          free: [],
          rentOrBuy: [],
          otherRegions: streaming,
          notice: NOT_IN_AR_NOTICE,
          attribution: { ...JUSTWATCH_ATTRIBUTION },
          wholeSeries,
        },
        crunchyrollConfirmed,
        anilistUrl,
      );
    }
    const taken = new Set<string>();
    const included = chipsFrom(p.flatrate, taken, anilistUrl, p.link);
    const free = chipsFrom([...p.free, ...p.ads], taken, anilistUrl, p.link);
    const rentOrBuy = chipsFrom([...p.rent, ...p.buy], taken, anilistUrl, p.link);
    return withCrunchyroll(
      { source: 'tmdb', included, free, rentOrBuy, otherRegions: [], notice: null, attribution: { ...JUSTWATCH_ATTRIBUTION }, wholeSeries },
      crunchyrollConfirmed,
      anilistUrl,
    );
  }

  const inAr = streaming.filter((c) => arPlatform(c.name) !== null);
  const elsewhere = streaming.filter((c) => arPlatform(c.name) === null);
  const result = withCrunchyroll(
    {
      source: 'anilist',
      included: inAr,
      free: [],
      rentOrBuy: [],
      otherRegions: elsewhere,
      notice: null,
      attribution: { ...ANILIST_ATTRIBUTION },
      wholeSeries: false,
    },
    crunchyrollConfirmed,
    anilistUrl,
  );
  // La aclaración va solo si hay algo que no confirmó nadie.
  result.notice = result.included.some((c) => !c.confirmedInAccount) ? ANILIST_NOTICE : null;
  return result;
}
