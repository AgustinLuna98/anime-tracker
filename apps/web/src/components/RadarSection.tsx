import {
  anilistImage,
  hiddenRadarItems,
  radarFormatLabel,
  radarGroups,
  radarRelationText,
  radarStatusLabel,
  type RadarItem,
} from '@anime-tracker/core';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { plural } from '../format.ts';
import { animeHref } from '../hashRoute.ts';
import { hideInRadar, planFromRadar, runRadarScan, unhideInRadar } from '../radar.ts';
import { useSession } from '../session.tsx';
import { useRadarCache } from '../useRadar.ts';
import { useRateLimitPause } from '../useRateLimitPause.ts';
import RadarCard from './RadarCard.tsx';
import RecRow from './RecRow.tsx';
import Button from './ui/Button.tsx';
import Icon from './ui/Icon.tsx';
import Poster from './ui/Poster.tsx';

const UNDO_TIMEOUT_MS = 10_000;

export default function RadarSection({ now }: { now?: Date }) {
  const { token, viewer } = useSession();
  const queryClient = useQueryClient();
  const { seconds } = useRateLimitPause();
  const cache = useRadarCache(viewer.id);

  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [showHidden, setShowHidden] = useState(false);
  const [undoItem, setUndoItem] = useState<RadarItem | null>(null);
  const refreshAbortRef = useRef<AbortController | null>(null);
  const hiddenListId = useId();

  useEffect(() => {
    return () => {
      refreshAbortRef.current?.abort();
      refreshAbortRef.current = null;
    };
  }, []);

  const nowMs = now ? now.getTime() : Date.now();
  const { active, missing } = useMemo(() => radarGroups(cache.items, cache.ocultos), [cache.items, cache.ocultos]);
  const hidden = useMemo(() => hiddenRadarItems(cache), [cache]);
  const visibleCount = active.length + missing.length;

  useEffect(() => {
    if (!undoItem) return;
    const timer = setTimeout(() => setUndoItem(null), UNDO_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [undoItem]);

  useEffect(() => {
    if (hidden.length === 0 && showHidden) setShowHidden(false);
  }, [hidden.length, showHidden]);

  const handleRefresh = async () => {
    if (scanning || seconds > 0) return;
    refreshAbortRef.current?.abort();
    const controller = new AbortController();
    refreshAbortRef.current = controller;
    setScanning(true);
    setScanError(null);
    try {
      await runRadarScan(viewer.id, token, queryClient, { force: true, now: nowMs, signal: controller.signal });
    } catch (err) {
      if (controller.signal.aborted) return;
      setScanError(err instanceof Error ? err.message : 'No se pudo revisar el radar de secuelas.');
    } finally {
      if (refreshAbortRef.current === controller) refreshAbortRef.current = null;
      if (!controller.signal.aborted) setScanning(false);
    }
  };

  const handlePlan = async (item: RadarItem) => {
    await planFromRadar(token, viewer.id, item.id, queryClient, nowMs);
    if (undoItem?.id === item.id) setUndoItem(null);
  };

  const handleHide = (item: RadarItem) => {
    hideInRadar(queryClient, viewer.id, item.id);
    setUndoItem(item);
  };

  const handleUnhide = (mediaId: number) => {
    unhideInRadar(queryClient, viewer.id, mediaId);
    if (undoItem?.id === mediaId) setUndoItem(null);
  };

  // Spec §1.4: la sección "Vuelven" se oculta si está vacía (y no hay ocultas ni escaneo/error activo).
  if (visibleCount === 0 && hidden.length === 0 && !scanning && !scanError && !undoItem) {
    return null;
  }

  return (
    <section aria-label="Vuelven" data-testid="radar-section" className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-display text-xl font-semibold tracking-tight text-text">
            Vuelven
            {visibleCount > 0 && (
              <span className="rounded-lg bg-surface-2 px-2 py-0.5 font-sans text-xs font-semibold text-muted tabular-nums">
                {visibleCount}
              </span>
            )}
          </h2>
          <p className="mt-0.5 text-sm text-muted">
            {cache.pendiente
              ? 'Falta revisar una parte de tu lista; continúa al volver o tocando Revisar ahora.'
              : 'Secuelas, historias paralelas y spin-offs de lo que ya terminaste.'}
          </p>
        </div>

        <button
          type="button"
          disabled={scanning || seconds > 0}
          onClick={handleRefresh}
          aria-label="Revisar secuelas ahora"
          className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-muted transition hover:border-surface-3 hover:bg-surface-2 hover:text-text disabled:cursor-wait disabled:opacity-60"
        >
          <Icon name="refresh" className={`size-3.5 ${scanning && seconds === 0 ? 'animate-spin' : ''}`} />
          <span className="tabular-nums">
            {seconds > 0 ? `${seconds} s` : scanning ? 'Revisando…' : 'Revisar ahora'}
          </span>
        </button>
      </div>

      {undoItem && (
        <div
          role="status"
          data-testid="radar-undo-banner"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm"
        >
          <p className="text-text">
            Ocultaste <span className="font-semibold">{undoItem.title}</span>.
          </p>
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              onClick={() => handleUnhide(undoItem.id)}
              className="min-h-9 px-3 text-xs font-semibold text-accent hover:text-accent"
            >
              Deshacer
            </Button>
            <button
              type="button"
              aria-label="Descartar aviso"
              onClick={() => setUndoItem(null)}
              className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg text-muted transition hover:bg-surface-2 hover:text-text"
            >
              <Icon name="close" className="size-4" />
            </button>
          </div>
        </div>
      )}

      {scanError && (
        <div role="alert" className="rounded-xl border border-line bg-surface px-4 py-3 text-sm">
          <p className="text-muted">No se pudo actualizar el radar: {scanError}</p>
          <Button
            variant="ghost"
            disabled={scanning || seconds > 0}
            onClick={handleRefresh}
            className="mt-2 min-h-9 px-3 text-xs tabular-nums"
          >
            {seconds > 0 ? `Reintentando en ${seconds} s` : 'Reintentar'}
          </Button>
        </div>
      )}

      {scanning && visibleCount === 0 && (
        <div role="status" className="space-y-3">
          <p className="text-sm text-muted">Buscando secuelas de lo que ya terminaste…</p>
          <div aria-hidden="true" className="flex gap-3 overflow-hidden">
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="aspect-[2/3] w-44 shrink-0 animate-pulse rounded-2xl bg-surface sm:w-48" />
            ))}
          </div>
        </div>
      )}

      {active.length > 0 && (
        <RecRow
          title="Anunciadas y en emisión"
          note={plural(active.length, 'título')}
          resetKey={active.map((i) => i.id).join(',')}
        >
          {active.map((item) => (
            <RadarCard
              key={item.id}
              item={item}
              nowMs={nowMs}
              rateLimitSeconds={seconds}
              onPlan={handlePlan}
              onHide={handleHide}
            />
          ))}
        </RecRow>
      )}

      {missing.length > 0 && (
        <RecRow
          title="Te falta"
          note="Ya salieron y todavía no están en tu lista"
          resetKey={missing.map((i) => i.id).join(',')}
        >
          {missing.map((item) => (
            <RadarCard
              key={item.id}
              item={item}
              nowMs={nowMs}
              rateLimitSeconds={seconds}
              onPlan={handlePlan}
              onHide={handleHide}
            />
          ))}
        </RecRow>
      )}

      {hidden.length > 0 && (
        <div className="pt-1">
          <button
            type="button"
            aria-expanded={showHidden}
            aria-controls={hiddenListId}
            onClick={() => setShowHidden((v) => !v)}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold text-muted transition hover:bg-surface hover:text-text"
          >
            <span>Ocultas ({hidden.length})</span>
            <Icon name="down" className={`size-3.5 transition-transform ${showHidden ? 'rotate-180' : ''}`} />
          </button>

          {showHidden && (
            <ul
              id={hiddenListId}
              data-testid="radar-hidden-list"
              className="mt-2 space-y-2 rounded-2xl border border-line bg-surface p-3"
            >
              {hidden.map((item) => {
                const cover = anilistImage(item.cover);
                return (
                  <li
                    key={item.id}
                    className="flex items-center gap-3 rounded-xl border border-line/70 bg-bg/50 p-2"
                  >
                    <a
                      href={animeHref(item.id)}
                      className="block w-10 shrink-0"
                      aria-label={`Ver ficha de ${item.title}`}
                    >
                      <Poster src={cover} />
                    </a>

                    <div className="min-w-0 flex-1">
                      <a
                        href={animeHref(item.id)}
                        className="line-clamp-1 font-display text-sm font-semibold text-text hover:text-accent"
                      >
                        {item.title}
                      </a>
                      <p className="line-clamp-1 text-xs text-muted">
                        {radarRelationText(item)} · {radarFormatLabel(item.format)} · {radarStatusLabel(item.status)}
                      </p>
                    </div>

                    <Button
                      variant="ghost"
                      onClick={() => handleUnhide(item.id)}
                      className="min-h-9 shrink-0 px-3 text-xs"
                    >
                      Mostrar de nuevo
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
