import { displayTitle, fetchCompleted } from '@anime-tracker/core';
import { useQuery } from '@tanstack/react-query';
import { useSession } from '../session.tsx';
import { providerLink } from '../providerLink.ts';

export default function Completed() {
  const { token, viewer } = useSession();
  const query = useQuery({ queryKey: ['completed', viewer.id], queryFn: () => fetchCompleted(token, viewer.id) });

  if (query.isPending)
    return (
      <div className="grid grid-cols-3 gap-3 sm:grid-cols-5 lg:grid-cols-7">
        {Array.from({ length: 14 }, (_, i) => (
          <div key={i} className="aspect-[2/3] animate-pulse rounded-xl bg-surface" />
        ))}
      </div>
    );
  if (query.isError) return <p className="py-10 text-center text-muted">No se pudo cargar: {query.error.message}</p>;
  if (!query.data.length) return <p className="py-16 text-center text-muted">Todavía no terminaste ningún anime.</p>;

  return (
    <section>
      <h2 className="mb-3 text-lg font-semibold">
        Completados <span className="text-muted">· {query.data.length}</span>
      </h2>
      <div className="grid grid-cols-3 gap-3 sm:grid-cols-5 lg:grid-cols-7">
        {query.data.map(({ id, media, progress }) => (
          <a key={id} href={providerLink(media.siteUrl, 'AniList')?.href} target="_blank" rel="noreferrer" className="group">
            <div className="relative aspect-[2/3] overflow-hidden rounded-xl bg-surface">
              {media.coverImage.large && (
                <img src={media.coverImage.large} alt="" loading="lazy" className="h-full w-full object-cover transition group-hover:scale-105" />
              )}
              <span className="absolute bottom-1.5 right-1.5 rounded-md bg-black/70 px-1.5 py-0.5 text-[11px]">{progress} eps</span>
            </div>
            <p className="mt-1.5 line-clamp-2 text-xs text-muted group-hover:text-white">{displayTitle(media)}</p>
          </a>
        ))}
      </div>
    </section>
  );
}
