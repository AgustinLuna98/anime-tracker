import {
  displayTitle,
  fetchWatching,
  groupScheduleByDay,
  localDateKey,
  weekRange,
  type AiringItem,
  type MediaListStatus,
} from '@anime-tracker/core';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import {
  CALENDAR_TZ,
  FOLLOWING_STALE_MS,
  SEASON_CACHE_TTL_MS,
  formatDayLabel,
  formatWeekRangeLabel,
  japanAiringText,
  listBadgeFor,
  loadFollowingWeek,
  loadSeasonWeek,
  pickStreamingLink,
  type CalendarScope,
} from '../calendar.ts';
import { plural } from '../format.ts';
import { animeHref } from '../hashRoute.ts';
import { providerLink } from '../providerLink.ts';
import { useSession } from '../session.tsx';
import { useRateLimitPause } from '../useRateLimitPause.ts';
import RateLimitNotice from './RateLimitNotice.tsx';
import Button from './ui/Button.tsx';
import EmptyState from './ui/EmptyState.tsx';
import Icon from './ui/Icon.tsx';

const BADGE_TONE = {
  accent: 'border-accent/40 bg-bg text-accent',
  warning: 'border-warning/40 bg-bg text-warning',
  success: 'border-success/40 bg-bg text-success',
  muted: 'border-line bg-bg text-muted',
} as const;

