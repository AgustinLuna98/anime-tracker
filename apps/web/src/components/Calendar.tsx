import {
  displayTitle,
  fetchWatching,
  groupScheduleByDay,
  localDateKey,
  weekRange,
  type AiringItem,
  type ListEntryState,
} from '@anime-tracker/core';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  CALENDAR_TZ,
  FOLLOWING_STALE_MS,
  HOVER_CLOSE_DELAY_MS,
  HOVER_OPEN_DELAY_MS,
  SEASON_CACHE_TTL_MS,
  episodeReleaseMark,
  formatDayLabel,
  formatEpisodeCode,
  formatWeekRangeLabel,
  listEntryFor,
  listProgressSummary,
  loadFollowingWeek,
  loadSeasonWeek,
  pickEpisodeThumbnail,
  type CalendarScope,
  type EpisodeThumbnail,
  type HoverCardRect,
} from '../calendar.ts';
import { animeHref } from '../hashRoute.ts';
import { useSession } from '../session.tsx';
import { useRateLimitPause } from '../useRateLimitPause.ts';
import CalendarHoverCard from './CalendarHoverCard.tsx';
import RateLimitNotice from './RateLimitNotice.tsx';
import Button from './ui/Button.tsx';
import EmptyState from './ui/EmptyState.tsx';
import Icon from './ui/Icon.tsx';

type ScheduledItem = AiringItem & { localTime: string };

interface ActiveHover {
  item: ScheduledItem;
  rect: HoverCardRect;
}

const SCOPE_LABELS: Record<CalendarScope, string> = {
  following: 'Lo que sigo',
  season: 'Toda la temporada',
};

