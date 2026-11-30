import { fetchWatching, saveEntry, type MediaListEntry, type ProgressUpdate } from '@anime-tracker/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSession } from '../session.tsx';
import AnimeCard from './AnimeCard.tsx';
import RateLimitNotice from './RateLimitNotice.tsx';

export default function Watching({ onImport, onCompleted }: { onImport: () => void; onCompleted: () => void }) {
  const { token, viewer } = useSession();
  const queryClient = useQueryClient();
  const key = ['watching', viewer.id];
  const query = useQuery({ queryKey: key, queryFn: () => fetchWatching(token, viewer.id) });

  const increment = useMutation({
    mutationFn: (entry: MediaListEntry) => {
      const progress = entry.progress + 1;
      const done = entry.media.episodes !== null && progress >= entry.media.episodes;
      return saveEntry(token, { mediaId: entry.mediaId, progress, status: done ? 'COMPLETED' : 'CURRENT' });
    },
    onMutate: async (entry) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<MediaListEntry[]>(key);
      queryClient.setQueryData<MediaListEntry[]>(key, (list) =>
        list?.map((e) =>
          e.id === entry.id ? { ...e, progress: e.progress + 1, status: 'CURRENT', updatedAt: Date.now() / 1000 } : e,
        ),
      );
      return { previous };
    },
    onError: (_err, _entry, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(key, ctx.previous);
    },
    onSettled: (saved) => {
      if (saved?.status === 'COMPLETED') queryClient.invalidateQueries({ queryKey: ['completed'] });
      queryClient.invalidateQueries({ queryKey: key });
    },
  });

  // "Vi hasta el ep N" / "Ya la terminé": un solo pedido; la lista se corrige con lo que devuelve AniList.
  // El estado cambia recién al guardar, así la tarjeta (y su editor) no salta de sección mientras guarda.
  const update = useMutation({
    mutationFn: ({ entry, change }: { entry: MediaListEntry; change: ProgressUpdate }) =>
      saveEntry(token, {
        mediaId: entry.mediaId,
        progress: change.progress,
        // Una repetición sigue siendo repetición hasta que la terminás.
        status: entry.status === 'REPEATING' && change.status === 'CURRENT' ? 'REPEATING' : change.status,
      }),
    onMutate: async ({ entry, change }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<MediaListEntry[]>(key);
      queryClient.setQueryData<MediaListEntry[]>(key, (list) =>
        list?.map((e) => (e.id === entry.id ? { ...e, progress: change.progress } : e)),
      );
      return { previous };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(key, ctx.previous);
    },
    onSuccess: (saved, { entry }) => {
      queryClient.setQueryData<MediaListEntry[]>(key, (list) =>
        saved.status === 'COMPLETED'
          ? list?.filter((e) => e.id !== entry.id)
          : list?.map((e) =>
              e.id === entry.id ? { ...e, status: saved.status, progress: saved.progress, updatedAt: Date.now() / 1000 } : e,
            ),
      );
      if (saved.status === 'COMPLETED') queryClient.invalidateQueries({ queryKey: ['completed'] });
    },
  });

  if (query.isPending) return <SkeletonGrid />;
  if (query.isError)
    return (
      <p className="py-10 text-center text-muted">
        No se pudo cargar tu lista: {query.error.message}{' '}
        <button className="text-accent underline" onClick={() => query.refetch()}>
          Reintentar
        </button>
      </p>
    );

  const entries = query.data;
  const active = entries.filter((e) => e.status !== 'PAUSED');
  const paused = entries.filter((e) => e.status === 'PAUSED');

  if (!entries.length)
    return (
      <div className="mx-auto max-w-md py-16 text-center">
        <p className="text-lg font-medium">Todavía no estás siguiendo nada</p>
        <p className="mt-2 text-muted">
          Acá aparece lo que estás viendo o dejaste en pausa. Si importaste series que ya terminaste, están en
          Completados.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button onClick={onImport} className="bg-accent-gradient rounded-xl px-5 py-2.5 font-medium text-white">
            Importar historial
          </button>
          <button onClick={onCompleted} className="rounded-xl bg-surface-2 px-5 py-2.5 font-medium hover:bg-line">
            Ver Completados
          </button>
        </div>
      </div>
    );

  const renderGrid = (list: MediaListEntry[]) => (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {list.map((entry) => (
        <AnimeCard
          key={entry.id}
          entry={entry}
          saving={increment.isPending && increment.variables?.id === entry.id}
          onIncrement={() => increment.mutate(entry)}
          onSaveProgress={async (change) => {
            await update.mutateAsync({ entry, change });
          }}
        />
      ))}
    </div>
  );

  return (
    <div className="space-y-8">
      <RateLimitNotice />
      {increment.isError && (
        <p className="rounded-xl bg-red-500/10 px-4 py-2 text-sm text-red-300">
          No se pudo guardar: {increment.error.message}
        </p>
      )}
      {active.length > 0 && (
        <section>
          <h2 className="mb-3 text-lg font-semibold">Viendo <span className="text-muted">· {active.length}</span></h2>
          {renderGrid(active)}
        </section>
      )}
      {paused.length > 0 && (
        <section>
          <h2 className="mb-3 text-lg font-semibold">En pausa <span className="text-muted">· {paused.length}</span></h2>
          {renderGrid(paused)}
        </section>
      )}
    </div>
  );
}

export function SkeletonGrid() {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="h-80 animate-pulse rounded-2xl bg-surface" />
      ))}
    </div>
  );
}
