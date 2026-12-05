export interface ArPlatformMeta {
  id: string;
  label: string;
  rank: number;
}

const PROVIDER_DOMAINS = new Map<string, readonly string[]>([
  ['anilist', ['anilist.co']],
  ['tmdb', ['themoviedb.org']],
  ['justwatch', ['justwatch.com']],
  ['crunchyroll', ['crunchyroll.com']],
  ['netflix', ['netflix.com']],
  ['netflix basic with ads', ['netflix.com']],
  ['amazon prime video', ['primevideo.com', 'amazon.com', 'amazon.com.ar']],
  ['prime video', ['primevideo.com', 'amazon.com', 'amazon.com.ar']],
  ['amazon video', ['primevideo.com', 'amazon.com', 'amazon.com.ar']],
  ['amazon', ['primevideo.com', 'amazon.com', 'amazon.com.ar']],
  ['disney plus', ['disneyplus.com']],
  ['disney+', ['disneyplus.com']],
  ['disney', ['disneyplus.com']],
  ['star plus', ['starplus.com', 'disneyplus.com']],
  ['star', ['starplus.com', 'disneyplus.com']],
  ['max', ['max.com', 'hbomax.com']],
  ['hbo max', ['hbomax.com', 'max.com']],
  ['hbo', ['hbomax.com', 'max.com']],
  ['apple tv+', ['tv.apple.com', 'apple.com']],
  ['apple tv plus', ['tv.apple.com', 'apple.com']],
  ['apple tv', ['tv.apple.com', 'apple.com']],
  ['apple tv store', ['tv.apple.com', 'apple.com']],
  ['paramount+', ['paramountplus.com']],
  ['paramount plus', ['paramountplus.com']],
  ['paramount', ['paramountplus.com']],
  ['anime onegai', ['animeonegai.com']],
  ['pluto tv', ['pluto.tv']],
  ['claro video', ['clarovideo.com']],
  ['google play', ['play.google.com']],
  ['google play movies', ['play.google.com']],
  ['google play peliculas', ['play.google.com']],
  ['google play películas', ['play.google.com']],
  ['youtube', ['youtube.com', 'youtu.be']],
  ['youtube premium', ['youtube.com', 'youtu.be']],
]);

/** Plataformas disponibles en Argentina, en orden de prioridad, para filtrar links de AniList. */
const AR_PLATFORMS = new Map<string, ArPlatformMeta>([
  ['crunchyroll', { id: 'crunchyroll', label: 'Crunchyroll', rank: 0 }],
  ['netflix', { id: 'netflix', label: 'Netflix', rank: 1 }],
  ['amazon prime video', { id: 'prime-video', label: 'Prime Video', rank: 2 }],
  ['prime video', { id: 'prime-video', label: 'Prime Video', rank: 2 }],
  ['disney plus', { id: 'disney-plus', label: 'Disney+', rank: 3 }],
  ['disney+', { id: 'disney-plus', label: 'Disney+', rank: 3 }],
  ['max', { id: 'max', label: 'Max', rank: 4 }],
  ['hbo max', { id: 'max', label: 'Max', rank: 4 }],
  ['anime onegai', { id: 'anime-onegai', label: 'Anime Onegai', rank: 5 }],
  ['pluto tv', { id: 'pluto-tv', label: 'Pluto TV', rank: 6 }],
  ['youtube', { id: 'youtube', label: 'YouTube', rank: 7 }],
]);

export const ASIA_ONLY_STREAM_NOTE = /\b(asia|muse asia|ani-one|bilibili|southeast asia|south asia)\b/i;

function matchesDomain(hostname: string, domains: readonly string[]): boolean {
  const host = hostname.toLowerCase();
  return domains.some((domain) => host === domain || host.endsWith(`.${domain}`));
}

export function hasKnownProviderDomains(provider: string | null | undefined): boolean {
  const key = provider?.trim().toLowerCase() ?? '';
  return PROVIDER_DOMAINS.has(key);
}

export function arPlatformMeta(provider: string | null | undefined): ArPlatformMeta | null {
  const key = provider?.trim().toLowerCase() ?? '';
  return AR_PLATFORMS.get(key) ?? null;
}

/** Para enlaces de catálogo, el nombre del servicio es solo una etiqueta. */
export function providerLink(raw: string | null | undefined, provider?: string | null): URL | null {
  if (!raw || /[\s\\]/.test(raw)) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.port || url.username || url.password) return null;
    const domains = PROVIDER_DOMAINS.get(provider?.trim().toLowerCase() ?? '');
    if (domains && !matchesDomain(url.hostname, domains)) return null;
    return url;
  } catch { return null; }
}