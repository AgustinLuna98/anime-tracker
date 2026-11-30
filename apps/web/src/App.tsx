import { AniListError, fetchViewer } from '@anime-tracker/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { getToken, logout } from './auth.ts';
import Completed from './components/Completed.tsx';
import Header, { type Tab } from './components/Header.tsx';
import Import from './components/Import.tsx';
import Login from './components/Login.tsx';
import Recommendations from './components/Recommendations.tsx';
import Watching from './components/Watching.tsx';
import { SessionContext } from './session.tsx';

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

export default function App() {
  const [token, setToken] = useState(() => getToken());
  const queryClient = useQueryClient();

  const handleLogout = () => {
    logout();
    queryClient.clear();
    setToken(null);
  };

  if (!token) return <Login />;
  return <Signed token={token} onLogout={handleLogout} />;
}

function Signed({ token, onLogout }: { token: string; onLogout: () => void }) {
  const [tab, setTab] = useState<Tab>(readTab);
  const viewer = useQuery({ queryKey: ['viewer'], queryFn: () => fetchViewer(token), staleTime: Infinity });

  useEffect(() => {
    try {
      localStorage.setItem(TAB_KEY, tab);
    } catch {
      /* sin almacenamiento */
    }
  }, [tab]);

  useEffect(() => {
    // Token vencido o revocado: volvemos al login.
    if (viewer.error instanceof AniListError && (viewer.error.status === 400 || viewer.error.status === 401)) onLogout();
  }, [viewer.error, onLogout]);

  if (viewer.isPending) return <FullScreen>Conectando con AniList…</FullScreen>;
  if (viewer.isError)
    return (
      <FullScreen>
        <p>No se pudo conectar con AniList: {viewer.error.message}</p>
        <div className="mt-4 flex gap-3">
          <button className="rounded-lg bg-surface-2 px-4 py-2" onClick={() => viewer.refetch()}>
            Reintentar
          </button>
          <button className="rounded-lg px-4 py-2 text-muted" onClick={onLogout}>
            Cerrar sesión
          </button>
        </div>
      </FullScreen>
    );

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
