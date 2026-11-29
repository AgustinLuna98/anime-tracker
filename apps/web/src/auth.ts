const TOKEN_KEY = 'anime-tracker.token';
const CLIENT_ID_KEY = 'anime-tracker.client-id';

interface StoredToken {
  token: string;
  expiresAt: number;
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Sin almacenamiento (modo privado): la sesión dura lo que dure la pestaña.
  }
}

let memoryToken: StoredToken | null = null;

/** AniList vuelve a la app con #access_token=...&expires_in=... (OAuth implícito). */
export function consumeTokenFromHash(): void {
  const params = new URLSearchParams(window.location.hash.slice(1));
  const token = params.get('access_token');
  if (!token) return;
  const expiresIn = Number(params.get('expires_in')) || 365 * 24 * 3600;
  memoryToken = { token, expiresAt: Date.now() + expiresIn * 1000 };
  write(TOKEN_KEY, JSON.stringify(memoryToken));
  history.replaceState(null, '', window.location.pathname + window.location.search);
}

export function getToken(): string | null {
  let stored = memoryToken;
  if (!stored) {
    try {
      stored = JSON.parse(read(TOKEN_KEY) ?? 'null') as StoredToken | null;
    } catch {
      stored = null;
    }
  }
  if (!stored || stored.expiresAt <= Date.now()) return null;
  return stored.token;
}

export function logout(): void {
  memoryToken = null;
  write(TOKEN_KEY, null);
}

export function getClientId(): string | null {
  return (import.meta.env.VITE_ANILIST_CLIENT_ID as string | undefined) || read(CLIENT_ID_KEY);
}

export function setClientId(id: string | null): void {
  write(CLIENT_ID_KEY, id);
}

export function redirectUrl(): string {
  return window.location.origin + import.meta.env.BASE_URL;
}

export function loginUrl(clientId: string): string {
  return `https://anilist.co/api/v2/oauth/authorize?client_id=${encodeURIComponent(clientId)}&response_type=token`;
}
