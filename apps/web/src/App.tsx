import { abortAniListRequests, AniListError, fetchViewer, onAniListUnauthorized } from '@anime-tracker/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { getSession, logout, REMEMBERED_KEY, SESSION_ID_KEY } from './auth.ts';
import Completed from './components/Completed.tsx';
import ExtensionUpdateNotice from './components/ExtensionUpdateNotice.tsx';
import Header, { type Tab } from './components/Header.tsx';
import Import from './components/Import.tsx';
import Login from './components/Login.tsx';
import Recommendations from './components/Recommendations.tsx';
import Watching from './components/Watching.tsx';
import { SessionContext } from './session.tsx';
import { useExtension } from './extension.ts';
import { useRateLimitPause } from './useRateLimitPause.ts';

const TAB_KEY = 'anime-tracker.tab';

function readTab(): Tab {
  try {
    const t = localStorage.getItem(TAB_KEY);
    if (t === 'watching' || t === 'recs' || t === 'completed' || t === 'import') return t;
  } catch {
    /* sin almacenamiento */
  }
  return 'watching';
}

export default function App({ loginError }: { loginError?: string | null }) {
  const extension = useExtension();
  const [session, setSession] = useState(getSession);
  const queryClient = useQueryClient();

  const syncSession = useCallback(() => {
    const current = getSession();
    const changed = current?.sessionId !== session?.sessionId || current?.token !== session?.token;
    if (changed) {
      if (session) abortAniListRequests(session.token);
      queryClient.clear();
    }
    if (changed || current?.expiresAt !== session?.expiresAt) setSession(current);
    return current;
  }, [queryClient, session]);

  const handleLogout = useCallback(() => {
    if (session) logout(session.sessionId);
    syncSession();
  }, [session, syncSession]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const check = () => {
      clearTimeout(timer);
      const current = syncSession();
      if (current) timer = setTimeout(check, Math.min(current.expiresAt - Date.now(), 2_147_483_647));
    };
    const storage = (event: StorageEvent) => {
      if (event.key === SESSION_ID_KEY || event.key === REMEMBERED_KEY || event.key === null) check();
    };
    check();
    const unsubscribe = onAniListUnauthorized(token => {
      const active = getSession();
      if (session?.token === token && active?.token === token && active.sessionId === session.sessionId) handleLogout();
    });
    window.addEventListener('storage', storage);
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearTimeout(timer);
      unsubscribe();
      window.removeEventListener('storage', storage);
      window.removeEventListener('focus', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, [session, syncSession, handleLogout]);

  return <>
    {extension.status === 'outdated' && <ExtensionUpdateNotice />}
    {session ? <Signed key={session.sessionId} token={session.token} onLogout={handleLogout} /> : <Login initialError={loginError} />}
  </>;
}

function Signed({ token, onLogout }: { token: string; onLogout: () => void }) {
  const [tab, setTab] = useState<Tab>(readTab);
  const { pause, seconds } = useRateLimitPause();
  const viewer = useQuery({ queryKey: ['viewer'], queryFn: () => fetchViewer(token), staleTime: Infinity });

  useEffect(() => {
    try {
      localStorage.setItem(TAB_KEY, tab);
    } catch {
      /* sin almacenamiento */
    }
  }, [tab]);

  const waiting = viewer.isPending && (viewer.fetchStatus === 'paused' || !navigator.onLine || pause !== null);
  if (viewer.isError || waiting)
    return (
      <FullScreen>
        <p role="alert">{!navigator.onLine || viewer.fetchStatus === 'paused' || pause?.reason === 'network' ? 'Sin conexión con AniList.'
          : pause?.reason === 'rate-limit' || (viewer.error instanceof AniListError && viewer.error.status === 429)
            ? 'AniList limitó las consultas.'
            : viewer.error?.message ?? 'No se pudo conectar con AniList.'}</p>
        <div className="mt-4 flex gap-3">
          <button className="rounded-lg bg-surface-2 px-4 py-2 tabular-nums disabled:cursor-wait disabled:opacity-70"
            disabled={seconds > 0} onClick={() => viewer.refetch()}>
            {seconds > 0 ? `Reintentando en ${seconds} s` : 'Reintentar'}
          </button>
          <button className="rounded-lg px-4 py-2 text-muted" onClick={onLogout}>
            Cerrar sesión
          </button>
        </div>
      </FullScreen>
    );

  if (viewer.isPending) return <FullScreen>Conectando con AniList…</FullScreen>;
  return (
    <SessionContext.Provider value={{ token, viewer: viewer.data }}>
      <Header tab={tab} onTab={setTab} onLogout={onLogout} />
      <main className="mx-auto max-w-6xl px-4 pb-24 pt-4 sm:pb-10">
        {tab === 'watching' && <Watching onImport={() => setTab('import')} onCompleted={() => setTab('completed')} />}
        {tab === 'recs' && <Recommendations />}
        {tab === 'completed' && <Completed />}
        {tab === 'import' && <Import onDone={() => setTab('watching')} />}
      </main>
    </SessionContext.Provider>
  );
}

export function FullScreen({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-4 text-center text-muted">{children}</div>
  );
}
