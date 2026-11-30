import { canFinish, maxProgress, progressUpdate, watchedUpdate, type Media, type ProgressUpdate } from '@anime-tracker/core';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';

/** "Vi hasta el ep [__] Guardar" y "Ya la terminé", para no ir episodio por episodio. */
export default function ProgressEditor({
  media,
  progress,
  onSave,
  onClose,
}: {
  media: Pick<Media, 'episodes' | 'nextAiringEpisode'>;
  progress: number;
  onSave: (update: ProgressUpdate) => Promise<void>;
  onClose: () => void;
}) {
  const [text, setText] = useState(String(progress));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const max = maxProgress(media);
  const update = progressUpdate(media, text.trim() === '' ? Number.NaN : Number(text));
  const unchanged = update !== null && update.progress === progress && update.status === 'CURRENT';

  useEffect(() => {
    input.current?.select();
  }, []);

  const save = async (change: ProgressUpdate) => {
    setSaving(true);
    setError(null);
    try {
      await onSave(change);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSaving(false);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (update && !unchanged && !saving) void save(update);
  };

  return (
    <form
      noValidate
      onSubmit={submit}
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
      className="space-y-2 rounded-xl bg-surface-2 p-3"
    >
      <div className="flex items-center gap-2 text-sm">
        <label htmlFor={id} className="shrink-0">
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
          value={text}
          disabled={saving}
          onChange={(e) => setText(e.target.value)}
          className="w-16 rounded-lg border border-line bg-bg px-2 py-1.5 text-center text-white outline-none focus:border-accent"
        />
        {media.episodes !== null && <span className="text-muted">de {media.episodes}</span>}
        <button
          type="submit"
          disabled={!update || unchanged || saving}
          className="bg-accent-gradient ml-auto rounded-lg px-3 py-1.5 font-medium text-white disabled:opacity-40"
        >
          {saving ? 'Guardando…' : 'Guardar'}
        </button>
      </div>
      {canFinish(media) && (
        <button
          type="button"
          disabled={saving}
          onClick={() => void save(watchedUpdate(media))}
          className="w-full rounded-lg border border-line px-3 py-1.5 text-sm font-medium hover:bg-line disabled:opacity-40"
        >
          Ya la terminé
        </button>
      )}
      {error && <p className="text-sm text-red-300">No se pudo guardar: {error}</p>}
    </form>
  );
}
