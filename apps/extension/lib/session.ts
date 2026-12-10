import { abortAniListRequests, AniListError } from '@anime-tracker/core';
import { clearCrunchyrollAuth } from './crunchyroll-api.ts';
import {
  blockSessions,
  clearAiringLinks,
  clearTransition,
  getAuth,
  getTransition,
  removeFromTransition,
  setAuth,
  withLock,
  type StoredAuth,
} from './storage.ts';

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

export interface LinkIntent {
  sessionId: string;
  token: string;
  /** Un cierre o "Desconectar" la alcanzó: no puede guardar nada. */
  cancelled: boolean;
  /** Época tomada al empezar a verificar la identidad (-1: todavía no empezó). */
  epoch: number;
  /** Sesión que se suspendió para verificar esta (cambio A→B): "Desconectar" bloquea las dos. */
  replaces: string | null;
}

/** Vinculaciones registradas y todavía no terminadas. */
const linking = new Set<LinkIntent>();

/**
 * Tercera revisión A3: registra la intención de vincular. Es SINCRÓNICA y se llama
 * apenas llega el mensaje, antes de cualquier lectura del almacenamiento: así un
 * cierre la ve siempre, aunque llegue antes de que empiece la verificación.
 */
export function registerLink(sessionId: string, token: string): LinkIntent {
  const link: LinkIntent = { sessionId, token, cancelled: false, epoch: -1, replaces: null };
  linking.add(link);
  return link;
}

/** Empieza a verificar la identidad: invalida las verificaciones anteriores (gana la última). */
export function startVerify(link: LinkIntent): void {
  link.epoch = ++epoch;
}

/** Puede guardar: nadie la canceló ni empezó otra verificación después. Llamar bajo SESSION_LOCK. */
export const isCurrentLink = (link: LinkIntent) => !link.cancelled && link.epoch === epoch;

export function finishLink(link: LinkIntent): void {
  linking.delete(link);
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
  // Foto SINCRÓNICA de las vinculaciones registradas hasta este momento: el cierre afecta a
  // las que llegaron antes que él, no a un ingreso posterior (p. ej. otra pestaña que inicia
  // sesión justo después de que una pestaña sin sesión avisó el cierre al cargar).
  const before = [...linking];
  return withLock(SESSION_LOCK, async () => {
    const current = await getAuth();
    const matches = (s: { token: string; sessionId: string | null }) =>
      (match.token === undefined || s.token === match.token) &&
      (!match.sessionId || !s.sessionId || s.sessionId === match.sessionId);
    const currentMatches = current !== null && matches(current);
    const pending = before.filter(matches);
    // Quinta ronda: una vinculación en espera o fallida (A→B) también se puede desconectar.
    const transition = await getTransition();

    if (!currentMatches && pending.length === 0) {
      if (reason === 'disconnect') {
        if (transition.length) {
          await blockSessions(transition);
          await clearTransition();
        }
        await clearCrunchyrollAuth();
        await clearAiringLinks();
        return transition.length > 0;
      }
      if (reason === 'app-logout') await removeFromTransition(match.sessionId ?? null);
      return false;
    }
    for (const link of pending) {
      link.cancelled = true; // ni siquiera las que todavía no empezaron a verificar
      abortAniListRequests(link.token);
    }
    if (currentMatches) {
      await setAuth(undefined);
      await clearAiringLinks(); // los "Ver en Crunchyroll" de los avisos de esa cuenta
      abortAniListRequests(current.token);
    }
    if (reason === 'disconnect') {
      // La sesión guardada y todas las que se estaban vinculando (p. ej. un cambio de cuenta A→B).
      await blockSessions([
        currentMatches ? current.sessionId : null,
        ...pending.flatMap((l) => [l.sessionId, l.replaces]),
        ...transition,
      ]);
      await clearTransition();
      await clearCrunchyrollAuth();
    } else if (reason === 'app-logout') {
      await removeFromTransition(match.sessionId ?? null);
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
