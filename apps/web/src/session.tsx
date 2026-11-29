import type { Viewer } from '@anime-tracker/core';
import { createContext, useContext } from 'react';

export interface Session {
  token: string;
  viewer: Viewer;
}

export const SessionContext = createContext<Session | null>(null);

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error('useSession fuera de SessionContext');
  return session;
}
