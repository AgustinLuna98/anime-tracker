import { canFinish, maxProgress, progressUpdate, watchedUpdate, type Media, type ProgressUpdate } from '@anime-tracker/core';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';

/** "Vi hasta el ep [__] Guardar" y "Ya la terminé", para no ir episodio por episodio. */
export default function ProgressEditor({
  media,
  progress,
  onSave,
  onClose,
  onBusyChange,
  compact = false,
}: {
  media: Pick<Media, 'episodes' | 'nextAiringEpisode' | 'status'>;
  progress: number;
  onSave: (update: ProgressUpdate) => Promise<void>;
  onClose: () => void;
  /** Avisa cuándo está guardando: mientras tanto no se puede cerrar (si falla, el error tiene que verse). */
  onBusyChange?: (busy: boolean) => void;
  /** Para tarjetas angostas: un control por renglón. */
  compact?: boolean;
}) {
  const [text, setText] = useState(String(progress));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const max = maxProgress(media);
  const value = Number(text);
  const valid = text.trim() !== '' && Number.isSafeInteger(value) && value >= 0;
  const update = valid ? progressUpdate(media, value, progress) : null;
  const unchanged = update !== null && update.progress === progress && update.status === 'CURRENT';

  useEffect(() => {
    input.current?.select();
  }, []);

  const save = async (change: ProgressUpdate) => {
    setSaving(true);
    onBusyChange?.(true);
    setError(null);
    try {
      await onSave(change);
      onBusyChange?.(false);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSaving(false);
      onBusyChange?.(false);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!update || unchanged || saving) return;
    if (update.status === 'COMPLETED' && media.episodes !== null && value > media.episodes
        && !window.confirm(`Esta serie tiene ${media.episodes} episodios. ¿Querés guardar ese total y marcarla como completada?`)) return;
    void save(update);
  };

  return (
    <form
      noValidate
      onSubmit={submit}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          if (!saving) onClose();
        }
      }}
      className={`space-y-2 rounded-xl bg-surface-2 ${compact ? 'p-2 text-xs' : 'p-3 text-sm'}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={id} className={compact ? 'w-full' : 'shrink-0'}>
          Vi hasta el ep
        </label>
        <input
          id={id}
          ref={input}
          type="number"
          inputMode="numeric"
          min={0}
          max={max ?? undefined}
          step={1}
          aria-invalid={text !== '' && !valid}
          value={text}
          disabled={saving}
          onChange={(e) => setText(e.target.value)}
          className="w-16 rounded-lg border border-line bg-bg px-2 py-1.5 text-center text-base text-white outline-none focus:border-accent sm:text-sm"
        />
        {media.episodes !== null && <span className="text-muted">de {media.episodes}</span>}
        <button
          type="submit"
          disabled={!update || unchanged || saving}
          className={`bg-accent-gradient rounded-lg px-3 py-1.5 font-medium text-white disabled:opacity-40 ${compact ? 'w-full' : 'ml-auto'}`}
        >
          {saving ? 'Guardando…' : 'Guardar'}
        </button>
      </div>
      {canFinish(media) && (
        <button
          type="button"
          disabled={saving}
          onClick={() => void save(watchedUpdate(media))}
          className="w-full rounded-lg border border-line px-3 py-1.5 font-medium hover:bg-line disabled:opacity-40"
        >
          Ya la terminé
        </button>
      )}
      {error && <p className="text-red-300">No se pudo guardar: {error}</p>}
    </form>
  );
}
