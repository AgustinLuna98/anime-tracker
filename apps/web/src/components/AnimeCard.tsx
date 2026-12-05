import { displayTitle, findStreamingEpisode, releasedEpisodes, type MediaListEntry, type ProgressUpdate } from '@anime-tracker/core';
import { useState } from 'react';
import { plural, timeUntil } from '../format.ts';
import { animeHref } from '../hashRoute.ts';
import { providerLink } from '../providerLink.ts';
import Badge from './ui/Badge.tsx';
import Button, { buttonStyle } from './ui/Button.tsx';
import Icon from './ui/Icon.tsx';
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
  const host = episodeUrl?.hostname.replace(/^www\./, '');
  const provider = host === 'crunchyroll.com' ? 'Crunchyroll' : host === 'netflix.com' ? 'Netflix' : host;
  const current = progress > 0 ? findStreamingEpisode(media.streamingEpisodes, progress) : null;
  const image = next?.thumbnail ?? current?.thumbnail ?? media.bannerImage ?? media.coverImage.extraLarge;
  const caughtUp = released !== null && progress >= released && media.nextAiringEpisode !== null;
  const finished = total !== null && progress >= total;
  const remaining = total !== null ? Math.max(0, total - progress) : null;
  const nextTitle = next?.title?.replace(/^(?:episode|episodio)\s*\d+\s*[-–:]\s*/i, '');

  return (
    <article className="group flex min-w-0 flex-col overflow-hidden rounded-2xl border border-line bg-surface transition-colors hover:border-surface-3">
      <div className="relative">
        <div className="relative aspect-[2.65] overflow-hidden bg-surface-2">
          {image && <img src={image} alt="" loading="lazy" className="h-full w-full object-cover" />}
          <div className="absolute inset-0 bg-linear-to-t from-surface/80 via-transparent to-black/15" />
          <div className="absolute top-3 right-3"><Badge complete={finished || caughtUp}>
            {finished || caughtUp ? <Icon name="check" className="size-3.5" /> : <Icon name="play" className="size-3" />}
            {finished ? 'Terminado' : caughtUp ? 'Al día' : `Sigue: ep ${nextNumber}`}
          </Badge></div>
        </div>
        {media.coverImage.large && <img src={media.coverImage.large} alt="" loading="lazy"
          className="absolute -bottom-7 left-4 aspect-[2/3] w-14 rounded-lg border-2 border-surface object-cover" />}
      </div>

      <div className="flex flex-1 flex-col gap-3 px-4 pt-3 pb-4">
        <div className={`min-h-12 ${media.coverImage.large ? 'pl-[4.25rem]' : ''}`}>
          <h3 className="font-display text-lg leading-tight font-semibold" title={title}>
            <a href={animeHref(media.id)} className="inline-block min-h-6 leading-6 transition-colors hover:text-accent">
              {title}
            </a>
          </h3>
          {nextTitle && !finished && !caughtUp && (
            <p className="mt-1 line-clamp-2 text-sm text-muted" title={nextTitle}>Ep {nextNumber} · {nextTitle}</p>
          )}
        </div>
        <div className="mt-auto">
          <div className="flex flex-wrap items-center justify-between gap-x-2 text-sm tabular-nums">
            <button type="button" aria-expanded={editing} title="Marcar hasta qué capítulo viste" disabled={busy}
              onClick={() => setEditing(open => !open)} className="-ml-1 flex min-h-11 items-center gap-1 rounded-lg px-1 hover:bg-surface-2">
              <b>{progress}</b><span className="text-muted">/ {total ?? '?'} eps</span><Icon name="edit" className="ml-1 size-3.5 text-muted" />
            </button>
            <span className="text-xs text-muted">{remaining !== null && remaining > 0 ? `Te faltan ${plural(remaining, 'episodio')}` : finished ? '¡Completo!' : ''}</span>
          </div>
          <ProgressBar value={progress} max={total} released={released} />
          {media.nextAiringEpisode && <p className="mt-2 text-sm text-muted">Ep {media.nextAiringEpisode.episode} sale en {timeUntil(media.nextAiringEpisode.timeUntilAiring)}</p>}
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

        <div className={`mt-1 grid gap-2 ${episodeUrl && !finished ? 'grid-cols-2 sm:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]' : ''}`}>
          <Button onClick={onIncrement} disabled={saving || finished || caughtUp} className="px-2">
            <Icon name="check" className="size-4" />{saving ? 'Guardando…' : `Vi el ep ${nextNumber}`}
          </Button>
          {episodeUrl && !finished && (
            <a aria-label={`Ver en ${provider}`} href={episodeUrl.href} target="_blank" rel="noreferrer" className={`${buttonStyle('primary')} px-2 text-center [overflow-wrap:anywhere]`}>
              <Icon name="play" className="size-3.5" /><span>Ver<span className="hidden sm:inline"> en {provider}</span></span>
            </a>
          )}
        </div>
      </div>
    </article>
  );
}
