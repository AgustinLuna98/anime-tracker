import {
  fetchDiscoverHome,
  SEARCH_MIN_CHARS,
  searchMedia,
  type SearchFilters,
} from '@anime-tracker/core';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useEffect, useId, useState } from 'react';
import {
  DISCOVER_HOME_STALE_MS,
  SEARCH_DEBOUNCE_MS,
  SEARCH_STALE_MS,
  seasonLabel,
} from '../discover.ts';
import { plural } from '../format.ts';
import { useSession } from '../session.tsx';
import { useRateLimitPause } from '../useRateLimitPause.ts';
import MediaPosterCard from './MediaPosterCard.tsx';
import RadarSection from './RadarSection.tsx';
import RateLimitNotice from './RateLimitNotice.tsx';
import Recommendations from './Recommendations.tsx';
import RecRow from './RecRow.tsx';
import Button from './ui/Button.tsx';
import EmptyState from './ui/EmptyState.tsx';
import Icon from './ui/Icon.tsx';

type FormatFilter = NonNullable<SearchFilters['format']> | null;
type StatusFilter = NonNullable<SearchFilters['status']> | null;

const FORMAT_OPTIONS: { value: FormatFilter; label: string }[] = [
  { value: null, label: 'Todos' },
  { value: 'TV', label: 'TV' },
  { value: 'MOVIE', label: 'Película' },
];

const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: null, label: 'Todos' },
  { value: 'RELEASING', label: 'En emisión' },
  { value: 'FINISHED', label: 'Terminado' },
];

