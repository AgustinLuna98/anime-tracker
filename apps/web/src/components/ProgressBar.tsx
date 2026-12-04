export default function ProgressBar({ value, max, released }: { value: number; max: number | null; released?: number | null }) {
  if (!max) {
    return <div role="img" aria-label={`${value} episodios vistos, total desconocido`}
      className="h-1.5 rounded-full bg-line" style={{ backgroundImage: 'repeating-linear-gradient(120deg, transparent 0 4px, #8b90ad44 4px 6px)' }} />;
  }
  return <div className="relative h-1.5 overflow-hidden rounded-full bg-line" role="progressbar" aria-label="Episodios vistos"
    aria-valuenow={Math.min(value, max)} aria-valuemin={0} aria-valuemax={max}>
    {released != null && released < max && <span className="absolute inset-y-0 left-0 rounded-full bg-white/15"
      style={{ width: `${released / max * 100}%` }} />}
    <span className="absolute inset-y-0 left-0 rounded-full bg-accent transition-[width]" style={{ width: `${Math.min(100, value / max * 100)}%` }} />
  </div>;
}