export default function Calendar({ now }: { now?: Date }) {
  const { token, viewer } = useSession();
  const { seconds } = useRateLimitPause();
  const [mountedAt] = useState(() => new Date());
  const anchor = now ?? mountedAt;

  const [scope, setScope] = useState<CalendarScope>('following');
  const [offsetWeeks, setOffsetWeeks] = useState(0);
  const [selectedDay, setSelectedDay] = useState<string | 'all' | null>(null);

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
    const map = new Map<number, MediaListStatus>();
    for (const e of watching.data ?? []) map.set(e.mediaId, e.status);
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
  const isLoading = scope === 'following' ? watching.isPending || (followingIds.length > 0 && followingQuery.isPending) : seasonQuery.isPending;
  const activeError = scope === 'following' ? (watching.error ?? followingQuery.error) : seasonQuery.error;
  const hasError = scope === 'following' ? watching.isError || followingQuery.isError : seasonQuery.isError;

  const groupedDays = useMemo(
    () => groupScheduleByDay(activeQuery.data?.items ?? [], CALENDAR_TZ, week.days),
    [activeQuery.data?.items, week.days],
  );

  const totalEpisodes = activeQuery.data?.items.length ?? 0;

  const activeDay: string | 'all' =
    selectedDay === 'all'
      ? 'all'
      : selectedDay && week.days.includes(selectedDay)
        ? selectedDay
        : week.days.includes(todayKey)
          ? todayKey
          : (week.days[0] ?? '');

  const shiftWeek = (delta: number) => {
    setOffsetWeeks((w) => w + delta);
    setSelectedDay((prev) => (prev === 'all' ? 'all' : null));
  };

  const jumpToCurrentWeek = () => {
    setOffsetWeeks(0);
    setSelectedDay(todayKey);
  };

  const retry = () => {
    if (scope === 'following' && watching.isError) void watching.refetch();
    else void activeQuery.refetch();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="group"
          aria-label="Qué estrenos mostrar"
          className="grid grid-cols-[minmax(0,0.84fr)_minmax(0,1.16fr)] rounded-xl border border-line bg-surface p-1 sm:inline-flex"
        >
          {(
            [
              ['following', 'Lo que sigo'],
              ['season', 'Toda la temporada'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={scope === value}
              onClick={() => setScope(value)}
              className={`min-h-11 whitespace-nowrap rounded-lg px-2.5 text-[13px] font-semibold transition sm:px-3.5 sm:text-sm ${
                scope === value ? 'bg-accent-gradient text-white' : 'text-muted hover:text-text'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between gap-2 sm:justify-end">
          {offsetWeeks !== 0 && (
            <Button onClick={jumpToCurrentWeek} className="px-3">
              Hoy
            </Button>
          )}
          <div
            role="group"
            aria-label="Navegación por semana"
            className="inline-flex flex-1 items-center justify-between rounded-xl border border-line bg-surface p-1 sm:flex-initial"
          >
            <button
              type="button"
              aria-label="Semana anterior"
              onClick={() => shiftWeek(-1)}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-muted transition hover:bg-surface-2 hover:text-text"
            >
              <Icon name="left" className="size-4" />
            </button>
            <span className="px-2 text-center text-sm font-semibold text-text tabular-nums">
              {formatWeekRangeLabel(week.days)}
            </span>
            <button
              type="button"
              aria-label="Semana siguiente"
              onClick={() => shiftWeek(1)}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-muted transition hover:bg-surface-2 hover:text-text"
            >
              <Icon name="right" className="size-4" />
            </button>
          </div>
        </div>
      </div>

      <p className="text-xs text-muted">
        Hora de Argentina · Sale en Japón (en Crunchyroll puede tardar un poco más).
      </p>

      <RateLimitNotice />

      {activeQuery.data?.truncated && (
        <p role="status" className="rounded-xl border border-warning/35 bg-surface px-4 py-2.5 text-sm text-muted">
          Hay muchos estrenos esta semana; se muestran los primeros {totalEpisodes} episodios.
        </p>
      )}

      {isLoading ? (
        <CalendarSkeleton scope={scope} />
      ) : hasError ? (
        <section className="rounded-2xl border border-line bg-surface px-5 py-8 text-center">
          <p role="alert" className="text-sm text-muted">
            No se pudo cargar el calendario: {activeError?.message ?? 'Error al consultar AniList.'}
          </p>
          <div className="mt-4 flex justify-center">
            <Button variant="primary" className="px-4 tabular-nums" disabled={seconds > 0} onClick={retry}>
              {seconds > 0 ? `Reintentando en ${seconds} s` : 'Reintentar'}
            </Button>
          </div>
        </section>
      ) : scope === 'following' && followingIds.length === 0 ? (
        <EmptyState icon="calendar" title="Todavía no estás siguiendo animes">
          <p>Cuando agregues series a Siguiendo vas a ver acá cuándo sale cada episodio.</p>
          <div className="mt-5 flex justify-center">
            <Button variant="primary" onClick={() => setScope('season')}>
              Ver toda la temporada
            </Button>
          </div>
        </EmptyState>
      ) : totalEpisodes === 0 ? (
        <EmptyState
          icon="calendar"
          title={
            scope === 'following'
              ? 'No hay estrenos de tu lista esta semana'
              : 'No hay estrenos cargados para esta semana'
          }
        >
          <p>
            {scope === 'following'
              ? 'Ninguno de los animes que seguís tiene episodios programados entre lunes y domingo.'
              : 'AniList no informó emisiones para estas fechas.'}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            {scope === 'following' && (
              <Button variant="primary" onClick={() => setScope('season')}>
                Ver toda la temporada
              </Button>
            )}
            {offsetWeeks !== 0 && (
              <Button onClick={jumpToCurrentWeek}>Volver a esta semana</Button>
            )}
          </div>
        </EmptyState>
      ) : (
        <>
          <div
            role="group"
            aria-label="Días de la semana"
            className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:hidden"
          >
            {groupedDays.map((day) => {
              const label = formatDayLabel(day.date, day.weekday);
              const isToday = day.date === todayKey;
              const isSelected = activeDay === day.date;
              return (
                <button
                  key={day.date}
                  type="button"
                  aria-pressed={isSelected}
                  aria-label={`${label.heading}${isToday ? ' (Hoy)' : ''}, ${day.items.length === 0 ? 'sin estrenos' : plural(day.items.length, 'estreno')}`}
                  onClick={() => setSelectedDay(day.date)}
                  className={`flex min-h-12 min-w-[3.4rem] shrink-0 flex-col items-center justify-center rounded-xl border px-2 py-1.5 transition ${
                    isSelected
                      ? 'border-transparent bg-accent-gradient text-white'
                      : isToday
                        ? 'border-accent/60 bg-surface text-text'
                        : 'border-line bg-surface text-muted hover:bg-surface-2 hover:text-text'
                  }`}
                >
                  <span className="text-[11px] font-medium">{label.shortDay}</span>
                  <span className="font-display text-sm font-semibold tabular-nums">{label.dayNum}</span>
                  <span
                    className={`mt-0.5 text-[10px] font-semibold tabular-nums ${
                      isSelected ? 'text-white/90' : day.items.length > 0 ? 'text-accent' : 'text-muted/60'
                    }`}
                  >
                    {day.items.length > 0 ? day.items.length : '·'}
                  </span>
                </button>
              );
            })}
            <button
              type="button"
              aria-pressed={activeDay === 'all'}
              onClick={() => setSelectedDay('all')}
              className={`flex min-h-12 shrink-0 items-center justify-center rounded-xl border px-3 text-xs font-semibold transition ${
                activeDay === 'all'
                  ? 'border-transparent bg-accent-gradient text-white'
                  : 'border-line bg-surface text-muted hover:bg-surface-2 hover:text-text'
              }`}
            >
              Semana
            </button>
          </div>

          <div className="space-y-4 md:space-y-5">
            {groupedDays.map((day) => {
              const label = formatDayLabel(day.date, day.weekday);
              const isToday = day.date === todayKey;
              const visibleClass = activeDay === 'all' || activeDay === day.date ? 'block' : 'hidden md:block';
              const headingId = `cal-day-${day.date}`;
              const empty = day.items.length === 0;

              return (
                <section
                  key={day.date}
                  aria-labelledby={headingId}
                  data-today={isToday ? 'true' : undefined}
                  className={`${visibleClass} rounded-2xl border transition-colors ${
                    isToday
                      ? 'border-accent/55 bg-surface/70 p-3.5 sm:p-4'
                      : empty
                        ? 'border-line/70 bg-surface/35 px-4 py-3'
                        : 'border-line bg-surface/35 p-3.5 sm:p-4'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 id={headingId} className="flex items-center gap-2 font-display text-lg font-semibold">
                      <span>{label.heading}</span>
                      {isToday && (
                        <span className="rounded-md bg-accent-strong px-2 py-0.5 font-sans text-xs font-semibold text-white">
                          Hoy
                        </span>
                      )}
                    </h2>
                    <span className="text-xs font-medium text-muted tabular-nums">
                      {empty ? 'Sin estrenos' : plural(day.items.length, 'estreno')}
                    </span>
                  </div>

                  {empty ? (
                    (isToday || activeDay === day.date) && (
                      <p className={`mt-2 text-sm text-muted ${isToday ? '' : 'md:hidden'}`}>
                        No hay estrenos {scope === 'following' ? 'de tu lista ' : ''}este día.
                      </p>
                    )
                  ) : (
                    <ul className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {day.items.map((item) => (
                        <li key={item.id} className="min-w-0">
                          <CalendarEpisodeCard item={item} nowMs={anchor.getTime()} watchingMap={watchingMap} />
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

function CalendarEpisodeCard({
  item,
  nowMs,
  watchingMap,
}: {
  item: AiringItem & { localTime: string };
  nowMs: number;
  watchingMap: Map<number, MediaListStatus>;
}) {
  const title = displayTitle(item.media);
  const badge = listBadgeFor(item, watchingMap);
  const stream = pickStreamingLink(item.media.externalLinks);
  const cover = providerLink(item.media.coverImage?.large)?.href ?? null;

  return (
    <article className="flex h-full min-w-0 items-stretch gap-3 rounded-xl border border-line bg-surface p-2.5 transition-colors hover:border-surface-3">
      <a
        href={animeHref(item.media.id)}
        aria-label={`Ver ficha de ${title}`}
        className="relative aspect-[2/3] w-14 shrink-0 overflow-hidden rounded-lg border border-line bg-surface-2"
      >
        {cover ? (
          <img src={cover} alt="" loading="lazy" className="h-full w-full object-cover" />
        ) : (
          <Icon name="watching" className="absolute inset-0 m-auto size-5 text-muted" />
        )}
      </a>

      <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
            <time className="font-display text-sm font-semibold text-accent tabular-nums">{item.localTime}</time>
            <span className="font-semibold text-text tabular-nums">Ep {item.episode}</span>
            <span className="text-muted">· {japanAiringText(item.airingAt, nowMs)}</span>
          </div>
          <h3 className="mt-1 font-display text-[15px] leading-6 font-semibold text-text" title={title}>
            <a
              href={animeHref(item.media.id)}
              className="line-clamp-2 min-h-6 leading-6 transition-colors hover:text-accent"
            >
              {title}
            </a>
          </h3>
        </div>

        {(badge || stream) && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            {badge && (
              <span
                className={`inline-flex items-center rounded-lg border px-2 py-0.5 text-xs font-semibold ${BADGE_TONE[badge.tone]}`}
              >
                {badge.label}
              </span>
            )}
            {stream && (
              <a
                href={stream.url}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Ver ${title} en ${stream.site}`}
                title={`Ver en ${stream.site}`}
                className="ml-auto inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line bg-surface-2 px-3 text-xs font-semibold text-text transition hover:bg-surface-3 sm:min-h-9"
              >
                <Icon name="play" className="size-3 text-accent" />
                Ver
              </a>
            )}
          </div>
        )}
      </div>
    </article>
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
      <div aria-hidden="true" className="space-y-4">
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="rounded-2xl border border-line bg-surface/50 p-4">
            <div className="h-5 w-36 animate-pulse rounded-lg bg-surface-2" />
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 3 }, (_, j) => (
                <div key={j} className="h-24 animate-pulse rounded-xl bg-surface" />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}