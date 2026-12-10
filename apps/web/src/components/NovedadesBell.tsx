import { anilistImage } from '@anime-tracker/core';
import { useIsFetching, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { animeHref } from '../hashRoute.ts';
import {
  NOVEDADES_CHECK_INTERVAL_MS,
  countUnreadNovedades,
  formatNovedadTime,
  markAllNovedadesRead,
  readNovedadesState,
  syncNovedades,
  writeNovedadesState,
  type NovedadItem,
  type NovedadesState,
} from '../novedades.ts';
import { useSession } from '../session.tsx';
import { useRateLimitPause } from '../useRateLimitPause.ts';
import RateLimitNotice from './RateLimitNotice.tsx';
import Button from './ui/Button.tsx';
import Icon from './ui/Icon.tsx';

function useIsMobile(): boolean {
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(max-width: 767px)').matches
      : false,
  );
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = () => setIsMobile(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return isMobile;
}

export default function NovedadesBell({
  onOpenCalendar,
  now,
}: {
  onOpenCalendar: () => void;
  now?: Date;
}) {
  const { token, viewer } = useSession();
  const queryClient = useQueryClient();
  const { seconds } = useRateLimitPause();
  const watchingFetching = useIsFetching({ queryKey: ['watching', viewer.id] });
  const calendarFetching = useIsFetching({ queryKey: ['calendar', viewer.id] });

  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [manualError, setManualError] = useState<string | null>(null);
  const [highlightedIds, setHighlightedIds] = useState<Set<string>>(() => new Set());

  const containerRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const openRef = useRef(open);
  openRef.current = open;
  const manualAbortRef = useRef<AbortController | null>(null);
  const isMobile = useIsMobile();
  const panelId = useId();
  const headingId = useId();
  const queryKey = useMemo(() => ['novedades', viewer.id] as const, [viewer.id]);

  // Cede un tick al montar para que Viendo o Calendario inicien su carga primero y se reutilice su caché
  useEffect(() => {
    const id = setTimeout(() => setReady(true), 0);
    return () => {
      clearTimeout(id);
      manualAbortRef.current?.abort();
      manualAbortRef.current = null;
    };
  }, []);

  const getNow = useCallback(() => (now ? now.getTime() : Date.now()), [now]);

  const query = useQuery<NovedadesState>({
    queryKey,
    queryFn: async ({ signal }) => {
      const res = await syncNovedades(viewer.id, token, queryClient, { signal, now: getNow() });
      return res.state;
    },
    initialData: () => readNovedadesState(viewer.id, getNow()),
    initialDataUpdatedAt: () => readNovedadesState(viewer.id, getNow()).lastRunAt ?? 0,
    enabled: ready && watchingFetching === 0 && calendarFetching === 0 && seconds === 0,
    staleTime: NOVEDADES_CHECK_INTERVAL_MS,
    refetchOnWindowFocus: false,
    retry: false,
  });

  const state = query.data;
  const items = state.items;
  const unreadCount = countUnreadNovedades(items);

  const closeTray = useCallback((restoreFocus = false) => {
    setOpen(false);
    setHighlightedIds(new Set());
    if (restoreFocus) buttonRef.current?.focus();
  }, []);

  const openTray = useCallback(() => {
    const unreadIds = new Set(items.filter((i) => i.unread).map((i) => i.id));
    setHighlightedIds(unreadIds);
    setOpen(true);

    if (unreadIds.size > 0) {
      const updated = markAllNovedadesRead(state);
      writeNovedadesState(viewer.id, updated);
      queryClient.setQueryData(queryKey, updated);
    }
  }, [items, state, viewer.id, queryClient, queryKey]);

  const toggleTray = () => {
    if (open) closeTray();
    else openTray();
  };

  const handleManualRefresh = async () => {
    if (refreshing || seconds > 0) return;
    manualAbortRef.current?.abort();
    const controller = new AbortController();
    manualAbortRef.current = controller;
    setRefreshing(true);
    setManualError(null);
    try {
      const res = await syncNovedades(viewer.id, token, queryClient, {
        force: true,
        now: getNow(),
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      const newlyUnread = new Set(res.state.items.filter((i) => i.unread).map((i) => i.id));
      const isOpenNow = openRef.current;
      const finalState = isOpenNow && newlyUnread.size > 0 ? markAllNovedadesRead(res.state) : res.state;
      if (isOpenNow && newlyUnread.size > 0) {
        setHighlightedIds((prev) => new Set([...prev, ...newlyUnread]));
        writeNovedadesState(viewer.id, finalState);
      }
      queryClient.setQueryData(queryKey, finalState);
    } catch (err) {
      if (controller.signal.aborted) return;
      setManualError(err instanceof Error ? err.message : 'No se pudieron revisar las novedades.');
    } finally {
      if (manualAbortRef.current === controller) manualAbortRef.current = null;
      if (!controller.signal.aborted) setRefreshing(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (containerRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      closeTray();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeTray(true);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, closeTray]);

  useEffect(() => {
    if (!open || !isMobile) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open, isMobile]);

  const bellLabel =
    unreadCount > 0
      ? `Novedades, ${unreadCount === 1 ? '1 sin leer' : `${unreadCount} sin leer`}`
      : 'Novedades';

  const displayCount = unreadCount > 99 ? '99+' : String(unreadCount);
  const isBusy = refreshing || (query.isFetching && items.length === 0);
  const errorMsg = manualError ?? (query.isError ? (query.error instanceof Error ? query.error.message : 'Error al consultar AniList.') : null);
  const showBurstBanner =
    state.burstSummary !== null &&
    items.length > 3 &&
    highlightedIds.size > 3;

  const tray = open ? (
    <>
      {isMobile && (
        <div
          aria-hidden="true"
          onClick={() => closeTray()}
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-[1px]"
        />
      )}

      <section
        ref={panelRef}
        id={panelId}
        role="dialog"
        aria-labelledby={headingId}
        data-testid="novedades-panel"
        className={
          isMobile
            ? 'fixed inset-x-0 bottom-0 z-50 flex max-h-[82dvh] flex-col overflow-hidden rounded-t-3xl border-t border-line bg-surface shadow-2xl shadow-black/70 pb-[env(safe-area-inset-bottom)]'
            : 'absolute top-full right-0 z-40 mt-2 flex max-h-[75vh] w-96 flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl shadow-black/70'
        }
      >
        {isMobile && <div aria-hidden="true" className="mx-auto mt-2 h-1 w-10 rounded-full bg-line" />}

        <header className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
          <div className="flex items-center gap-2">
            <h2 id={headingId} className="font-display text-base font-semibold text-text">
              Novedades
            </h2>
            {highlightedIds.size > 0 && (
              <span className="rounded-full bg-accent/15 px-2 py-0.5 text-[11px] font-semibold text-accent tabular-nums">
                {highlightedIds.size === 1 ? '1 nueva' : `${highlightedIds.size} nuevas`}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={refreshing || seconds > 0}
              onClick={handleManualRefresh}
              aria-label="Actualizar novedades"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold text-muted transition hover:bg-surface-2 hover:text-text disabled:cursor-wait disabled:opacity-60"
            >
              <Icon name="refresh" className={`size-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span className="tabular-nums">{seconds > 0 ? `${seconds} s` : 'Actualizar'}</span>
            </button>

            <button
              type="button"
              aria-label="Cerrar novedades"
              onClick={() => closeTray(true)}
              className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl text-muted transition hover:bg-surface-2 hover:text-text md:min-h-9 md:min-w-9"
            >
              <Icon name="close" className="size-4" />
            </button>
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 space-y-2.5">
          <RateLimitNotice />

          {showBurstBanner && state.burstSummary && (
            <div className="rounded-xl border border-accent/30 bg-accent/10 px-3 py-2 text-xs">
              <p className="font-semibold text-text">{state.burstSummary.title}</p>
              <p className="mt-0.5 text-muted">{state.burstSummary.message}</p>
            </div>
          )}

          {errorMsg && (
            <div role="alert" className="rounded-xl border border-line bg-surface-2 p-3 text-xs">
              <p className="font-medium text-text">No se pudieron actualizar las novedades.</p>
              <p className="mt-0.5 text-muted">{errorMsg}</p>
              <Button
                variant="ghost"
                className="mt-2 min-h-9 px-3 text-xs tabular-nums"
                disabled={refreshing || seconds > 0}
                onClick={handleManualRefresh}
              >
                {seconds > 0 ? `Reintentando en ${seconds} s` : 'Reintentar'}
              </Button>
            </div>
          )}

          {isBusy ? (
            <div role="status" className="space-y-2.5">
              <p className="sr-only">Buscando episodios nuevos…</p>
              {Array.from({ length: 3 }, (_, i) => (
                <div key={i} className="flex items-center gap-3 rounded-xl border border-line bg-bg/50 p-2.5">
                  <div className="aspect-[2/3] w-11 shrink-0 animate-pulse rounded-lg bg-surface-2" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3.5 w-4/5 animate-pulse rounded bg-surface-2" />
                    <div className="h-3 w-1/2 animate-pulse rounded bg-surface-2" />
                  </div>
                </div>
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center px-4 py-8 text-center">
              <span className="grid size-11 place-items-center rounded-2xl bg-surface-2 text-muted">
                <Icon name="bell" className="size-5" />
              </span>
              <p className="mt-3 font-display text-sm font-semibold text-text">Sin novedades recientes</p>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                Cuando salga un episodio nuevo de lo que estás viendo en AniList aparece acá.
              </p>
              <Button
                variant="ghost"
                className="mt-4 min-h-10 px-4 text-xs"
                onClick={() => {
                  closeTray();
                  onOpenCalendar();
                }}
              >
                Ver calendario
              </Button>
            </div>
          ) : (
            <ul className="space-y-2">
              {items.map((item) => (
                <li key={item.id}>
                  <NovedadRow
                    item={item}
                    isNew={highlightedIds.has(item.id)}
                    nowMs={getNow()}
                    onSelect={() => closeTray()}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </>
  ) : null;

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-label={bellLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={toggleTray}
        className={`relative inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl transition ${
          open ? 'bg-surface-2 text-text' : 'text-muted hover:bg-surface-2 hover:text-text'
        }`}
      >
        <Icon name="bell" className={`size-5 ${unreadCount > 0 ? 'text-text' : ''}`} />
        {unreadCount > 0 && (
          <span
            data-testid="novedades-badge"
            aria-hidden="true"
            className="absolute top-1.5 right-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-accent px-1 text-[10px] leading-none font-bold text-white tabular-nums shadow-sm"
          >
            {displayCount}
          </span>
        )}
      </button>

      {tray && (isMobile ? createPortal(tray, document.body) : tray)}
    </div>
  );
}

function NovedadRow({
  item,
  isNew,
  nowMs,
  onSelect,
}: {
  item: NovedadItem;
  isNew: boolean;
  nowMs: number;
  onSelect: () => void;
}) {
  const [coverFailed, setCoverFailed] = useState(false);
  const cover = coverFailed ? null : anilistImage(item.cover);
  const timeText =
    item.kind === 'secuela' && item.dateLabel
      ? item.dateLabel
      : formatNovedadTime(item.createdAt, nowMs);

  return (
    <a
      href={animeHref(item.animeId)}
      onClick={onSelect}
      data-novedad-kind={item.kind}
      data-novedad-new={isNew ? 'true' : 'false'}
      className={`group flex items-start gap-3 rounded-xl border p-2.5 transition ${
        isNew
          ? 'border-accent/35 bg-accent/5 hover:border-accent/60 hover:bg-accent/10'
          : 'border-line bg-bg/50 hover:border-surface-3 hover:bg-surface-2/60'
      }`}
    >
      <div className="relative aspect-[2/3] w-11 shrink-0 overflow-hidden rounded-lg border border-line bg-surface-2">
        {cover ? (
          <img
            src={cover}
            alt=""
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setCoverFailed(true)}
            className="h-full w-full object-cover"
          />
        ) : (
          <Icon name="watching" className="absolute inset-0 m-auto size-4 text-muted" />
        )}
      </div>

      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex items-center gap-1.5">
          {isNew && (
            <span
              aria-label="Nueva"
              className="size-2 shrink-0 rounded-full bg-accent"
            />
          )}
          {item.kind === 'secuela' && (
            <span className="rounded bg-accent-2/20 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-accent-2 uppercase">
              {item.relationLabel ?? 'Secuela'}
            </span>
          )}
          <span className="ml-auto shrink-0 text-[11px] text-muted tabular-nums">{timeText}</span>
        </div>

        <p className="font-display text-sm leading-snug font-semibold text-text line-clamp-2 group-hover:text-accent">
          {item.kind === 'secuela' && item.titleEm ? (
            <>
              {item.titleBefore}
              <em className="italic">{item.titleEm}</em>
              {item.titleAfter}
            </>
          ) : (
            item.title
          )}
        </p>

        <p className="text-xs text-muted line-clamp-1">{item.subtitle}</p>
      </div>
    </a>
  );
}
