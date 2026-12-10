import { abortAniListRequests, AniListError, fetchViewer, onAniListUnauthorized } from '@anime-tracker/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { getSession, logout, REMEMBERED_KEY, SESSION_ID_KEY } from './auth.ts';
import { clearSeasonCache } from './calendar.ts';
import { clearNovedadesCache } from './novedades.ts';
import { clearRadarCache } from './radar.ts';
import { clearSummaryStorage } from './summary.ts';
import { useRadarBackgroundScan } from './useRadar.ts';
import AnimeDetailSheet from './components/AnimeDetailSheet.tsx';
import Calendar from './components/Calendar.tsx';
import Completed from './components/Completed.tsx';
import Discover from './components/Discover.tsx';
import ExtensionUpdateNotice from './components/ExtensionUpdateNotice.tsx';
import Header from './components/Header.tsx';
import Import from './components/Import.tsx';
import Login from './components/Login.tsx';
import Settings from './components/Settings.tsx';
import Watching from './components/Watching.tsx';
import YearSummary from './components/YearSummary.tsx';
import {
  closeAnime,
  closeHashRoutes,
  closeSummary,
  openSummary,
  replaceSummaryYear,
  useAnimeHashRoute,
  useSummaryHashRoute,
} from './hashRoute.ts';
import { SessionContext, useSession } from './session.tsx';
import { useExtension } from './extension.ts';
import { useRateLimitPause } from './useRateLimitPause.ts';

import { readTab, screenNames, tabKey, type Screen } from './navigation.ts';
import Button from './components/ui/Button.tsx';

export default function App({ loginError }: { loginError?: string | null }) {
  const extension = useExtension();
  const [session, setSession] = useState(getSession);
  const queryClient = useQueryClient();

  const syncSession = useCallback(() => {
    const current = getSession();
    const changed = current?.sessionId !== session?.sessionId || current?.token !== session?.token;
    if (changed) {
      if (session) {
        abortAniListRequests(session.token);
        clearSeasonCache();
        clearNovedadesCache();
        clearRadarCache();
        clearSummaryStorage();
      }
      if (!current) closeHashRoutes();
      queryClient.clear();
    }
    if (changed || current?.expiresAt !== session?.expiresAt) setSession(current);
    return current;
  }, [queryClient, session]);

  const handleLogout = useCallback(() => {
    if (session) logout(session.sessionId);
    closeHashRoutes();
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
  const [tab, setTab] = useState<Screen>(readTab);
  const animeId = useAnimeHashRoute();
  const summaryYear = useSummaryHashRoute();
  const { pause, seconds } = useRateLimitPause();
  const viewer = useQuery({ queryKey: ['viewer'], queryFn: () => fetchViewer(token), staleTime: Infinity });

  const handleTab = useCallback((next: Screen) => {
    closeSummary();
    setTab(next);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(tabKey, tab);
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
          <Button className="px-4 tabular-nums disabled:cursor-wait disabled:opacity-70"
            disabled={seconds > 0} onClick={() => viewer.refetch()}>
            {seconds > 0 ? `Reintentando en ${seconds} s` : 'Reintentar'}
          </Button>
          <Button variant="ghost" className="px-4" onClick={onLogout}>
            Cerrar sesión
          </Button>
        </div>
      </FullScreen>
    );

  if (viewer.isPending) return <FullScreen>Conectando con AniList…</FullScreen>;
  return (
    <SessionContext.Provider value={{ token, viewer: viewer.data }}>
      <RadarBackgroundScanner />
      <Header
        tab={tab}
        inSummary={summaryYear !== null}
        onTab={handleTab}
        onOpenSummary={() => openSummary()}
        onLogout={onLogout}
      />
      <main className={`mx-auto px-4 pt-6 pb-[calc(6rem+env(safe-area-inset-bottom))] sm:px-6 md:py-8 ${summaryYear === null && tab === 'calendar' ? 'max-w-7xl' : 'max-w-6xl'}`}>
        {summaryYear !== null ? (
          <YearSummary
            year={summaryYear}
            onSelectYear={replaceSummaryYear}
            onBack={closeSummary}
          />
        ) : (
          <>
            <h1 className="mb-5 font-display text-[28px] leading-tight font-semibold tracking-tight">{screenNames[tab]}</h1>
            {tab === 'watching' && <Watching onImport={() => setTab('import')} onCompleted={() => setTab('list')} />}
            {tab === 'calendar' && <Calendar />}
            {tab === 'discover' && <Discover />}
            {tab === 'list' && <Completed />}
            {tab === 'import' && <Import onDone={() => setTab('watching')} />}
            {tab === 'settings' && <Settings />}
          </>
        )}
      </main>
      {animeId !== null && (
        <AnimeDetailSheet
          animeId={animeId}
          onClose={closeAnime}
          onOpenSettings={() => {
            closeHashRoutes();
            setTab('settings');
          }}
        />
      )}
    </SessionContext.Provider>
  );
}

export function FullScreen({ children }: { children: React.ReactNode }) {
  return (
    <div className="session-screen flex flex-col items-center px-4 text-center text-muted">{children}</div>
  );
}

function RadarBackgroundScanner() {
  const { token, viewer } = useSession();
  useRadarBackgroundScan(viewer.id, token);
  return null;
}
