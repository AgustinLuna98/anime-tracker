/**
 * Dónde vive tu app. La extensión lee de ahí tu sesión de AniList, así no
 * tenés que iniciar sesión dos veces.
 *
 * Revisión A2: las direcciones de localhost existen SOLO en el build de
 * desarrollo (`wxt` / `pnpm dev`). El ZIP de producción admite únicamente la
 * app publicada (lo verifica `scripts/check-manifest.mjs` después de cada zip).
 */
export const APP_URL = 'https://agustinluna98.github.io/anime-tracker/';

/** Es el build de desarrollo. En `wxt build`/`wxt zip` y en los tests es false. */
export const IS_DEV_BUILD: boolean = import.meta.env.MODE === 'development';

/**
 * La app local de `pnpm dev`/`vite preview`. Vite reemplaza MODE al compilar, así que en
 * producción esta lista queda vacía y las direcciones ni siquiera llegan al ZIP.
 */
export const DEV_APP_URLS: string[] =
  import.meta.env.MODE === 'development' ? ['http://localhost:5173/', 'http://localhost:4173/'] : [];

/** Direcciones (con barra final) donde se acepta la app. */
export function appUrls(dev: boolean = IS_DEV_BUILD): string[] {
  return dev ? [APP_URL, ...DEV_APP_URLS] : [APP_URL];
}

/** Patrones para `matches` del content script del puente. */
export function appMatches(dev: boolean = IS_DEV_BUILD): string[] {
  return appUrls(dev).map((u) => `${u}*`);
}

export const APP_MATCHES = appMatches();

/** La URL es la app (mismo origen y dentro de su ruta), no otro proyecto del mismo dominio. */
export function isAppUrl(url: string | undefined | null, dev: boolean = IS_DEV_BUILD): boolean {
  if (!url) return false;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  return appUrls(dev).some((base) => {
    const b = new URL(base);
    return parsed.origin === b.origin && parsed.pathname.startsWith(b.pathname);
  });
}

/** Porcentaje del video a partir del cual damos el episodio por visto. */
export const WATCHED_THRESHOLD = 0.85;
