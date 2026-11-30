import { displayTitle, dubLabel, genreLabel, type DubBadge, type RecItem } from '@anime-tracker/core';
import { useState } from 'react';
import { crunchyrollLink } from '../recommendations.ts';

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
}: {
  item: RecItem;
  badge: DubBadge;
  badgeLevel?: 'season' | 'series';
  /** Con "Solo latino": no sabemos todavía si Crunchyroll lo tiene en latino. */
  unconfirmed: boolean;
  /** Mostrar "Quiero verlo" (no en lo que ya estás viendo). */
  canPlan: boolean;
  onPlan: () => Promise<void>;
}) {
  const { media } = item;
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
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

  return (
    <article className="flex w-[150px] shrink-0 snap-start flex-col sm:w-[180px]">
      <a
        href={media.siteUrl ?? undefined}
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

      <p className="mt-1.5 line-clamp-2 text-xs text-white/75">{item.reason}</p>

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
        {crunchyroll && (
          <a href={crunchyroll} target="_blank" rel="noreferrer" className="text-center text-xs text-muted underline-offset-2 hover:text-white hover:underline">
            Ver en Crunchyroll
          </a>
        )}
      </div>
    </article>
  );
}