export default function Discover() {
  const { token, viewer } = useSession();
  const { seconds } = useRateLimitPause();
  const searchId = useId();

  const [rawQuery, setRawQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [format, setFormat] = useState<FormatFilter>(null);
  const [status, setStatus] = useState<StatusFilter>(null);

  const trimmed = rawQuery.trim();
  const isSearching = trimmed.length >= SEARCH_MIN_CHARS;

  useEffect(() => {
    if (trimmed.length < SEARCH_MIN_CHARS) {
      setDebouncedQuery('');
      return;
    }
    const timer = setTimeout(() => setDebouncedQuery(trimmed), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [trimmed]);

  const homeQuery = useQuery({
    queryKey: ['discover-home', viewer.id],
    queryFn: ({ signal }) => fetchDiscoverHome(token, { signal }),
    staleTime: DISCOVER_HOME_STALE_MS,
    refetchOnWindowFocus: false,
  });

  const searchQuery = useInfiniteQuery({
    queryKey: ['discover-search', viewer.id, debouncedQuery, format, status],
    queryFn: ({ pageParam, signal }) =>
      searchMedia(debouncedQuery, { format, status, page: pageParam, perPage: 20 }, token, { signal }),
    initialPageParam: 1,
    getNextPageParam: (lastPage, allPages) => (lastPage.hasNextPage ? allPages.length + 1 : undefined),
    enabled: debouncedQuery.length >= SEARCH_MIN_CHARS,
    staleTime: SEARCH_STALE_MS,
    refetchOnWindowFocus: false,
  });

  const searchItems = (() => {
    const seen = new Set<number>();
    const out = [];
    for (const page of searchQuery.data?.pages ?? []) {
      for (const item of page.items) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          out.push(item);
        }
      }
    }
    return out;
  })();
  const searchWaiting = isSearching && (debouncedQuery !== trimmed || searchQuery.isPending);
  const hasFilters = format !== null || status !== null;

  const currentSeasonText = homeQuery.data
    ? `${seasonLabel(homeQuery.data.season.season, homeQuery.data.season.year) ?? ''} · Los más populares`
    : 'Los más populares de esta temporada.';

  return (
    <div className="space-y-8">
      <section aria-label="Buscador de anime" className="space-y-3">
        <div className="relative">
          <label htmlFor={searchId} className="sr-only">
            Buscar anime
          </label>
          <Icon
            name="search"
            className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted"
          />
          <input
            id={searchId}
            type="text"
            role="searchbox"
            autoComplete="off"
            spellCheck={false}
            value={rawQuery}
            onChange={(e) => setRawQuery(e.target.value)}
            placeholder="Buscar anime por título…"
            className="min-h-11 w-full rounded-xl border border-line bg-surface pr-12 pl-10 text-base text-text placeholder:text-muted focus:border-accent focus:outline-none sm:text-sm"
          />
          {rawQuery.length > 0 && (
            <button
              type="button"
              aria-label="Limpiar búsqueda"
              onClick={() => {
                setRawQuery('');
                setDebouncedQuery('');
              }}
              className="absolute top-1/2 right-1 inline-flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-center rounded-lg text-muted transition hover:bg-surface-2 hover:text-text"
            >
              <Icon name="close" className="size-4" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <FilterGroup label="Formato" options={FORMAT_OPTIONS} value={format} onChange={setFormat} />
          <FilterGroup label="Estado" options={STATUS_OPTIONS} value={status} onChange={setStatus} />
        </div>

        {trimmed.length === 1 && (
          <p className="text-sm text-muted">Escribí al menos {SEARCH_MIN_CHARS} letras para buscar.</p>
        )}
      </section>

      {isSearching && (
        <section aria-label="Resultados de búsqueda" className="space-y-4">
          <RateLimitNotice />
          {searchWaiting ? (
            <div role="status" className="space-y-3">
              <p className="text-sm text-muted">Buscando animes…</p>
              <div aria-hidden="true" className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                {Array.from({ length: 10 }, (_, i) => (
                  <div key={i} className="aspect-[2/3] animate-pulse rounded-2xl bg-surface" />
                ))}
              </div>
            </div>
          ) : searchQuery.isError ? (
            <div className="rounded-2xl border border-line bg-surface px-5 py-8 text-center">
              <p role="alert" className="text-sm text-muted">
                No se pudo buscar: {searchQuery.error?.message ?? 'Error al consultar AniList.'}
              </p>
              <div className="mt-4 flex justify-center">
                <Button
                  variant="primary"
                  className="px-4 tabular-nums"
                  disabled={seconds > 0}
                  onClick={() => void searchQuery.refetch()}
                >
                  {seconds > 0 ? `Reintentando en ${seconds} s` : 'Reintentar'}
                </Button>
              </div>
            </div>
          ) : searchItems.length === 0 ? (
            <EmptyState icon="discover" title={`Sin resultados para «${debouncedQuery}»`}>
              <p>Probá con el título en inglés o en japonés (romaji){hasFilters ? ', o sacá los filtros.' : '.'}</p>
              {hasFilters && (
                <div className="mt-5 flex justify-center">
                  <Button
                    onClick={() => {
                      setFormat(null);
                      setStatus(null);
                    }}
                  >
                    Limpiar filtros
                  </Button>
                </div>
              )}
            </EmptyState>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 font-display text-lg font-semibold">
                  Resultados
                  <span className="rounded-lg bg-surface-2 px-2 py-0.5 font-sans text-xs text-muted tabular-nums">
                    {plural(searchItems.length, 'anime')}
                  </span>
                </h2>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                {searchItems.map((media) => (
                  <MediaPosterCard key={media.id} media={media} layout="grid" />
                ))}
              </div>
              {searchQuery.hasNextPage && (
                <div className="flex justify-center pt-2">
                  <Button
                    onClick={() => void searchQuery.fetchNextPage()}
                    disabled={searchQuery.isFetchingNextPage || seconds > 0}
                    className="px-5 tabular-nums"
                  >
                    {searchQuery.isFetchingNextPage
                      ? 'Cargando más…'
                      : seconds > 0
                        ? `Esperando ${seconds} s`
                        : 'Cargar más resultados'}
                  </Button>
                </div>
              )}
            </>
          )}
        </section>
      )}

      <div className={isSearching ? 'hidden' : 'space-y-8'}>
        <RadarSection />
        <section aria-label="Temporada actual y tendencias">
          {homeQuery.isError ? (
            <div className="mb-8 rounded-2xl border border-line bg-surface px-5 py-6 text-center">
              <p role="alert" className="text-sm text-muted">
                No se pudo cargar Temporada actual y Tendencias: {homeQuery.error?.message ?? 'Error al consultar AniList.'}
              </p>
              <div className="mt-4 flex justify-center">
                <Button
                  variant="primary"
                  className="px-4 tabular-nums"
                  disabled={seconds > 0}
                  onClick={() => void homeQuery.refetch()}
                >
                  {seconds > 0 ? `Reintentando en ${seconds} s` : 'Reintentar'}
                </Button>
              </div>
            </div>
          ) : (
            <>
              <RecRow
                title="Temporada actual"
                note={currentSeasonText}
                loading={homeQuery.isPending}
                loadingText="Cargando temporada actual…"
                empty={!homeQuery.isPending && (homeQuery.data?.seasonal.length ?? 0) === 0}
                emptyText="No hay animes cargados para esta temporada."
                resetKey={homeQuery.data?.seasonal.map((m) => m.id).join(',')}
              >
                {homeQuery.data?.seasonal.map((media) => (
                  <MediaPosterCard key={media.id} media={media} layout="row" />
                ))}
              </RecRow>

              <RecRow
                title="Tendencias"
                note="Lo más comentado ahora en AniList."
                loading={homeQuery.isPending}
                loadingText="Cargando tendencias…"
                empty={!homeQuery.isPending && (homeQuery.data?.trending.length ?? 0) === 0}
                emptyText="No hay tendencias disponibles ahora."
                resetKey={homeQuery.data?.trending.map((m) => m.id).join(',')}
              >
                {homeQuery.data?.trending.map((media) => (
                  <MediaPosterCard key={media.id} media={media} layout="row" />
                ))}
              </RecRow>
            </>
          )}
        </section>

        <div className="border-t border-line pt-6">
          <Recommendations />
        </div>
      </div>
    </div>
  );
}

function FilterGroup<T extends string | null>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-xl border border-line bg-surface p-1"
    >
      <span className="px-2 text-xs font-medium text-muted">{label}</span>
      {options.map((opt) => {
        const active = value === opt.value;
        return (
          <button
            key={opt.label}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(opt.value)}
            className={`min-h-11 rounded-lg px-2.5 text-xs font-semibold transition sm:min-h-9 sm:px-3 ${
              active ? 'bg-accent-gradient text-white' : 'text-muted hover:bg-surface-2 hover:text-text'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
