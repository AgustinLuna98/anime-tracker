/** Para enlaces de catálogo, el nombre del servicio es solo una etiqueta. */
export function providerLink(raw: string | null | undefined, provider?: string | null): URL | null {
  if (!raw || /[\s\\]/.test(raw)) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.port || url.username || url.password) return null;
    const domains: Record<string, string> = { crunchyroll: 'crunchyroll.com', anilist: 'anilist.co', netflix: 'netflix.com' };
    const domain = domains[provider?.trim().toLowerCase() ?? ''];
    if (domain && url.hostname !== domain && url.hostname !== 'www.' + domain) return null;
    return url;
  } catch { return null; }
}
