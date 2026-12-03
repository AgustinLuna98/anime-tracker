import { onRateLimitPause, type RateLimitPause } from '@anime-tracker/core';
import { useEffect, useState } from 'react';

export function useRateLimitPause() {
  const [pause, setPause] = useState<RateLimitPause | null>(null);
  const [now, setNow] = useState(Date.now);

  useEffect(() => onRateLimitPause(next => {
    setNow(Date.now());
    setPause(next);
  }), []);
  useEffect(() => {
    if (!pause) return;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const current = Date.now();
      setNow(current);
      const remaining = pause.until - current;
      if (remaining > 0) timer = setTimeout(tick, remaining % 1000 || 1000);
    };
    tick();
    return () => clearTimeout(timer);
  }, [pause]);

  const seconds = pause ? Math.max(0, Math.ceil((pause.until - now) / 1000)) : 0;
  return { pause: seconds > 0 ? pause : null, seconds };
}
