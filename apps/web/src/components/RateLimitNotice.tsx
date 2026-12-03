import { useRateLimitPause } from '../useRateLimitPause.ts';

/** Aviso mientras AniList nos hace esperar por el límite de consultas. */
export default function RateLimitNotice() {
  const { pause, seconds } = useRateLimitPause();
  if (!pause) return null;
  return (
    <p role="status" className="mt-4 rounded-xl bg-amber-500/10 px-4 py-2 text-sm text-amber-200">
      {pause.reason === 'rate-limit'
        ? `AniList pidió una pausa por exceso de consultas. Sigo solo en ${seconds} s.`
        : `No pude conectar con AniList. Reintento en ${seconds} s.`}
    </p>
  );
}
