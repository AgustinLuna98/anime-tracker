export default function ProgressBar({ value, max, released }: { value: number; max: number | null; released?: number | null }) {
  const total = max ?? Math.max(released ?? 0, value, 1);
  const pct = Math.min(100, (value / total) * 100);
  const releasedPct = released && max ? Math.min(100, (released / max) * 100) : null;
  return (
    <div className="relative h-2 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuenow={value} aria-valuemax={total}>
      {releasedPct !== null && releasedPct < 100 && (
        <div className="absolute inset-y-0 left-0 rounded-full bg-white/10" style={{ width: `${releasedPct}%` }} />
      )}
      <div className="bg-accent-gradient absolute inset-y-0 left-0 rounded-full transition-all" style={{ width: `${pct}%` }} />
    </div>
  );
}