function readRect(el: HTMLElement): HoverCardRect {
  const r = el.getBoundingClientRect();
  return { top: r.top, left: r.left, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
}

export default function Calendar({ now }: { now?: Date }) {
  const { token, viewer } = useSession();
  const { seconds } = useRateLimitPause();
  const [mountedAt] = useState(() => new Date());
  const anchor = now ?? mountedAt;

  const [scope, setScope] = useState<CalendarScope>('following');
  const [offsetWeeks, setOffsetWeeks] = useState(0);
  const [filterOpen, setFilterOpen] = useState(false);
  const [mobileDay, setMobileDay] = useState<string | null>(null);
  const [activeHover, setActiveHover] = useState<ActiveHover | null>(null);

  const filterRef = useRef<HTMLDivElement>(null);
  const openTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hoverCardId = useId();

  const todayKey = useMemo(() => localDateKey(anchor.getTime(), CALENDAR_TZ), [anchor]);
  const week = useMemo(() => weekRange(anchor, CALENDAR_TZ, offsetWeeks), [anchor, offsetWeeks]);
  const weekKey = week.days[0] ?? '';

  const watching = useQuery({
    queryKey: ['watching', viewer.id],
    queryFn: () => fetchWatching(token, viewer.id),
    refetchOnWindowFocus: false,
  });

  const followingIds = useMemo(
    () => [...new Set((watching.data ?? []).map((e) => e.mediaId))].sort((a, b) => a - b),
    [watching.data],
  );

  const watchingMap = useMemo(() => {
    const map = new Map<number, ListEntryState>();
    for (const e of watching.data ?? []) map.set(e.mediaId, { status: e.status, progress: e.progress });
    return map;
  }, [watching.data]);

  const followingQuery = useQuery({
    queryKey: ['calendar', viewer.id, 'following', weekKey, followingIds.join(',')],
    queryFn: ({ signal }) => loadFollowingWeek(followingIds, week, token, { signal }),
    enabled: scope === 'following' && !watching.isPending && !watching.isError && followingIds.length > 0,
    staleTime: FOLLOWING_STALE_MS,
    refetchOnWindowFocus: false,
  });

  const seasonQuery = useQuery({
    queryKey: ['calendar', viewer.id, 'season', weekKey],
    queryFn: ({ signal }) => loadSeasonWeek(viewer.id, week, token, { signal }),
    enabled: scope === 'season',
    staleTime: SEASON_CACHE_TTL_MS,
    gcTime: SEASON_CACHE_TTL_MS,
    refetchOnWindowFocus: false,
  });

  const activeQuery = scope === 'following' ? followingQuery : seasonQuery;
  const isLoading =
    scope === 'following'
      ? watching.isPending || (followingIds.length > 0 && followingQuery.isPending)
      : seasonQuery.isPending;
  const activeError = scope === 'following' ? (watching.error ?? followingQuery.error) : seasonQuery.error;
  const hasError = scope === 'following' ? watching.isError || followingQuery.isError : seasonQuery.isError;

  const groupedDays = useMemo(
    () => groupScheduleByDay(activeQuery.data?.items ?? [], CALENDAR_TZ, week.days),
    [activeQuery.data?.items, week.days],
  );

  const defaultMobileDay = week.days.includes(todayKey) ? todayKey : (week.days[0] ?? '');
  const activeMobileDay = mobileDay && week.days.includes(mobileDay) ? mobileDay : defaultMobileDay;
  const selectedMobileGroup = groupedDays.find((d) => d.date === activeMobileDay) ?? groupedDays[0] ?? null;

  const clearHoverTimers = useCallback(() => {
    if (openTimerRef.current !== null) {
      clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current !== null) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const dismissHover = useCallback(() => {
    clearHoverTimers();
    setActiveHover(null);
  }, [clearHoverTimers]);

  const scheduleHoverOpen = useCallback(
    (item: ScheduledItem, el: HTMLElement) => {
      clearHoverTimers();
      openTimerRef.current = setTimeout(() => {
        setActiveHover({ item, rect: readRect(el) });
      }, HOVER_OPEN_DELAY_MS);
    },
    [clearHoverTimers],
  );

  const openHoverImmediate = useCallback(
    (item: ScheduledItem, el: HTMLElement) => {
      clearHoverTimers();
      setActiveHover({ item, rect: readRect(el) });
    },
    [clearHoverTimers],
  );

  const scheduleHoverClose = useCallback(() => {
    if (openTimerRef.current !== null) {
      clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current !== null) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = setTimeout(() => {
      setActiveHover(null);
    }, HOVER_CLOSE_DELAY_MS);
  }, []);

  useEffect(() => clearHoverTimers, [clearHoverTimers]);

  useEffect(() => {
    dismissHover();
  }, [offsetWeeks, scope, dismissHover]);

  useEffect(() => {
    if (!activeHover) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismissHover();
    };
    const onScrollOrResize = () => dismissHover();
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [activeHover, dismissHover]);

  useEffect(() => {
    if (!filterOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (filterRef.current && !filterRef.current.contains(e.target as Node)) {
        setFilterOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFilterOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [filterOpen]);

  const goWeek = (delta: number) => {
    setOffsetWeeks((w) => w + delta);
    setMobileDay(null);
  };

  const goToday = () => {
    setOffsetWeeks(0);
    setMobileDay(todayKey);
  };

  const selectScope = (next: CalendarScope) => {
    setScope(next);
    setFilterOpen(false);
  };

  const activeHoverEntry = activeHover ? listEntryFor(activeHover.item, watchingMap) : null;

  return (
    <div className="space-y-5">
      {/* Barra superior: Filtro a la izquierda, aviso GMT-3 a la derecha */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div ref={filterRef} className="relative">
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={filterOpen}
            onClick={() => setFilterOpen((o) => !o)}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-line bg-surface px-3.5 py-2 text-sm font-semibold text-text transition hover:border-surface-3 hover:bg-surface-2"
          >
            <Icon name="filter" className="size-4 text-accent" />
            <span>Filtro</span>
            <span className="rounded-md bg-surface-2 px-2 py-0.5 text-xs font-medium text-muted">
              {SCOPE_LABELS[scope]}
            </span>
          </button>

          {filterOpen && (
            <div
              role="menu"
              aria-label="Filtrar calendario"
              className="absolute left-0 z-30 mt-2 w-64 rounded-2xl border border-surface-3 bg-surface p-1.5 shadow-2xl shadow-black/60"
            >
              {(['following', 'season'] as const).map((option) => {
                const active = scope === option;
                return (
                  <button
                    key={option}
                    type="button"
                    role="menuitemradio"
                    aria-checked={active}
                    onClick={() => selectScope(option)}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-sm transition ${
                      active ? 'bg-surface-2 font-semibold text-text' : 'text-muted hover:bg-surface-2/60 hover:text-text'
                    }`}
                  >
                    <div>
                      <div>{SCOPE_LABELS[option]}</div>
                      <div className="text-xs font-normal text-muted">
                        {option === 'following'
                          ? 'Solo los animes de tu lista en curso'
                          : 'Todos los estrenos de la temporada'}
                      </div>
                    </div>
                    {active && <Icon name="check" className="size-4 shrink-0 text-accent" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <p className="text-xs text-muted">Horarios en hora de Argentina (GMT-3)</p>
      </div>

      {/* Navegación semanal centrada */}
      <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3">
        <button
          type="button"
          aria-label="Semana anterior"
          onClick={() => goWeek(-1)}
          className="inline-flex size-10 items-center justify-center rounded-full border border-line bg-surface text-text transition hover:border-surface-3 hover:bg-surface-2"
        >
          <Icon name="left" className="size-4" />
        </button>

        <span
          data-testid="week-range"
          className="min-w-[10.5rem] text-center font-display text-lg font-semibold tracking-tight text-text sm:text-xl"
        >
          {formatWeekRangeLabel(week.days)}
        </span>

        <button
          type="button"
          aria-label="Semana siguiente"
          onClick={() => goWeek(1)}
          className="inline-flex size-10 items-center justify-center rounded-full border border-line bg-surface text-text transition hover:border-surface-3 hover:bg-surface-2"
        >
          <Icon name="right" className="size-4" />
        </button>

        <button
          type="button"
          onClick={goToday}
          className={`inline-flex min-h-9 items-center rounded-xl border px-3 text-xs font-semibold transition ${
            offsetWeeks === 0
              ? 'border-accent/40 bg-accent/10 text-accent hover:bg-accent/15'
              : 'border-line bg-surface text-text hover:border-surface-3 hover:bg-surface-2'
          }`}
        >
          Hoy
        </button>
      </div>

      <RateLimitNotice />

      {isLoading ? (
        <CalendarSkeleton scope={scope} />
      ) : hasError ? (
        <div role="alert" className="rounded-2xl border border-line bg-surface p-6 text-center">
          <p className="text-sm text-text">No se pudo cargar el calendario desde AniList.</p>
          {activeError instanceof Error && <p className="mt-1 text-xs text-muted">{activeError.message}</p>}
          <Button
            className="mt-4 px-4 tabular-nums disabled:cursor-wait disabled:opacity-70"
            disabled={seconds > 0}
            onClick={() => {
              if (watching.isError) watching.refetch();
              else activeQuery.refetch();
            }}
          >
            {seconds > 0 ? `Reintentando en ${seconds} s` : 'Reintentar'}
          </Button>
        </div>
      ) : scope === 'following' && followingIds.length === 0 ? (
        <EmptyState icon="calendar" title="No estás siguiendo ningún anime en emisión">
          <p className="mt-1 text-sm text-muted">
            Cuando agregues animes en curso o en pausa, sus próximos episodios aparecen acá.
          </p>
          <Button className="mt-4 px-4" onClick={() => setScope('season')}>
            Ver toda la temporada
          </Button>
        </EmptyState>
      ) : (
        <>
          {activeQuery.data?.truncated && (
            <p className="rounded-xl border border-warning/30 bg-surface px-3.5 py-2 text-xs text-warning">
              Esta semana tiene más emisiones que el límite por consulta. Se muestran las primeras{' '}
              {activeQuery.data.items.length}.
            </p>
          )}

          {/* ESCRITORIO: grilla de 7 columnas lunes a domingo */}
          <div
            data-testid="calendar-desktop-grid"
            className="hidden md:grid md:grid-cols-7 md:gap-3"
          >
            {groupedDays.map((day) => {
              const label = formatDayLabel(day.date, day.weekday);
              const isToday = day.date === todayKey;
              return (
                <section
                  key={day.date}
                  aria-label={label.heading}
                  data-today={isToday ? 'true' : undefined}
                  className="flex min-w-0 flex-col"
                >
                  <header
                    className={`mb-3 border-b-2 pb-2.5 ${
                      isToday ? 'border-accent' : 'border-line'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <h2
                        className={`font-display text-xs font-bold tracking-wider uppercase ${
                          isToday ? 'text-accent' : 'text-text'
                        }`}
                      >
                        {label.fullDay}
                      </h2>
                      {isToday && (
                        <span className="rounded-full bg-accent/15 px-1.5 py-0.5 text-[10px] font-semibold text-accent">
                          Hoy
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-muted">{label.shortDate}</p>
                  </header>

                  {day.items.length === 0 ? (
                    <p className="py-2 text-xs text-muted/80">Sin episodios</p>
                  ) : (
                    <ul className="space-y-4">
                      {day.items.map((item) => {
                        const entry = listEntryFor(item, watchingMap);
                        const isHovered = activeHover?.item.id === item.id;
                        return (
                          <li key={item.id}>
                            <DesktopEpisodeCard
                              item={item}
                              inList={entry !== null}
                              describedBy={isHovered ? hoverCardId : undefined}
                              onMouseEnter={(el) => scheduleHoverOpen(item, el)}
                              onMouseLeave={scheduleHoverClose}
                              onFocus={(el) => openHoverImmediate(item, el)}
                              onBlur={dismissHover}
                            />
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              );
            })}
          </div>

          {/* CELULAR (360 px): tira horizontal de días + tarjetas horizontales */}
          <div data-testid="calendar-mobile-view" className="space-y-4 md:hidden">
            <div
              role="tablist"
              aria-label="Días de la semana"
              className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {groupedDays.map((day) => {
                const label = formatDayLabel(day.date, day.weekday);
                const isToday = day.date === todayKey;
                const isSelected = day.date === activeMobileDay;
                return (
                  <button
                    key={day.date}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    data-today={isToday ? 'true' : undefined}
                    onClick={() => setMobileDay(day.date)}
                    className={`flex min-w-[3.4rem] shrink-0 flex-col items-center rounded-xl border px-2.5 py-2 text-center transition ${
                      isSelected
                        ? 'border-accent bg-accent/15 text-text'
                        : isToday
                          ? 'border-accent/40 bg-surface text-text'
                          : 'border-line bg-surface text-muted'
                    }`}
                  >
                    <span className="text-[11px] font-semibold uppercase">{label.shortDay}</span>
                    <span className="mt-0.5 font-display text-sm font-bold tabular-nums">{label.dayNum}</span>
                    <span
                      className={`mt-1 h-1.5 w-1.5 rounded-full ${
                        day.items.length > 0
                          ? isSelected
                            ? 'bg-accent'
                            : 'bg-accent-2'
                          : 'bg-transparent'
                      }`}
                    />
                  </button>
                );
              })}
            </div>

            {selectedMobileGroup && (
              <section
                role="tabpanel"
                aria-label={formatDayLabel(selectedMobileGroup.date, selectedMobileGroup.weekday).heading}
                className="space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-base font-semibold text-text">
                    {formatDayLabel(selectedMobileGroup.date, selectedMobileGroup.weekday).heading}
                  </h2>
                  {selectedMobileGroup.date === todayKey && (
                    <span className="rounded-full bg-accent/15 px-2 py-0.5 text-[11px] font-semibold text-accent">
                      Hoy
                    </span>
                  )}
                </div>

                {selectedMobileGroup.items.length === 0 ? (
                  <p className="rounded-xl border border-line bg-surface/60 px-4 py-6 text-center text-sm text-muted">
                    Sin episodios
                  </p>
                ) : (
                  <ul className="space-y-2.5">
                    {selectedMobileGroup.items.map((item) => (
                      <li key={item.id}>
                        <MobileEpisodeCard item={item} entry={listEntryFor(item, watchingMap)} />
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}
          </div>
        </>
      )}

      {activeHover && (
        <CalendarHoverCard
          id={hoverCardId}
          item={activeHover.item}
          entry={activeHoverEntry}
          anchorRect={activeHover.rect}
        />
      )}
    </div>
  );
}

function EpisodeThumbnailBox({
  thumb,
  className,
}: {
  thumb: EpisodeThumbnail | null;
  className: string;
}) {
  return (
    <div className={`relative aspect-video overflow-hidden rounded-lg border border-line bg-surface-2 ${className}`}>
      {thumb ? (
        thumb.kind === 'cover' ? (
          <>
            <img
              src={thumb.src}
              alt=""
              aria-hidden="true"
              loading="lazy"
              className="absolute inset-0 h-full w-full scale-110 object-cover blur-md brightness-50"
            />
            <img
              src={thumb.src}
              alt=""
              loading="lazy"
              className="relative z-10 mx-auto h-full w-auto object-contain"
            />
          </>
        ) : (
          <img
            src={thumb.src}
            alt=""
            loading="lazy"
            className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
          />
        )
      ) : (
        <Icon name="watching" className="absolute inset-0 m-auto size-6 text-muted" />
      )}
    </div>
  );
}

function DesktopEpisodeCard({
  item,
  inList,
  describedBy,
  onMouseEnter,
  onMouseLeave,
  onFocus,
  onBlur,
}: {
  item: ScheduledItem;
  inList: boolean;
  describedBy?: string;
  onMouseEnter: (el: HTMLElement) => void;
  onMouseLeave: () => void;
  onFocus: (el: HTMLElement) => void;
  onBlur: () => void;
}) {
  const title = displayTitle(item.media);
  const thumb = pickEpisodeThumbnail(item);
  const mark = episodeReleaseMark(item);
  const epCode = formatEpisodeCode(item);

  return (
    <a
      href={animeHref(item.media.id)}
      aria-describedby={describedBy}
      onMouseEnter={(e) => onMouseEnter(e.currentTarget)}
      onMouseLeave={onMouseLeave}
      onFocus={(e) => onFocus(e.currentTarget)}
      onBlur={onBlur}
      className="group block rounded-xl p-1 -m-1 transition hover:bg-surface/70 focus-visible:bg-surface/70"
    >
      <div className="relative">
        {mark && (
          <span
            className={`mb-1.5 inline-block rounded px-1.5 py-0.5 text-[10px] font-bold tracking-wider uppercase ${
              mark.kind === 'premiere'
                ? 'bg-accent text-white'
                : 'bg-accent-2 text-white'
            }`}
          >
            {mark.label}
          </span>
        )}
        <EpisodeThumbnailBox thumb={thumb} className="w-full" />
      </div>

      <div className="mt-2 space-y-1">
        <time className="block font-display text-xs font-semibold text-accent tabular-nums">
          {item.localTime}
        </time>

        <h3
          className="line-clamp-2 min-h-6 font-display text-sm leading-5 font-semibold text-text transition-colors group-hover:text-accent"
          title={title}
        >
          {title}
        </h3>

        <div className="flex items-center justify-between gap-2 pt-0.5">
          <span className="truncate text-xs text-muted tabular-nums">{epCode}</span>
          <span
            aria-label={inList ? 'En tu lista' : 'No está en tu lista'}
            title={inList ? 'En tu lista' : 'No está en tu lista'}
            data-bookmarked={inList ? 'true' : 'false'}
            className={`shrink-0 ${inList ? 'text-accent' : 'text-muted/70'}`}
          >
            <Icon name="bookmark" filled={inList} className="size-4" />
          </span>
        </div>
      </div>
    </a>
  );
}

function MobileEpisodeCard({
  item,
  entry,
}: {
  item: ScheduledItem;
  entry: ListEntryState | null;
}) {
  const title = displayTitle(item.media);
  const thumb = pickEpisodeThumbnail(item);
  const mark = episodeReleaseMark(item);
  const epCode = formatEpisodeCode(item);
  const inList = entry !== null;
  const progress = listProgressSummary(entry);

  return (
    <a
      href={animeHref(item.media.id)}
      className="group flex items-stretch gap-3 rounded-xl border border-line bg-surface p-2.5 transition active:bg-surface-2"
    >
      <div className="relative w-32 shrink-0 self-center">
        <EpisodeThumbnailBox thumb={thumb} className="w-full" />
        {mark && (
          <span
            className={`absolute top-1.5 left-1.5 z-20 rounded px-1.5 py-0.5 text-[10px] font-bold tracking-wider uppercase shadow ${
              mark.kind === 'premiere'
                ? 'bg-accent text-white'
                : 'bg-accent-2 text-white'
            }`}
          >
            {mark.label}
          </span>
        )}
      </div>

      <div className="flex min-w-0 flex-1 flex-col justify-between gap-1">
        <div className="flex items-center justify-between gap-2">
          <time className="font-display text-xs font-semibold text-accent tabular-nums">
            {item.localTime}
          </time>
          <span
            aria-label={inList ? 'En tu lista' : 'No está en tu lista'}
            data-bookmarked={inList ? 'true' : 'false'}
            className={`shrink-0 ${inList ? 'text-accent' : 'text-muted/70'}`}
          >
            <Icon name="bookmark" filled={inList} className="size-4" />
          </span>
        </div>

        <h3 className="line-clamp-2 min-h-6 font-display text-sm leading-6 font-semibold text-text">
          {title}
        </h3>

        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted">
          <span className="tabular-nums">{epCode}</span>
          {progress && (
            <span className="truncate text-[11px] text-accent/90">· {progress.progressText}</span>
          )}
        </div>
      </div>
    </a>
  );
}

function CalendarSkeleton({ scope }: { scope: CalendarScope }) {
  return (
    <div role="status" className="space-y-4">
      <p className="text-sm text-muted">
        {scope === 'following'
          ? 'Cargando los estrenos de tu lista…'
          : 'Cargando toda la temporada… puede tardar unos segundos.'}
      </p>

      {/* Esqueleto escritorio: 7 columnas */}
      <div aria-hidden="true" className="hidden md:grid md:grid-cols-7 md:gap-3">
        {Array.from({ length: 7 }, (_, col) => (
          <div key={col} className="space-y-3">
            <div className="border-b-2 border-line pb-2.5">
              <div className="h-3.5 w-16 animate-pulse rounded bg-surface-2" />
              <div className="mt-1.5 h-3 w-10 animate-pulse rounded bg-surface" />
            </div>
            {Array.from({ length: col % 2 === 0 ? 3 : 2 }, (_, row) => (
              <div key={row} className="space-y-2">
                <div className="aspect-video w-full animate-pulse rounded-lg bg-surface-2" />
                <div className="h-3 w-12 animate-pulse rounded bg-surface-2" />
                <div className="h-4 w-full animate-pulse rounded bg-surface" />
                <div className="h-3 w-16 animate-pulse rounded bg-surface" />
              </div>
            ))}
          </div>
        ))}
      </div>

      {/* Esqueleto móvil: tira de días + tarjetas horizontales */}
      <div aria-hidden="true" className="space-y-3 md:hidden">
        <div className="flex gap-1.5 overflow-hidden">
          {Array.from({ length: 7 }, (_, i) => (
            <div key={i} className="h-14 w-13 shrink-0 animate-pulse rounded-xl bg-surface-2" />
          ))}
        </div>
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="flex gap-3 rounded-xl border border-line bg-surface p-2.5">
            <div className="aspect-video w-32 shrink-0 animate-pulse rounded-lg bg-surface-2" />
            <div className="flex-1 space-y-2 py-1">
              <div className="h-3 w-12 animate-pulse rounded bg-surface-2" />
              <div className="h-4 w-4/5 animate-pulse rounded bg-surface-2" />
              <div className="h-3 w-20 animate-pulse rounded bg-surface-2" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
