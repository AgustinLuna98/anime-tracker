const PROVIDER_DOMAINS = new Map<string, readonly string[]>([
  ['anilist', ['anilist.co']],
  ['crunchyroll', ['crunchyroll.com']],
  ['netflix', ['netflix.com']],
  ['amazon prime video', ['primevideo.com', 'amazon.com', 'amazon.com.ar']],
  ['prime video', ['primevideo.com', 'amazon.com', 'amazon.com.ar']],
  ['disney plus', ['disneyplus.com']],
  ['disney+', ['disneyplus.com']],
  ['max', ['max.com', 'hbomax.com']],
  ['hbo max', ['hbomax.com', 'max.com']],
  ['anime onegai', ['animeonegai.com']],
  ['pluto tv', ['pluto.tv']],
  ['youtube', ['youtube.com', 'youtu.be']],
]);

function matchesDomain(hostname: string, domains: readonly string[]): boolean {
  const host = hostname.toLowerCase();
  return domains.some((domain) => host === domain || host.endsWith(`.${domain}`));
}

export function hasKnownProviderDomains(provider: string | null | undefined): boolean {
  const key = provider?.trim().toLowerCase() ?? '';
  return PROVIDER_DOMAINS.has(key);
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