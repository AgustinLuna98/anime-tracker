import { canMarkWatched, displayTitle, dubLabel, genreLabel, type DubBadge, type ProgressUpdate, type RecItem } from '@anime-tracker/core';
import { useState } from 'react';
import { crunchyrollLink } from '../recommendations.ts';
import { providerLink } from '../providerLink.ts';
import ProgressEditor from './ProgressEditor.tsx';

const BADGE_STYLE: Record<Exclude<DubBadge, null>, string> = {
  latam: 'bg-accent/15 text-accent',
  spain: 'bg-accent-2/20 text-[#b9a8ff]',
  spanish: 'bg-white/10 text-white/80',
};

export default function RecCard({
  item,
  badge,
  badgeLevel,
  unconfirmed,
  canPlan,
  onPlan,
  onWatched,
  onSaveProgress,
}: {
  item: RecItem;
  badge: DubBadge;
  badgeLevel?: 'season' | 'series';
  /** Con "Solo latino": no sabemos todavía si Crunchyroll lo tiene en latino. */
  unconfirmed: boolean;
  /** Mostrar "Quiero verlo" (no en lo que ya estás viendo). */
  canPlan: boolean;
  onPlan: () => Promise<void>;
  /** "Ya lo vi" (en las filas de cosas que no empezaste); con `update`, hasta el ep que dijiste. */
  onWatched?: (update?: ProgressUpdate) => Promise<void>;
  /** "Vi hasta el ep N" (en "Para retomar"). */
  onSaveProgress?: (update: ProgressUpdate) => Promise<void>;
}) {
  const { media } = item;
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [marking, setMarking] = useState(false);
  const [markError, setMarkError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  // En emisión sin fecha del próximo ep no sabemos cuánto salió: "Ya lo vi" pregunta hasta qué ep.
  const askEpisode = !!onWatched && !canMarkWatched(media);
  const title = displayTitle(media);
  const genres = media.genres.slice(0, 2).map(genreLabel).join(', ');
  const label = dubLabel(badge, badgeLevel);
  const crunchyroll = crunchyrollLink(item);
  const total = media.episodes;

  const plan = async () => {
    setSaving(true);
    setFailed(false);
    try {
      await onPlan();
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };

  const watched = async () => {
    if (!onWatched) return;
    if (askEpisode) return setEditing((open) => busy || !open);
    setMarking(true);
    setMarkError(null);
    try {
      await onWatched();
    } catch (err) {
      setMarkError(err instanceof Error ? err.message : String(err));
      setMarking(false);
    }
  };

  return (
    <article className="flex w-[150px] shrink-0 snap-start flex-col sm:w-[180px]">
      <a
        href={providerLink(media.siteUrl, 'AniList')?.href}
        target="_blank"
        rel="noreferrer"
        className="relative block aspect-[2/3] overflow-hidden rounded-xl bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent"
        style={{ backgroundColor: media.coverImage.color ?? undefined }}
        title={`${title} en AniList`}
      >
        {media.coverImage.large && (
          <img src={media.coverImage.large} alt="" loading="lazy" className="h-full w-full object-cover" />
        )}
        {media.averageScore !== null && (
          <span className="absolute left-1.5 top-1.5 rounded-md bg-black/75 px-1.5 py-0.5 text-[11px] font-semibold">
            ★ {media.averageScore}
          </span>
        )}
        {item.progress !== undefined && total ? (
          <span className="absolute inset-x-0 bottom-0 h-1 bg-black/60">
            <span className="bg-accent-gradient block h-full" style={{ width: `${Math.min(100, (item.progress / total) * 100)}%` }} />
          </span>
        ) : null}
      </a>

      <h3 className="mt-2 line-clamp-2 text-sm font-medium leading-snug" title={title}>
        {title}
      </h3>
      {genres && <p className="mt-0.5 line-clamp-1 text-xs text-muted">{genres}</p>}

      {(label || item.planned) && (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {label && <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-medium ${BADGE_STYLE[badge!]}`}>{label}</span>}
          {unconfirmed && <span className="rounded-md px-1 py-0.5 text-[11px] text-muted">sin confirmar</span>}
          {item.planned && (
            <span className="rounded-md border border-line px-1.5 py-0.5 text-[11px] text-muted">En tus pendientes</span>
          )}
        </div>
      )}

      {onSaveProgress && item.progress !== undefined ? (
        <button
          type="button"
          aria-expanded={editing}
          title="Marcar hasta qué capítulo viste"
          disabled={busy}
          onClick={() => setEditing((open) => !open)}
          className="-mx-1 mt-1 rounded-md px-1 py-0.5 text-left text-xs text-white/75 hover:bg-surface-2 hover:text-white"
        >
          {item.reason} <span aria-hidden className="text-muted">✎</span>
        </button>
      ) : (
        <p className="mt-1.5 line-clamp-2 text-xs text-white/75">{item.reason}</p>
      )}
      {editing && (onSaveProgress || onWatched) && (
        <div className="mt-1.5">
          <ProgressEditor
            compact
            media={media}
            progress={item.progress ?? 0}
            onSave={onSaveProgress ?? ((update) => onWatched!(update))}
            onClose={() => setEditing(false)}
            onBusyChange={setBusy}
          />
        </div>
      )}

      <div className="mt-auto flex flex-col gap-1.5 pt-2">
        {canPlan && !item.planned && (
          <button
            onClick={plan}
            disabled={saving}
            className="rounded-lg bg-surface-2 px-2 py-1.5 text-xs font-medium hover:bg-line disabled:opacity-50"
          >
            {saving ? 'Guardando…' : failed ? 'No se pudo, reintentar' : 'Quiero verlo'}
          </button>
        )}
        {onWatched && (
          <button
            onClick={watched}
            disabled={marking || busy}
            aria-expanded={askEpisode ? editing : undefined}
            title="Ya lo viste en otro lado: se guarda como visto y sale de las recomendaciones"
            className="rounded-lg border border-line px-2 py-1.5 text-xs font-medium hover:bg-surface-2 disabled:opacity-50"
          >
            {marking ? 'Guardando…' : 'Ya lo vi'}
          </button>
        )}
        {markError && <p className="text-[11px] leading-snug text-red-300">No se pudo guardar: {markError}</p>}
        <div className="min-h-5 text-center text-xs leading-4">{crunchyroll && (
          <a href={crunchyroll} target="_blank" rel="noreferrer" className="text-center text-xs text-muted underline-offset-2 hover:text-white hover:underline">
            Ver en Crunchyroll
          </a>
        )}</div>
      </div>
    </article>
  );
}
