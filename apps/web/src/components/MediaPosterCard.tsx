import { displayTitle, type MediaCard } from '@anime-tracker/core';
import { formatLabel, LIST_CHIP_TONE, listStatusChip } from '../discover.ts';
import { animeHref } from '../hashRoute.ts';
import { providerLink } from '../providerLink.ts';
import Poster from './ui/Poster.tsx';

export default function MediaPosterCard({
  media,
  layout = 'row',
}: {
  media: MediaCard;
  layout?: 'row' | 'grid';
}) {
  const title = displayTitle(media);
  const cover = providerLink(media.coverImage.large ?? media.coverImage.extraLarge)?.href ?? null;
  const format = formatLabel(media.format);
  const meta = [media.seasonYear ? String(media.seasonYear) : null, format].filter(Boolean).join(' · ');
  const chip = listStatusChip(media.mediaListEntry?.status);

  return (
    <a
      href={animeHref(media.id)}
      className={`group flex flex-col rounded-2xl border border-line bg-surface p-2.5 transition-colors hover:border-surface-3 ${
        layout === 'row' ? 'w-40 shrink-0 snap-start sm:w-44' : 'min-w-0'
      }`}
    >
      <Poster src={cover}>
        {media.averageScore !== null && (
          <span className="absolute left-1.5 top-1.5 rounded-md bg-bg/90 px-1.5 py-0.5 text-xs font-semibold text-text tabular-nums">
            ★ {media.averageScore}
          </span>
        )}
      </Poster>

      <h4
        className="mt-2 line-clamp-2 font-display text-[15px] leading-snug font-semibold text-text transition-colors group-hover:text-accent"
        title={title}
      >
        {title}
      </h4>

      {meta && <p className="mt-0.5 text-xs text-muted tabular-nums">{meta}</p>}

      {chip && (
        <div className="mt-auto pt-2">
          <span
            className={`inline-flex items-center rounded-lg border px-2 py-0.5 text-xs font-semibold ${LIST_CHIP_TONE[chip.tone]}`}
          >
            {chip.label}
          </span>
        </div>
      )}
    </a>
  );
}
