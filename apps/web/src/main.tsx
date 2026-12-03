import { configureAniListClient, createStorageRateState } from '@anime-tracker/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { consumeTokenFromHash } from './auth.ts';
import './index.css';

const loginError = consumeTokenFromHash();
try {
  configureAniListClient({ shared: createStorageRateState(localStorage, { locks: navigator.locks, events: window }) });
} catch { /* Si el navegador bloquea el almacenamiento se conserva la cola local de core. */ }
registerSW({ immediate: true });

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 60_000, retry: false, refetchOnWindowFocus: true },
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App loginError={loginError} />
    </QueryClientProvider>
  </StrictMode>,
);
