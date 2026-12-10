import {
  anilistImage,
  radarDateText,
  radarFormatLabel,
  radarRelationText,
  radarStatusLabel,
  type RadarItem,
  type RadarStatus,
} from '@anime-tracker/core';
import { useState } from 'react';
import { animeHref } from '../hashRoute.ts';
import Button from './ui/Button.tsx';
import Poster from './ui/Poster.tsx';

const STATUS_STYLE: Record<RadarStatus, string> = {
  'en-emision': 'border-emerald-400/40 bg-emerald-950/85 text-emerald-200',
  anunciada: 'border-accent-2/45 bg-bg/90 text-[#c9bcff]',
  'te-falta': 'border-amber-400/40 bg-amber-950/85 text-amber-200',
};

export default function RadarCard({
  item,
  nowMs,
  rateLimitSeconds,
  onPlan,
  onHide,
}: {
  item: RadarItem;
  nowMs: number;
  rateLimitSeconds: number;
  onPlan: (item: RadarItem) => Promise<void>;
  onHide: (item: RadarItem) => void;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cover = anilistImage(item.cover);
  const href = animeHref(item.id);
  const format = radarFormatLabel(item.format);
  const status = radarStatusLabel(item.status);
  const relation = radarRelationText(item);
  const dateText = radarDateText(item, nowMs);

  const handlePlan = async () => {
    if (saving || rateLimitSeconds > 0) return;
    setSaving(true);
    setError(null);
    try {
      await onPlan(item);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo agregar.');
      setSaving(false);
    }
  };

  return (
    <article
      data-testid={`radar-card-${item.id}`}
      className="flex w-44 shrink-0 snap-start flex-col rounded-2xl border border-line bg-surface p-2.5 sm:w-48"
    >
      <a
        href={href}
        aria-label={`Ver ficha de ${item.title}`}
        className="group block rounded-xl focus-visible:outline-2 focus-visible:outline-accent"
      >
        <Poster src={cover}>
          <span
            className={`absolute top-1.5 left-1.5 rounded-md border px-1.5 py-0.5 text-[11px] font-semibold backdrop-blur-sm ${STATUS_STYLE[item.status]}`}
          >
            {status}
          </span>
          <span className="absolute right-1.5 bottom-1.5 rounded-md bg-bg/85 px-1.5 py-0.5 text-[11px] font-medium text-text/90 backdrop-blur-sm">
            {format}
          </span>
        </Poster>
      </a>

      <a
        href={href}
        title={item.title}
        className="mt-2 line-clamp-2 font-display text-[15px] leading-snug font-semibold text-text transition-colors hover:text-accent"
      >
        {item.title}
      </a>

      <p className="mt-0.5 line-clamp-2 text-xs leading-snug text-muted" title={relation}>
        {relation}
      </p>

      <p
        className={`mt-1.5 text-xs tabular-nums ${
          item.status === 'en-emision' ? 'font-medium text-emerald-300' : 'text-text/80'
        }`}
      >
        {dateText}
      </p>

      <div className="mt-auto flex flex-col gap-1.5 pt-2.5">
        <Button
          variant="primary"
          disabled={saving || rateLimitSeconds > 0}
          onClick={handlePlan}
          className="min-h-10 w-full px-2.5 text-xs tabular-nums"
        >
          {saving
            ? 'Guardando…'
            : rateLimitSeconds > 0
              ? `Esperando ${rateLimitSeconds} s`
              : error
                ? 'Reintentar'
                : 'Agregar a Pendientes'}
        </Button>

        <Button
          variant="ghost"
          disabled={saving}
          onClick={() => onHide(item)}
          className="min-h-9 w-full px-2.5 text-xs text-muted hover:text-text"
        >
          No me interesa
        </Button>

        {error && (
          <p role="alert" className="text-[11px] leading-snug text-red-300">
            {error}
          </p>
        )}
      </div>
    </article>
  );
}
