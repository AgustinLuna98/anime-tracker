import { useState } from 'react';
import { animeHref } from '../hashRoute.ts';
import { useSession } from '../session.tsx';
import {
  MONTH_LONG,
  MONTH_SHORT,
  formatEpisodesLabel,
  formatFuzzyDate,
  formatHoursFromMinutes,
} from '../summary.ts';
import { useRateLimitPause } from '../useRateLimitPause.ts';
import { useYearSummary } from '../useYearSummary.ts';
import RateLimitNotice from './RateLimitNotice.tsx';
import Button from './ui/Button.tsx';
import Icon from './ui/Icon.tsx';
import Poster from './ui/Poster.tsx';
import BarChart from './ui/charts/BarChart.tsx';
import HBarChart from './ui/charts/HBarChart.tsx';

const completedGrid = 'grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-4 lg:grid-cols-6';

export default function YearSummary({
  year,
  onSelectYear,
  onBack,
}: {
  year: number;
  onSelectYear: (year: number) => void;
  onBack: () => void;
}) {
  const { token, viewer } = useSession();
  const [includeBursts, setIncludeBursts] = useState(false);
  const { seconds } = useRateLimitPause();
  const {
    years,
    currentYear,
    summary,
    lifetime,
    loading,
    refreshing,
    incomplete,
    progress,
    error,
    recalculate,
    continueReading,
    retry,
  } = useYearSummary(token, viewer.id, year, includeBursts);

  const isCurrentYear = year === currentYear;
  const busy = loading || refreshing;
  const progressPercent = progress ? Math.max(4, Math.min(100, Math.round(progress.ratio * 100))) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <Button variant="ghost" onClick={onBack} className="-ml-2 px-2.5">
            <Icon name="left" className="size-4" />
            Atrás
          </Button>
          <div className="flex flex-wrap items-baseline gap-2.5">
            <h1 className="font-display text-[28px] leading-tight font-semibold tracking-tight">
              Tu {year} en anime
            </h1>
            {isCurrentYear && (
              <span className="rounded-lg border border-line bg-surface-2 px-2.5 py-0.5 text-xs font-semibold text-accent">
                hasta hoy
              </span>
            )}
          </div>
        </div>

        <Button
          variant="secondary"
          disabled={busy || seconds > 0}
          onClick={recalculate}
          className="px-3.5"
        >
          <Icon name="refresh" className={`size-4 ${busy ? 'animate-spin' : ''}`} />
          Recalcular
        </Button>
      </div>

      <nav aria-label="Elegir año" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {years.map((y) => {
          const active = y === year;
          return (
            <button
              key={y}
              type="button"
              aria-pressed={active}
              onClick={() => onSelectYear(y)}
              className={`min-h-11 shrink-0 rounded-xl px-4 text-sm font-semibold tabular-nums transition ${
                active
                  ? 'bg-accent-gradient text-white shadow-sm'
                  : 'border border-line bg-surface text-muted hover:bg-surface-2 hover:text-text'
              }`}
            >
              {y}
            </button>
          );
        })}
      </nav>

      <RateLimitNotice />

      {progress && (
        <section
          role="status"
          aria-live="polite"
          className="rounded-2xl border border-line bg-surface p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <p className="font-semibold">
              {progress.phase === 'activities'
                ? `${refreshing ? 'Actualizando' : 'Leyendo'} tu año… ${progress.requests}/${progress.maxRequests}`
                : 'Cargando portadas, géneros y estudios…'}
            </p>
            <span className="text-xs text-muted tabular-nums">{progressPercent}%</span>
          </div>
          <div
            role="progressbar"
            aria-label="Progreso de carga del resumen"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progressPercent}
            className="mt-2.5 h-2.5 overflow-hidden rounded-full bg-surface-2"
          >
            <div
              className="bg-accent-gradient h-full rounded-full transition-all duration-300"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-muted">
            La primera carga recorre tu actividad de AniList (hasta 40 pedidos); después queda guardada en este navegador.
          </p>
        </section>
      )}

      {incomplete && !busy && (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-warning/40 bg-surface px-4 py-3">
          <p className="text-sm text-text">
            Quedó actividad pendiente de {year} por el tope de pedidos por tanda. Estás viendo el resultado parcial.
          </p>
          <Button variant="secondary" disabled={seconds > 0} onClick={continueReading}>
            Seguir leyendo
          </Button>
        </section>
      )}

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-accent/40 bg-surface px-4 py-3"
        >
          <p className="text-sm text-text">No se pudo completar la lectura: {error}</p>
          <Button variant="secondary" disabled={seconds > 0} onClick={retry}>
            Reintentar
          </Button>
        </div>
      )}

      {loading && !summary && (
        <div className="space-y-4" aria-hidden="true">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {Array.from({ length: 3 }, (_, idx) => (
              <div key={idx} className="h-28 animate-pulse rounded-2xl border border-line bg-surface" />
            ))}
          </div>
          <div className="h-64 animate-pulse rounded-2xl border border-line bg-surface" />
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="h-64 animate-pulse rounded-2xl border border-line bg-surface" />
            <div className="h-64 animate-pulse rounded-2xl border border-line bg-surface" />
          </div>
        </div>
      )}

      {summary && (
        <>
          {!summary.hasActivity && (
            <section
              role="status"
              className="rounded-2xl border border-line bg-surface p-5 text-center sm:text-left"
            >
              <p className="font-display text-lg font-semibold">
                AniList no tiene actividad de este año
              </p>
              <p className="mt-1 text-sm text-muted">
                Si borraste actividades o tenés desactivada la actividad de lista en AniList, no hay episodios registrados para {year}.
              </p>
            </section>
          )}

          {/* 1. Números grandes */}
          <section aria-label="Totales del año" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-line bg-surface p-4">
              <p className="text-xs font-semibold tracking-wide text-muted uppercase">Horas aprox.</p>
              <p className="mt-2 font-display text-3xl font-bold tracking-tight tabular-nums">
                {summary.hours.toLocaleString('es-AR')} h{' '}
                <span className="text-base font-medium text-muted">aprox.</span>
              </p>
              <p className="mt-1 text-xs text-muted">
                {summary.approximate
                  ? 'Algunos animes no informan duración (se estimaron 24 min).'
                  : 'Estimación según la duración registrada en AniList.'}
              </p>
            </div>

            <div className="rounded-2xl border border-line bg-surface p-4">
              <p className="text-xs font-semibold tracking-wide text-muted uppercase">Episodios</p>
              <p className="mt-2 font-display text-3xl font-bold tracking-tight tabular-nums">
                {summary.episodes.toLocaleString('es-AR')}
              </p>
              <p className="mt-1 text-xs text-muted">
                {summary.bursts.episodes > 0
                  ? includeBursts
                    ? 'Incluye importaciones y marcados masivos.'
                    : 'Sin contar importaciones ni marcados masivos.'
                  : isCurrentYear
                    ? 'Marcados en AniList hasta hoy.'
                    : `Marcados en AniList durante ${year}.`}
              </p>
            </div>

            <div className="rounded-2xl border border-line bg-surface p-4">
              <p className="text-xs font-semibold tracking-wide text-muted uppercase">Animes terminados</p>
              <p className="mt-2 font-display text-3xl font-bold tracking-tight tabular-nums">
                {summary.completed.length.toLocaleString('es-AR')}
              </p>
              <p className="mt-1 text-xs text-muted">
                {isCurrentYear ? 'Completados hasta hoy.' : `Completados en ${year}.`}
              </p>
            </div>
          </section>

          {/* 2. Episodios por mes */}
          <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-display text-[20px] font-semibold">Episodios por mes</h2>
              {summary.topMonth !== null && (
                <p className="text-sm text-muted">
                  Mes más activo:{' '}
                  <span className="font-semibold text-accent">
                    {MONTH_LONG[summary.topMonth - 1]}
                  </span>{' '}
                  <span className="tabular-nums">
                    ({summary.months[summary.topMonth - 1]?.episodes ?? 0} eps)
                  </span>
                </p>
              )}
            </div>
            <BarChart
              ariaLabel={`Episodios por mes en ${year}`}
              caption={`Episodios vistos por mes en ${year}`}
              items={summary.months.map((m) => ({
                label: MONTH_SHORT[m.month - 1]!,
                fullLabel: MONTH_LONG[m.month - 1]!,
                value: m.episodes,
                highlight: summary.topMonth === m.month,
              }))}
            />
          </section>

          {/* 3. Géneros y estudios (top 5) */}
          <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
              <h2 className="mb-4 font-display text-[20px] font-semibold">Géneros favoritos</h2>
              {summary.genres.length > 0 ? (
                <HBarChart
                  ariaLabel={`Top géneros en ${year}`}
                  caption={`Géneros más vistos en ${year} según porcentaje de minutos`}
                  accent="accent"
                  items={summary.genres.map((g) => ({
                    label: g.name,
                    share: g.share,
                    minutes: g.minutes,
                  }))}
                />
              ) : (
                <p className="py-6 text-sm text-muted">Sin datos de géneros para {year}.</p>
              )}
            </div>

            <div className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
              <h2 className="mb-4 font-display text-[20px] font-semibold">Estudios favoritos</h2>
              {summary.studios.length > 0 ? (
                <HBarChart
                  ariaLabel={`Top estudios en ${year}`}
                  caption={`Estudios más vistos en ${year} según porcentaje de minutos`}
                  accent="accent-2"
                  items={summary.studios.map((s) => ({
                    label: s.name,
                    share: s.share,
                    minutes: s.minutes,
                  }))}
                />
              ) : (
                <p className="py-6 text-sm text-muted">Sin datos de estudios para {year}.</p>
              )}
            </div>
          </section>

          {/* 4. Terminados en el año */}
          <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
            <h2 className="mb-4 flex items-center gap-2 font-display text-[20px] font-semibold">
              Terminados en el año
              <span className="rounded-lg bg-surface-2 px-2 py-0.5 font-sans text-sm text-muted tabular-nums">
                {summary.completed.length}
              </span>
            </h2>
            {summary.completed.length > 0 ? (
              <div className={completedGrid}>
                {summary.completed.map((item) => {
                  const dateText = formatFuzzyDate(item.date);
                  return (
                    <a
                      key={item.mediaId}
                      href={animeHref(item.mediaId)}
                      className="group rounded-xl"
                    >
                      <Poster src={item.cover}>
                        {dateText && (
                          <span className="absolute right-2 bottom-2 rounded-lg bg-bg/95 px-2 py-0.5 text-xs font-semibold text-text">
                            {dateText}
                          </span>
                        )}
                      </Poster>
                      <p className="mt-2 line-clamp-2 font-display text-sm leading-tight font-medium group-hover:text-accent">
                        {item.title}
                      </p>
                    </a>
                  );
                })}
              </div>
            ) : (
              <p className="text-sm text-muted">
                No hay animes terminados registrados en {year}.
              </p>
            )}
          </section>

          {/* 5. Mejores notas (solo propias) */}
          <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
            <h2 className="mb-4 font-display text-[20px] font-semibold">Mejores notas</h2>
            {summary.topScores.length > 0 ? (
              <ol className="space-y-2.5">
                {summary.topScores.map((item, idx) => (
                  <li key={item.mediaId}>
                    <a
                      href={animeHref(item.mediaId)}
                      className="group flex items-center gap-3 rounded-xl border border-line bg-bg/60 p-2.5 transition hover:border-accent/50 hover:bg-surface-2"
                    >
                      <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-surface-2 font-display text-sm font-bold text-muted tabular-nums">
                        {idx + 1}
                      </span>
                      <div className="w-10 shrink-0">
                        <Poster src={item.cover} />
                      </div>
                      <p className="min-w-0 flex-1 truncate font-display text-base font-medium group-hover:text-accent">
                        {item.title}
                      </p>
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-surface-2 px-2.5 py-1 text-sm font-bold text-warning tabular-nums">
                        <Icon name="star" filled className="size-3.5" />
                        {item.score}/100
                      </span>
                    </a>
                  </li>
                ))}
              </ol>
            ) : (
              <div className="rounded-xl border border-dashed border-line bg-bg/40 p-4 text-sm text-muted">
                Ponele nota en Mi lista para ver tus favoritos
              </div>
            )}
          </section>

          {/* 6. Desde siempre + Importaciones y marcados masivos */}
          <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
              <h2 className="font-display text-[20px] font-semibold">Desde siempre</h2>
              <p className="mt-1 text-xs text-muted">Totales históricos de tu cuenta en AniList.</p>
              {lifetime ? (
                <dl className="mt-4 grid grid-cols-3 gap-2">
                  <div className="min-w-0 rounded-xl bg-bg/60 p-2.5 sm:p-3">
                    <dt className="text-xs text-muted">Horas aprox.</dt>
                    <dd className="mt-1 font-display text-lg font-bold tabular-nums sm:text-xl">
                      {formatHoursFromMinutes(lifetime.minutesWatched).toLocaleString('es-AR')} h
                    </dd>
                  </div>
                  <div className="min-w-0 rounded-xl bg-bg/60 p-2.5 sm:p-3">
                    <dt className="text-xs text-muted">Episodios</dt>
                    <dd className="mt-1 font-display text-lg font-bold tabular-nums sm:text-xl">
                      {lifetime.episodesWatched.toLocaleString('es-AR')}
                    </dd>
                  </div>
                  <div className="min-w-0 rounded-xl bg-bg/60 p-2.5 sm:p-3">
                    <dt className="text-xs text-muted">Animes</dt>
                    <dd className="mt-1 font-display text-lg font-bold tabular-nums sm:text-xl">
                      {lifetime.count.toLocaleString('es-AR')}
                    </dd>
                  </div>
                </dl>
              ) : (
                <p className="mt-3 text-sm text-muted">Sin estadísticas globales disponibles.</p>
              )}
            </div>

            <div className="flex flex-col justify-between gap-4 rounded-2xl border border-line bg-surface p-4 sm:p-5">
              <div>
                <h2 className="font-display text-[20px] font-semibold">Importaciones y marcados masivos</h2>
                <p className="mt-1.5 text-sm text-muted">
                  {summary.bursts.episodes > 0
                    ? includeBursts
                      ? `Incluyendo ${formatEpisodesLabel(summary.bursts.episodes)} marcados de golpe (${formatHoursFromMinutes(summary.bursts.minutes)} h aprox.) en los totales de ${year}.`
                      : `Además marcaste ${formatEpisodesLabel(summary.bursts.episodes)} de golpe (importaciones o marcados masivos), excluidos por defecto.`
                    : `No se detectaron importaciones ni marcados masivos en ${year}.`}
                </p>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-bg/60 px-3.5 py-2.5">
                <label
                  htmlFor="summary-include-bursts"
                  className="cursor-pointer text-sm font-medium text-text"
                >
                  Incluir importaciones y marcados masivos
                </label>
                <button
                  id="summary-include-bursts"
                  type="button"
                  role="switch"
                  aria-checked={includeBursts}
                  onClick={() => setIncludeBursts((prev) => !prev)}
                  className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition ${
                    includeBursts
                      ? 'border-accent bg-accent'
                      : 'border-line bg-surface-3'
                  }`}
                >
                  <span
                    className={`inline-block size-5 rounded-full bg-white shadow transition-transform ${
                      includeBursts ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            </div>
          </section>

          <p className="text-center text-xs text-muted">
            Fechas en hora de Argentina (GMT-3). Se cuenta lo marcado en tu actividad de AniList durante {year}.
          </p>
        </>
      )}
    </div>
  );
}
