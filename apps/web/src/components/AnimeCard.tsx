import { displayTitle, findStreamingEpisode, releasedEpisodes, type MediaListEntry, type ProgressUpdate } from '@anime-tracker/core';
import { useState } from 'react';
import { plural, timeUntil } from '../format.ts';
import { providerLink } from '../providerLink.ts';
import ProgressBar from './ProgressBar.tsx';
import ProgressEditor from './ProgressEditor.tsx';

export default function AnimeCard({
  entry,
  onIncrement,
  onSaveProgress,
  saving,
}: {
  entry: MediaListEntry;
  onIncrement: () => void;
  onSaveProgress: (update: ProgressUpdate) => Promise<void>;
  saving: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const { media, progress } = entry;
  const title = displayTitle(media);
  const total = media.episodes;
  const released = releasedEpisodes(media);
  const nextNumber = progress + 1;
  const next = findStreamingEpisode(media.streamingEpisodes, nextNumber);
  const episodeUrl = providerLink(next?.url, next?.site);
  const current = progress > 0 ? findStreamingEpisode(media.streamingEpisodes, progress) : null;
  const image = next?.thumbnail ?? current?.thumbnail ?? media.bannerImage ?? media.coverImage.extraLarge;
  const caughtUp = released !== null && progress >= released && media.nextAiringEpisode !== null;
  const finished = total !== null && progress >= total;
  const remaining = total !== null ? Math.max(0, total - progress) : null;
  const nextTitle = next?.title?.replace(/^(?:episode|episodio)\s*\d+\s*[-–:]\s*/i, '');
  const accent = media.coverImage.color ?? '#7c5cff';

  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-line bg-surface">
      <div className="relative aspect-video overflow-hidden bg-surface-2">
        {image && (
          <img
            src={image}
            alt=""
            loading="lazy"
            className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-surface via-surface/30 to-transparent" />
        <span
          className="absolute left-3 top-3 rounded-full px-2.5 py-1 text-xs font-semibold text-white shadow"
          style={{ backgroundColor: accent }}
        >
          {finished ? 'Terminado' : caughtUp ? 'Al día' : `Sigue: ep ${nextNumber}`}
        </span>
        {entry.status === 'PAUSED' && (
          <span className="absolute right-3 top-3 rounded-full bg-black/60 px-2.5 py-1 text-xs text-white">En pausa</span>
        )}
        {media.coverImage.large && (
          <img
            src={media.coverImage.large}
            alt=""
            loading="lazy"
            className="absolute bottom-0 left-3 h-24 w-16 translate-y-1/3 rounded-lg border-2 border-surface object-cover shadow-lg"
          />
        )}
      </div>

      <div className="flex flex-1 flex-col gap-3 px-4 pb-4 pt-3">
        <div className="pl-20">
          <h3 className="line-clamp-2 font-semibold leading-snug" title={title}>
            {title}
          </h3>
          {nextTitle && !finished && !caughtUp && (
            <p className="mt-0.5 line-clamp-1 text-sm text-muted" title={nextTitle}>
              Ep {nextNumber}: {nextTitle}
            </p>
          )}
        </div>

        <div className="mt-auto space-y-1.5">
          <div className="flex items-baseline justify-between text-sm">
            <button
              type="button"
              aria-expanded={editing}
              title="Marcar hasta qué capítulo viste"
              disabled={busy}
              onClick={() => setEditing((open) => !open)}
              className="-mx-1.5 rounded-md px-1.5 py-0.5 hover:bg-surface-2"
            >
              <b className="text-white">{progress}</b>
              <span className="text-muted"> / {total ?? '?'} eps</span>
              <span aria-hidden className="ml-1 text-xs text-muted">✎</span>
            </button>
            <span className="text-muted">
              {remaining !== null && remaining > 0 ? `Te faltan ${plural(remaining, 'episodio')}` : finished ? '¡Completo!' : ''}
            </span>
          </div>
          <ProgressBar value={progress} max={total} released={released} />
          {media.nextAiringEpisode && (
            <p className="text-xs text-muted">
              Ep {media.nextAiringEpisode.episode} sale en {timeUntil(media.nextAiringEpisode.timeUntilAiring)}
            </p>
          )}
        </div>

        {editing && (
          <ProgressEditor
            media={media}
            progress={progress}
            onSave={onSaveProgress}
            onClose={() => setEditing(false)}
            onBusyChange={setBusy}
          />
        )}

        <div className="flex gap-2">
          <button
            onClick={onIncrement}
            disabled={saving || finished || caughtUp}
            className="flex-1 rounded-xl bg-surface-2 px-3 py-2 text-sm font-medium hover:bg-line disabled:opacity-40"
          >
            {saving ? 'Guardando…' : `Vi el ep ${nextNumber}`}
          </button>
          {episodeUrl && !finished && (
            <a
              href={episodeUrl.href}
              target="_blank"
              rel="noreferrer"
              className="bg-accent-gradient rounded-xl px-4 py-2 text-sm font-medium text-white"
            >
              Ver en {episodeUrl.hostname.replace(/^www\./, '')}
            </a>
          )}
        </div>
      </div>
    </article>
  );
}
