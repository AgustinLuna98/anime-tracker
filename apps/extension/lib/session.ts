import { abortAniListRequests, AniListError } from '@anime-tracker/core';
import { clearCrunchyrollAuth } from './crunchyroll-api.ts';
import { getAuth, setAuth, setBlockedSession, type StoredAuth } from './storage.ts';

/*
 * Revisión A3: un solo lugar para terminar la sesión de AniList en la extensión
 * (cerraste sesión en la app, "Desconectar" en el popup, o AniList rechazó el
 * token). Siempre: borrar la credencial y cancelar lo pendiente con ese token,
 * para que ninguna mutación salga con la credencial anterior.
 */

export type EndReason = 'app-logout' | 'disconnect' | 'expired';

/**
 * Termina la sesión si sigue siendo la indicada (por token o por id de sesión de la app).
 * Con `disconnect` además bloquea ese id de sesión hasta un login nuevo.
 */
export async function endSession(reason: EndReason, match: { token?: string; sessionId?: string | null } = {}): Promise<boolean> {
  const current = await getAuth();
  if (!current) {
    if (reason === 'disconnect') await clearCrunchyrollAuth();
    return false;
  }
  if (match.token !== undefined && current.token !== match.token) return false;
  if (match.sessionId && current.sessionId && current.sessionId !== match.sessionId) return false;
  await setAuth(undefined);
  abortAniListRequests(current.token);
  if (reason === 'disconnect') {
    await setBlockedSession(current.sessionId);
    await clearCrunchyrollAuth();
  }
  return true;
}

/** La sesión con la que se empezó un trabajo sigue siendo la vigente. */
export async function stillActive(auth: StoredAuth): Promise<boolean> {
  const current = await getAuth();
  return current !== null && current.token === auth.token && current.viewer.id === auth.viewer.id;
}

/** Si AniList dice que el token ya no sirve, se termina la sesión (y no se reintenta con él). */
export async function onAniListError(err: unknown, auth: StoredAuth): Promise<void> {
  if (err instanceof AniListError && err.code === 'auth') await endSession('expired', { token: auth.token });
}
