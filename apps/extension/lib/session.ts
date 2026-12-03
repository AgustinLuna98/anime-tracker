import { abortAniListRequests, AniListError } from '@anime-tracker/core';
import { clearCrunchyrollAuth } from './crunchyroll-api.ts';
import { getAuth, setAuth, setBlockedSession, withLock, type StoredAuth } from './storage.ts';

/*
 * Revisión A3: un solo lugar para terminar la sesión de AniList en la extensión
 * (cerraste sesión en la app, "Desconectar" en el popup, o AniList rechazó el
 * token). Siempre: borrar la credencial y cancelar lo pendiente con ese token,
 * para que ninguna mutación salga con la credencial anterior.
 *
 * Segunda revisión (A3): una vinculación tarda (consulta la identidad en AniList).
 * Cada cierre y cada vinculación nueva incrementan la "época" de sesión; una
 * vinculación solo guarda la credencial si su época sigue siendo la vigente. Así un
 * cierre que llega en el medio, o la respuesta tardía de una cuenta anterior, no
 * reactivan nada. El guardado final y el cierre corren bajo el mismo candado.
 */

export type EndReason = 'app-logout' | 'disconnect' | 'expired';

export const SESSION_LOCK = 'session';

let epoch = 0;
/** Vinculaciones en curso, por época. */
const linking = new Map<number, { sessionId: string; token: string }>();

/** Empieza una vinculación: invalida las anteriores que sigan en curso. */
export function beginLink(sessionId: string, token: string): number {
  const mine = ++epoch;
  linking.set(mine, { sessionId, token });
  return mine;
}

/** La vinculación sigue vigente (nadie cerró ni empezó otra). Llamar bajo SESSION_LOCK. */
export const isCurrentLink = (mine: number) => mine === epoch;

export function finishLink(mine: number): void {
  linking.delete(mine);
}

/** Solo para tests. */
export function resetSessionForTests(): void {
  epoch = 0;
  linking.clear();
}

/**
 * Termina la sesión si sigue siendo la indicada (por token o por id de sesión de la app),
 * y también cualquier vinculación en curso que coincida. Con `disconnect` además bloquea
 * ese id de sesión hasta un login nuevo.
 */
export function endSession(reason: EndReason, match: { token?: string; sessionId?: string | null } = {}): Promise<boolean> {
  return withLock(SESSION_LOCK, async () => {
    const current = await getAuth();
    const matches = (s: { token: string; sessionId: string | null }) =>
      (match.token === undefined || s.token === match.token) &&
      (!match.sessionId || !s.sessionId || s.sessionId === match.sessionId);
    const currentMatches = current !== null && matches(current);
    const pending = [...linking.values()].filter(matches);

    if (!currentMatches && pending.length === 0) {
      if (reason === 'disconnect') await clearCrunchyrollAuth();
      return false;
    }
    epoch++; // las vinculaciones en curso ya no pueden guardar nada
    for (const link of pending) abortAniListRequests(link.token);
    if (currentMatches) {
      await setAuth(undefined);
      abortAniListRequests(current.token);
    }
    if (reason === 'disconnect') {
      await setBlockedSession(currentMatches ? current.sessionId : (pending.at(-1)?.sessionId ?? null));
      await clearCrunchyrollAuth();
    }
    return true;
  });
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
