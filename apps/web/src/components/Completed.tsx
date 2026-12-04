import { displayTitle, fetchCompleted } from '@anime-tracker/core';
import { useQuery } from '@tanstack/react-query';
import { useSession } from '../session.tsx';
import { providerLink } from '../providerLink.ts';
import EmptyState from './ui/EmptyState.tsx';
import Poster from './ui/Poster.tsx';

const grid = 'grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-4 lg:grid-cols-6';

export default function Completed() {
  const { token, viewer } = useSession();
  const query = useQuery({ queryKey: ['completed', viewer.id], queryFn: () => fetchCompleted(token, viewer.id) });

  if (query.isPending) return <section role="status">
    <p className="mb-3 text-sm text-muted">Cargando tus animes completados…</p>
    <div className={grid} aria-hidden="true">{Array.from({ length: 6 }, (_, i) =>
      <div key={i} className="aspect-[2/3] animate-pulse rounded-xl bg-surface" />)}</div>
  </section>;
  if (query.isError) return <p role="alert" className="py-6 text-muted">No se pudo cargar: {query.error.message}</p>;
  if (!query.data.length) return <EmptyState icon="list" title="Todavía no terminaste ningún anime" />;

  return <section>
    <h2 className="mb-4 flex items-center gap-2 font-display text-[22px] font-semibold">Completados
      <span className="rounded-lg bg-surface-2 px-2 py-0.5 font-sans text-sm text-muted tabular-nums">{query.data.length}</span>
    </h2>
    <div className={grid}>
      {query.data.map(({ id, media, progress }) => (
        <a key={id} href={providerLink(media.siteUrl, 'AniList')?.href} target="_blank" rel="noreferrer" className="group rounded-xl">
          <Poster src={media.coverImage.large}>
            <span className="absolute right-2 bottom-2 rounded-lg bg-bg/95 px-2 py-1 text-xs font-semibold text-success tabular-nums">✓ {progress} eps</span>
          </Poster>
          <p className="mt-2 font-display text-base leading-tight font-medium group-hover:text-accent">{displayTitle(media)}</p>
        </a>
      ))}
    </div>
  </section>;
}
