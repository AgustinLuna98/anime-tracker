import { onRateLimitPause, type RateLimitPause } from '@anime-tracker/core';
import { useEffect, useState } from 'react';

/** Aviso mientras AniList nos hace esperar por el límite de consultas. */
export default function RateLimitNotice() {
  const [pause, setPause] = useState<RateLimitPause | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => onRateLimitPause(setPause), []);
  useEffect(() => {
    if (!pause) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [pause]);

  if (!pause) return null;
  const seconds = Math.max(1, Math.ceil((pause.until - now) / 1000));
  return (
    <p role="status" className="mt-4 rounded-xl bg-amber-500/10 px-4 py-2 text-sm text-amber-200">
      {pause.reason === 'rate-limit'
        ? `AniList pidió una pausa por exceso de consultas. Sigo solo en ${seconds} s.`
        : `No pude conectar con AniList. Reintento en ${seconds} s.`}
    </p>
  );
}
