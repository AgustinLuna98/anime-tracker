import { anilistImage, displayTitle, type AiringItem, type ListEntryState } from '@anime-tracker/core';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  computeHoverCardPosition,
  listProgressSummary,
  synopsisPlainText,
  type HoverCardRect,
} from '../calendar.ts';
import { formatLabel } from '../discover.ts';
import Icon from './ui/Icon.tsx';

const PROGRESS_TONE = {
  accent: 'border-accent/40 bg-accent/10 text-accent',
  warning: 'border-warning/40 bg-warning/10 text-warning',
  success: 'border-success/40 bg-success/10 text-success',
  muted: 'border-line bg-surface-2 text-muted',
} as const;

const CARD_WIDTH = 340;
const INITIAL_HEIGHT = 260;

export default function CalendarHoverCard({
  id,
  item,
  entry,
  anchorRect,
  onPointerEnter,
  onPointerLeave,
}: {
  id: string;
  item: AiringItem;
  entry: ListEntryState | null;
  anchorRect: HoverCardRect;
  onPointerEnter?: () => void;
  onPointerLeave?: () => void;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [coverFailed, setCoverFailed] = useState(false);

  useEffect(() => {
    setCoverFailed(false);
  }, [item.id, item.media.coverImage?.large]);

  const [pos, setPos] = useState(() =>
    computeHoverCardPosition(
      anchorRect,
      {
        width: typeof window !== 'undefined' ? window.innerWidth : 1280,
        height: typeof window !== 'undefined' ? window.innerHeight : 800,
      },
      { width: CARD_WIDTH, height: INITIAL_HEIGHT },
    ),
  );

  useLayoutEffect(() => {
    const el = cardRef.current;
    const width = el?.offsetWidth || CARD_WIDTH;
    const height = el?.offsetHeight || INITIAL_HEIGHT;
    setPos(
      computeHoverCardPosition(
        anchorRect,
        { width: window.innerWidth, height: window.innerHeight },
        { width, height },
      ),
    );
  }, [anchorRect, item.id]);

  const title = displayTitle(item.media);
  const nativeTitle = item.media.title.native?.trim() || null;
  const cover = coverFailed ? null : anilistImage(item.media.coverImage?.large);
  const format = formatLabel(item.media.format);
  const studio = item.media.studios?.[0] ?? null;
  const genres = (item.media.genres ?? []).slice(0, 4);
  const episodesTotal = item.media.episodes;
  const score = item.media.averageScore;
  const synopsis = synopsisPlainText(item.media.synopsis);
  const progress = listProgressSummary(entry);

  const metaParts: string[] = [];
  if (format) metaParts.push(format);
  if (typeof episodesTotal === 'number' && episodesTotal > 0) metaParts.push(`${episodesTotal} eps`);
  if (studio) metaParts.push(studio);

  const card = (
    <div
      ref={cardRef}
      id={id}
      role="tooltip"
      data-testid="calendar-hover-card"
      data-side={pos.side}
      style={{ top: pos.top, left: pos.left, width: CARD_WIDTH }}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      onMouseEnter={onPointerEnter}
      onMouseLeave={onPointerLeave}
      className="fixed z-40 overflow-hidden rounded-2xl border border-surface-3 bg-surface/98 p-3.5 shadow-2xl shadow-black/70 backdrop-blur-md"
    >
      <div className="flex gap-3">
        <div className="relative aspect-[2/3] w-24 shrink-0 overflow-hidden rounded-lg border border-line bg-surface-2">
          {cover ? (
            <img
              src={cover}
              alt=""
              decoding="async"
              referrerPolicy="no-referrer"
              onError={() => setCoverFailed(true)}
              className="h-full w-full object-cover"
            />
          ) : (
            <Icon name="watching" className="absolute inset-0 m-auto size-6 text-muted" />
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-1.5">
          <div>
            <p className="font-display text-sm leading-snug font-semibold text-text line-clamp-2">{title}</p>
            {nativeTitle && nativeTitle !== title && (
              <p className="mt-0.5 truncate text-[11px] text-muted">{nativeTitle}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
            {typeof score === 'number' && score > 0 && (
              <span className="inline-flex items-center gap-1 font-semibold text-warning tabular-nums">
                <Icon name="star" filled className="size-3.5" />
                {score}%
              </span>
            )}
            {metaParts.map((part) => (
              <span key={part} className="truncate">
                {part}
              </span>
            ))}
          </div>

          {genres.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-0.5">
              {genres.map((genre) => (
                <span
                  key={genre}
                  className="rounded-md border border-line bg-surface-2 px-1.5 py-0.5 text-[10px] font-medium text-muted"
                >
                  {genre}
                </span>
              ))}
            </div>
          )}

          {progress && (
            <div
              className={`mt-1.5 inline-flex flex-wrap items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-semibold ${PROGRESS_TONE[progress.tone]}`}
            >
              <span>{progress.statusLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{progress.progressText}</span>
            </div>
          )}
        </div>
      </div>

      {synopsis && (
        <p className="mt-3 border-t border-line pt-2.5 text-xs leading-relaxed text-muted line-clamp-4">
          {synopsis}
        </p>
      )}
    </div>
  );

  return createPortal(card, document.body);
}
