import { displayTitle, fetchCompleted } from '@anime-tracker/core';
import { useQuery } from '@tanstack/react-query';
import { animeHref, summaryHref } from '../hashRoute.ts';
import { useSession } from '../session.tsx';
import { cachedYearEpisodeCount, formatEpisodesLabel, seasonalSummaryYear } from '../summary.ts';
import EmptyState from './ui/EmptyState.tsx';
import Icon from './ui/Icon.tsx';
import Poster from './ui/Poster.tsx';

const grid = 'grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-4 lg:grid-cols-6';

function SeasonalSummaryCard({ userId, now }: { userId: number; now?: number }) {
  const year = seasonalSummaryYear(now);
  if (year === null) return null;
  const cachedEpisodes = cachedYearEpisodeCount(userId, year);
  const label =
    cachedEpisodes !== null && cachedEpisodes > 0
      ? `Tu ${year}: ${formatEpisodesLabel(cachedEpisodes)} · Ver resumen`
      : `Tu ${year} en anime · Ver resumen`;

  return (
    <a
      href={summaryHref(year)}
      className="group mb-5 flex min-h-11 items-center justify-between gap-3 rounded-2xl border border-accent/35 bg-surface px-4 py-3 transition hover:border-accent hover:bg-surface-2"
    >
      <span className="flex items-center gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent-gradient text-white">
          <Icon name="summary" className="size-4" />
        </span>
        <span className="font-display text-sm font-semibold text-text sm:text-base">{label}</span>
      </span>
      <Icon name="right" className="size-4 shrink-0 text-muted transition group-hover:translate-x-0.5 group-hover:text-accent" />
    </a>
  );
}

export default function Completed({ now }: { now?: number }) {
  const { token, viewer } = useSession();
  const query = useQuery({ queryKey: ['completed', viewer.id], queryFn: () => fetchCompleted(token, viewer.id) });

  if (query.isPending) return <section role="status">
    <SeasonalSummaryCard userId={viewer.id} now={now} />
    <p className="mb-3 text-sm text-muted">Cargando tus animes completados…</p>
    <div className={grid} aria-hidden="true">{Array.from({ length: 6 }, (_, i) =>
      <div key={i} className="aspect-[2/3] animate-pulse rounded-xl bg-surface" />)}</div>
  </section>;
  if (query.isError) return <>
    <SeasonalSummaryCard userId={viewer.id} now={now} />
    <p role="alert" className="py-6 text-muted">No se pudo cargar: {query.error.message}</p>
  </>;
  if (!query.data.length) return <>
    <SeasonalSummaryCard userId={viewer.id} now={now} />
    <EmptyState icon="list" title="Todavía no terminaste ningún anime" />
  </>;

  return <section>
    <SeasonalSummaryCard userId={viewer.id} now={now} />
    <h2 className="mb-4 flex items-center gap-2 font-display text-[22px] font-semibold">Completados
      <span className="rounded-lg bg-surface-2 px-2 py-0.5 font-sans text-sm text-muted tabular-nums">{query.data.length}</span>
    </h2>
    <div className={grid}>
      {query.data.map(({ id, media, progress }) => (
        <a key={id} href={animeHref(media.id)} className="group rounded-xl">
          <Poster src={media.coverImage.large}>
            <span className="absolute right-2 bottom-2 rounded-lg bg-bg/95 px-2 py-1 text-xs font-semibold text-success tabular-nums">✓ {progress} eps</span>
          </Poster>
          <p className="mt-2 font-display text-base leading-tight font-medium group-hover:text-accent">{displayTitle(media)}</p>
        </a>
      ))}
    </div>
  </section>;
}
