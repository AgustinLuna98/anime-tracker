import { useRateLimitPause } from '../useRateLimitPause.ts';
import Icon from './ui/Icon.tsx';

export default function RateLimitNotice() {
  const { pause, seconds } = useRateLimitPause();
  if (!pause) return null;
  return <div className="my-3 flex items-center gap-3 rounded-2xl border border-warning/40 bg-surface px-4 py-3">
    <Icon name="pause" className="size-5 shrink-0 text-warning" />
    <div>
      <p role="status" className="text-sm font-semibold">{pause.reason === 'rate-limit' ? 'AniList pidió una pausa por exceso de consultas.' : 'Sin conexión con AniList.'}</p>
      <p className="mt-0.5 text-sm text-muted tabular-nums">Reintento automático en {seconds} s.</p>
    </div>
  </div>;
}
