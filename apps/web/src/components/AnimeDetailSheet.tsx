import {
  addToPlanning,
  buildSeasonChain,
  canMarkWatched,
  chooseTmdbCandidate,
  detailAsChainMedia,
  displayTitle,
  fetchMediaDetail,
  fetchSeasonChain,
  forgetTmdbMatch,
  genreLabel,
  groupRelations,
  loadWhereToWatch,
  releasedEpisodes,
  saveEntry,
  searchTmdb,
  setTmdbMatch,
  TmdbError,
  tmdbMediaType,
  tmdbRoot,
  watchedUpdate,
  type ListEntryState,
  type MediaDetail,
  type ProgressUpdate,
  type RelationNode,
  type SeasonChain,
  type TmdbCandidate,
} from '@anime-tracker/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  buildFallbackWatchPlatforms,
  CR_CONFIRM_STALE_MS,
  DETAIL_STALE_MS,
  detailToDubRequest,
  formatLabel,
  hexToRgba,
  LIST_CHIP_TONE,
  listStatusChip,
  safeHexColor,
  seasonLabel,
  statusLabel,
} from '../discover.ts';
import { requestDubInfo, useExtension } from '../extension.ts';
import { plural, timeUntil } from '../format.ts';
import { animeHref } from '../hashRoute.ts';
import { providerLink } from '../providerLink.ts';
import { removeFromRadarAndMarkOwned } from '../radar.ts';
import { useSession } from '../session.tsx';
import {
  filterSafeAnilistLinks,
  markTmdbTokenInvalid,
  readTmdbCache,
  useTmdbConfig,
  writeTmdbCache,
} from '../tmdb.ts';
import { useRateLimitPause } from '../useRateLimitPause.ts';
import MediaPosterCard from './MediaPosterCard.tsx';
import ProgressEditor from './ProgressEditor.tsx';
import RateLimitNotice from './RateLimitNotice.tsx';
import Button, { buttonStyle } from './ui/Button.tsx';
import Icon from './ui/Icon.tsx';
import Poster from './ui/Poster.tsx';
import Sheet from './ui/Sheet.tsx';
import WhereToWatch, { type ManualPickerState, type WhereToWatchProps } from './WhereToWatch.tsx';

export default function AnimeDetailSheet({
  animeId,
  onClose,
  onOpenSettings,
}: {
  animeId: number;
  onClose: () => void;
  onOpenSettings?: () => void;
}) {
  const { token, viewer } = useSession();
  const { seconds } = useRateLimitPause();
  const extension = useExtension();
  const tmdb = useTmdbConfig();
  const queryClient = useQueryClient();
  const titleId = useId();

  const [editing, setEditing] = useState(false);
  const [editorBusy, setEditorBusy] = useState(false);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [expandedSynopsis, setExpandedSynopsis] = useState(false);
  const [expandedChain, setExpandedChain] = useState<SeasonChain | null>(null);
  const [loadingChain, setLoadingChain] = useState(false);
  const [chainError, setChainError] = useState<string | null>(null);
  const [tmdbRevision, setTmdbRevision] = useState(0);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualQuery, setManualQuery] = useState('');
  const [manualResults, setManualResults] = useState<TmdbCandidate[]>([]);
  const [manualLoading, setManualLoading] = useState(false);
  const [manualError, setManualError] = useState<string | null>(null);
  const activeAnimeIdRef = useRef(animeId);
  const chainAbortRef = useRef<AbortController | null>(null);
  const manualAbortRef = useRef<AbortController | null>(null);
  activeAnimeIdRef.current = animeId;

  useEffect(() => {
    chainAbortRef.current?.abort();
    chainAbortRef.current = null;
    manualAbortRef.current?.abort();
    manualAbortRef.current = null;
    setEditing(false);
    setEditorBusy(false);
    setActionBusy(null);
    setActionError(null);
    setExpandedSynopsis(false);
    setExpandedChain(null);
    setLoadingChain(false);
    setChainError(null);
    setManualOpen(false);
    setManualQuery('');
    setManualResults([]);
    setManualLoading(false);
    setManualError(null);
    return () => {
      chainAbortRef.current?.abort();
      chainAbortRef.current = null;
      manualAbortRef.current?.abort();
      manualAbortRef.current = null;
    };
  }, [animeId]);

  const detailQuery = useQuery({
    queryKey: ['media-detail', viewer.id, animeId],
    queryFn: ({ signal }) => fetchMediaDetail(animeId, token, { signal }),
    staleTime: DETAIL_STALE_MS,
    gcTime: DETAIL_STALE_MS,
    refetchOnWindowFocus: false,
  });

  const detail = detailQuery.data ?? null;

  const baseChain = useMemo(() => (detail ? buildSeasonChain(detailAsChainMedia(detail)) : null), [detail]);
  const chain = expandedChain ?? baseChain;
  const seasonIndex = chain ? chain.currentIndex + 1 : null;

  const crConfirmQuery = useQuery({
    queryKey: ['cr-confirm', detail?.id ?? 0],
    queryFn: async () => {
      if (!detail) return 'unknown' as const;
      const results = await requestDubInfo([detailToDubRequest(detail, seasonIndex)], false);
      return results[detail.id] ?? ('unknown' as const);
    },
    enabled: extension.status === 'ready' && detail !== null,
    staleTime: CR_CONFIRM_STALE_MS,
    refetchOnWindowFocus: false,
  });

  const relationGroups = useMemo(() => (detail ? groupRelations(detail.relations) : []), [detail]);

  const watchPlatforms = useMemo(() => {
    if (!detail) return [];
    return buildFallbackWatchPlatforms(detail.externalLinks, crConfirmQuery.data, displayTitle(detail));
  }, [detail, crConfirmQuery.data]);

  const crConfirmed = Boolean(
    crConfirmQuery.data && crConfirmQuery.data !== 'unknown' && crConfirmQuery.data.onCrunchyroll,
  );
  const crDubNote = useMemo(() => {
    const cr = crConfirmQuery.data;
    if (!cr || cr === 'unknown' || !cr.onCrunchyroll) return null;
    const suffix = cr.level === 'series' ? ' (serie)' : '';
    if (cr.latam) return `Doblaje latino${suffix}`;
    if (cr.spain) return `Doblaje España${suffix}`;
    return null;
  }, [crConfirmQuery.data]);

  const tmdbRootInfo = useMemo(() => {
    if (!detail) return null;
    const hasPrequel = detail.relations.some(
      (e) => e.relationType === 'PREQUEL' && e.node.type === 'ANIME',
    );
    return tmdbRoot(chain, { ...detailAsChainMedia(detail), hasPrequel });
  }, [detail, chain]);

  const tvSeasons = useMemo(
    () =>
      chain
        ? chain.items.filter((n) => n.format === 'TV' || n.format === 'TV_SHORT' || n.format === 'ONA').length
        : 1,
    [chain],
  );

  const safeAnilistLinks = useMemo(() => filterSafeAnilistLinks(detail?.externalLinks), [detail]);
  const tmdbSupported = tmdbRootInfo ? tmdbMediaType(tmdbRootInfo.anime.format) !== null : false;

  const whereToWatchQuery = useQuery({
    queryKey: [
      'where-to-watch',
      detail?.id ?? 0,
      tmdbRootInfo?.anime.id ?? 0,
      tmdbRootInfo?.certain ?? false,
      tvSeasons,
      crConfirmed,
      tmdb.connected && !tmdb.invalid ? 'on' : 'off',
      tmdbRevision,
    ],
    queryFn: async ({ signal }) => {
      if (!detail || !tmdbRootInfo || !tmdb.token) return null;
      const cache = readTmdbCache();
      const result = await loadWhereToWatch({
        anime: tmdbRootInfo.anime,
        certain: tmdbRootInfo.certain,
        anilistLinks: safeAnilistLinks,
        crunchyrollConfirmed: crConfirmed,
        seasons: tvSeasons,
        token: tmdb.token,
        cache,
        signal,
      });
      if (!signal.aborted) {
        writeTmdbCache(result.cache);
        if (result.tokenInvalid) markTmdbTokenInvalid(true);
      }
      return result;
    },
    enabled: detail !== null && tmdbRootInfo !== null && tmdb.connected && !tmdb.invalid && tmdbSupported,
    staleTime: 0,
    refetchOnWindowFocus: false,
  });

  const runManualSearch = async (queryText: string) => {
    if (!tmdbRootInfo || !tmdb.token) return;
    const mediaType = tmdbMediaType(tmdbRootInfo.anime.format);
    const trimmed = queryText.trim();
    if (!mediaType || trimmed.length < 2) return;

    const targetId = animeId;
    manualAbortRef.current?.abort();
    const controller = new AbortController();
    manualAbortRef.current = controller;
    setManualLoading(true);
    setManualError(null);
    try {
      const results = await searchTmdb(mediaType, trimmed, null, tmdb.token, { signal: controller.signal });
      if (controller.signal.aborted || activeAnimeIdRef.current !== targetId) return;
      setManualResults(results.slice(0, 5));
    } catch (err) {
      if (controller.signal.aborted || activeAnimeIdRef.current !== targetId) return;
      if (err instanceof TmdbError && err.code === 'auth') {
        markTmdbTokenInvalid(true);
        setManualOpen(false);
        return;
      }
      setManualError(err instanceof Error ? err.message : 'No se pudo buscar en TMDB.');
    } finally {
      if (manualAbortRef.current === controller) manualAbortRef.current = null;
      if (!controller.signal.aborted && activeAnimeIdRef.current === targetId) {
        setManualLoading(false);
      }
    }
  };

  const handleSelectCandidate = (candidate: TmdbCandidate) => {
    if (!tmdbRootInfo) return;
    const updated = chooseTmdbCandidate(readTmdbCache(), tmdbRootInfo.anime.id, candidate);
    writeTmdbCache(updated);
    setManualOpen(false);
    setManualResults([]);
    setManualError(null);
    setTmdbRevision((v) => v + 1);
  };

  const handleRejectMatch = () => {
    if (!tmdbRootInfo || !detail) return;
    const updated = forgetTmdbMatch(readTmdbCache(), tmdbRootInfo.anime.id);
    writeTmdbCache(updated);
    const initialQuery = tmdbRootInfo.anime.title.english || tmdbRootInfo.anime.title.romaji || displayTitle(detail);
    setManualQuery(initialQuery);
    setManualResults([]);
    setManualError(null);
    setManualOpen(true);
    void runManualSearch(initialQuery);
  };

  const handleChooseNoneInManual = () => {
    if (!tmdbRootInfo) return;
    const updated = setTmdbMatch(readTmdbCache(), tmdbRootInfo.anime.id, { kind: 'none' });
    writeTmdbCache(updated);
    setManualOpen(false);
    setTmdbRevision((v) => v + 1);
  };

  const handleCancelManual = () => {
    manualAbortRef.current?.abort();
    manualAbortRef.current = null;
    setManualOpen(false);
    setTmdbRevision((v) => v + 1);
  };

  const manualPicker: ManualPickerState = {
    open: manualOpen,
    query: manualQuery,
    loading: manualLoading,
    error: manualError,
    results: manualResults,
    onQueryChange: setManualQuery,
    onSearch: () => void runManualSearch(manualQuery),
    onChooseNone: handleChooseNoneInManual,
    onCancel: handleCancelManual,
  };

  const anilistUrl = detail ? providerLink(detail.siteUrl, 'anilist')?.href ?? null : null;

  const applyEntryUpdate = (mediaId: number, saved: ListEntryState) => {
    queryClient.setQueryData<MediaDetail>(['media-detail', viewer.id, mediaId], (prev) =>
      prev ? { ...prev, mediaListEntry: { status: saved.status, progress: saved.progress } } : prev,
    );
    removeFromRadarAndMarkOwned(queryClient, viewer.id, mediaId);
    void queryClient.invalidateQueries({ queryKey: ['watching'] });
    void queryClient.invalidateQueries({ queryKey: ['completed'] });
    void queryClient.invalidateQueries({ queryKey: ['discover-home'] });
    void queryClient.invalidateQueries({ queryKey: ['discover-search'] });
    void queryClient.invalidateQueries({ queryKey: ['calendar'] });
  };

  const runAction = async (kind: string, mediaId: number, fn: () => Promise<ListEntryState>) => {
    setActionBusy(kind);
    setActionError(null);
    try {
      const saved = await fn();
      applyEntryUpdate(mediaId, saved);
    } catch (err) {
      if (activeAnimeIdRef.current === mediaId) {
        setActionError(err instanceof Error ? err.message : String(err));
      }
    } finally {
      if (activeAnimeIdRef.current === mediaId) {
        setActionBusy(null);
      }
    }
  };

  const handlePlan = () => {
    if (!detail) return;
    const mediaId = detail.id;
    void runAction('plan', mediaId, async () => {
      await addToPlanning(token, mediaId);
      return { status: 'PLANNING', progress: 0 };
    });
  };

  const handleStart = () => {
    if (!detail) return;
    const mediaId = detail.id;
    void runAction('start', mediaId, () => saveEntry(token, { mediaId, status: 'CURRENT', progress: 0 }));
  };

  const handleWatched = () => {
    if (!detail) return;
    if (!canMarkWatched(detail)) {
      setEditing((open) => editorBusy || !open);
      return;
    }
    const mediaId = detail.id;
    void runAction('watched', mediaId, () => saveEntry(token, { mediaId, ...watchedUpdate(detail) }));
  };

  const handleIncrement = () => {
    if (!detail?.mediaListEntry) return;
    const mediaId = detail.id;
    const nextProgress = detail.mediaListEntry.progress + 1;
    const finished = detail.episodes !== null && nextProgress >= detail.episodes;
    const status = finished
      ? 'COMPLETED'
      : detail.mediaListEntry.status === 'REPEATING'
        ? 'REPEATING'
        : 'CURRENT';
    void runAction('increment', mediaId, () => saveEntry(token, { mediaId, progress: nextProgress, status }));
  };

  const handleSaveProgress = async (update: ProgressUpdate) => {
    if (!detail) return;
    const mediaId = detail.id;
    const currentStatus = detail.mediaListEntry?.status;
    const status = currentStatus === 'REPEATING' && update.status === 'CURRENT' ? 'REPEATING' : update.status;
    const saved = await saveEntry(token, { mediaId, progress: update.progress, status });
    applyEntryUpdate(mediaId, saved);
  };

  const handleExpandChain = async () => {
    if (!detail || loadingChain) return;
    const targetId = detail.id;
    chainAbortRef.current?.abort();
    const controller = new AbortController();
    chainAbortRef.current = controller;
    setLoadingChain(true);
    setChainError(null);
    try {
      const full = await fetchSeasonChain(detail, token, { signal: controller.signal });
      if (controller.signal.aborted || activeAnimeIdRef.current !== targetId) return;
      setExpandedChain(full);
    } catch (err) {
      if (controller.signal.aborted || activeAnimeIdRef.current !== targetId) return;
      setChainError(err instanceof Error ? err.message : String(err));
    } finally {
      if (chainAbortRef.current === controller) chainAbortRef.current = null;
      if (!controller.signal.aborted && activeAnimeIdRef.current === targetId) {
        setLoadingChain(false);
      }
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      labelledBy={titleId}
      closeOnEscape={!editing}
      scrollKey={animeId}
      headerActions={
        <div className="flex items-center gap-2">
          <span className="truncate font-display text-sm font-semibold text-muted">
            {detail ? displayTitle(detail) : 'Ficha del anime'}
          </span>
          {anilistUrl && (
            <a
              href={anilistUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-muted transition hover:bg-surface-2 hover:text-text"
            >
              AniList
              <Icon name="external" className="size-3.5" />
            </a>
          )}
        </div>
      }
    >
      {detailQuery.isPending ? (
        <DetailSkeleton titleId={titleId} />
      ) : detailQuery.isError ? (
        <div className="space-y-4 p-5 text-center">
          <h2 id={titleId} className="font-display text-xl font-semibold">
            No se pudo cargar la ficha
          </h2>
          <RateLimitNotice />
          <p role="alert" className="text-sm text-muted">
            {detailQuery.error?.message ?? 'Error al consultar AniList.'}
          </p>
          <div className="flex justify-center gap-3">
            <Button
              variant="primary"
              className="px-4 tabular-nums"
              disabled={seconds > 0}
              onClick={() => void detailQuery.refetch()}
            >
              {seconds > 0 ? `Reintentando en ${seconds} s` : 'Reintentar'}
            </Button>
            <Button onClick={onClose}>Cerrar</Button>
          </div>
        </div>
      ) : (
        detail && (
          <DetailBody
            detail={detail}
            titleId={titleId}
            chain={chain}
            chainExpanded={expandedChain !== null}
            loadingChain={loadingChain}
            chainError={chainError}
            onExpandChain={() => void handleExpandChain()}
            relationGroups={relationGroups}
            whereToWatch={{
              platforms: watchPlatforms,
              crunchyrollChecking: extension.status === 'ready' && crConfirmQuery.isPending,
              crunchyrollDubNote: crDubNote,
              tmdbSources: whereToWatchQuery.data?.sources ?? null,
              tmdbMatch: whereToWatchQuery.data?.match ?? null,
              tmdbCandidates: whereToWatchQuery.data?.candidates ?? [],
              tmdbLoading:
                tmdb.connected && !tmdb.invalid && tmdbSupported && whereToWatchQuery.isPending,
              tmdbConnected: tmdb.connected,
              tmdbInvalid: tmdb.invalid,
              tmdbSupported,
              onSelectCandidate: handleSelectCandidate,
              onRejectMatch: handleRejectMatch,
              onOpenSettings,
              manualPicker,
            }}
            editing={editing}
            editorBusy={editorBusy}
            actionBusy={actionBusy}
            actionError={actionError}
            expandedSynopsis={expandedSynopsis}
            onToggleSynopsis={() => setExpandedSynopsis((v) => !v)}
            onToggleEditing={() => setEditing((open) => editorBusy || !open)}
            onCloseEditing={() => setEditing(false)}
            onEditorBusyChange={setEditorBusy}
            onPlan={handlePlan}
            onStart={handleStart}
            onWatched={handleWatched}
            onIncrement={handleIncrement}
            onSaveProgress={handleSaveProgress}
          />
        )
      )}
    </Sheet>
  );
}

function DetailBody({
  detail,
  titleId,
  chain,
  chainExpanded,
  loadingChain,
  chainError,
  onExpandChain,
  relationGroups,
  whereToWatch,
  editing,
  editorBusy,
  actionBusy,
  actionError,
  expandedSynopsis,
  onToggleSynopsis,
  onToggleEditing,
  onCloseEditing,
  onEditorBusyChange,
  onPlan,
  onStart,
  onWatched,
  onIncrement,
  onSaveProgress,
}: {
  detail: MediaDetail;
  titleId: string;
  chain: SeasonChain | null;
  chainExpanded: boolean;
  loadingChain: boolean;
  chainError: string | null;
  onExpandChain: () => void;
  relationGroups: ReturnType<typeof groupRelations>;
  whereToWatch: WhereToWatchProps;
  editing: boolean;
  editorBusy: boolean;
  actionBusy: string | null;
  actionError: string | null;
  expandedSynopsis: boolean;
  onToggleSynopsis: () => void;
  onToggleEditing: () => void;
  onCloseEditing: () => void;
  onEditorBusyChange: (busy: boolean) => void;
  onPlan: () => void;
  onStart: () => void;
  onWatched: () => void;
  onIncrement: () => void;
  onSaveProgress: (update: ProgressUpdate) => Promise<void>;
}) {
  const title = displayTitle(detail);
  const subtitle = detail.title.romaji && detail.title.romaji !== title ? detail.title.romaji : null;
  const banner = providerLink(detail.bannerImage)?.href ?? null;
  const cover = providerLink(detail.coverImage.extraLarge ?? detail.coverImage.large)?.href ?? null;
  const glowColor = safeHexColor(detail.coverImage.color) ?? '#7c5cff';
  const glowTint = hexToRgba(glowColor, 0.22);
  const trailer = providerLink(detail.trailerUrl, 'youtube')?.href ?? null;
  const entry = detail.mediaListEntry;
  const entryChip = listStatusChip(entry?.status);

  const released = releasedEpisodes(detail);
  const progress = entry?.progress ?? 0;
  const nextNumber = progress + 1;
  const finished = detail.episodes !== null && progress >= detail.episodes;
  const caughtUp = released !== null && progress >= released && detail.nextAiringEpisode !== null;

  const metaParts = [
    formatLabel(detail.format),
    seasonLabel(detail.season, detail.seasonYear),
    detail.episodes !== null ? plural(detail.episodes, 'episodio') : null,
    statusLabel(detail.status),
  ].filter((p): p is string => Boolean(p));

  const longSynopsis = detail.synopsis.length > 360;
  const showChain = chain !== null && (chain.items.length > 1 || chain.pendingIds.length > 0);
  const recs = detail.recommendations.slice(0, 6);

  return (
    <div>
      {/* Hero con banner + portada */}
      <div className="relative">
        <div className="relative h-36 overflow-hidden bg-surface sm:h-44">
          {banner ? (
            <img src={banner} alt="" className="h-full w-full object-cover" />
          ) : (
            <div
              aria-hidden="true"
              data-hero-fallback=""
              className="h-full w-full"
              style={{
                backgroundImage: `radial-gradient(circle at 25% 30%, ${glowTint}, transparent 68%), linear-gradient(180deg, #131626, #0b0d17)`,
              }}
            />
          )}
          <div className="absolute inset-0 bg-linear-to-t from-bg via-bg/45 to-black/20" />
        </div>

        <div className="relative -mt-16 flex items-end gap-4 px-4 sm:px-5">
          <div className="relative w-24 shrink-0 sm:w-28">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-2 rounded-2xl opacity-30 blur-xl"
              style={{ backgroundColor: glowColor }}
            />
            <Poster src={cover} />
          </div>

          <div className="min-w-0 flex-1 pb-1">
            <div className="flex flex-wrap items-center gap-2">
              {detail.averageScore !== null && (
                <span className="inline-flex items-center rounded-md border border-line bg-surface px-2 py-0.5 text-xs font-semibold text-text tabular-nums">
                  ★ {detail.averageScore}
                </span>
              )}
              {entryChip && (
                <span
                  className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${LIST_CHIP_TONE[entryChip.tone]}`}
                >
                  {entryChip.label}
                </span>
              )}
            </div>
            <h2 id={titleId} className="mt-1.5 font-display text-xl leading-tight font-semibold text-text sm:text-2xl">
              {title}
            </h2>
            {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
          </div>
        </div>
      </div>

      <div className="space-y-6 px-4 pt-4 sm:px-5">
        <RateLimitNotice />

        {/* Metadatos, géneros, estudios y tráiler */}
        <div className="space-y-3">
          {metaParts.length > 0 && <p className="text-sm text-muted tabular-nums">{metaParts.join(' · ')}</p>}

          {detail.nextAiringEpisode && (
            <p className="text-sm font-medium text-accent tabular-nums">
              Ep {detail.nextAiringEpisode.episode} sale en {timeUntil(detail.nextAiringEpisode.timeUntilAiring)}
            </p>
          )}

          {detail.genres.length > 0 && (
            <ul className="flex flex-wrap gap-1.5" aria-label="Géneros">
              {detail.genres.map((g) => (
                <li
                  key={g}
                  className="rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-medium text-text/90"
                >
                  {genreLabel(g)}
                </li>
              ))}
            </ul>
          )}

          {detail.studios.length > 0 && (
            <p className="text-sm text-muted">
              <span className="font-medium text-text">
                {detail.studios.length === 1 ? 'Estudio:' : 'Estudios:'}
              </span>{' '}
              {detail.studios.join(', ')}
            </p>
          )}

          {trailer && (
            <div>
              <a
                href={trailer}
                target="_blank"
                rel="noopener noreferrer"
                className={`${buttonStyle('secondary')} inline-flex`}
              >
                <Icon name="play" className="size-4 text-accent" />
                Ver tráiler en YouTube
                <Icon name="external" className="size-3.5 text-muted" />
              </a>
            </div>
          )}
        </div>

        {/* Acciones de lista */}
        <section aria-label="Tu lista" className="space-y-3 rounded-2xl border border-line bg-surface p-4">
          {entry ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm tabular-nums">
                  {entryChip && (
                    <span
                      className={`inline-flex items-center rounded-lg border px-2 py-0.5 text-xs font-semibold ${LIST_CHIP_TONE[entryChip.tone]}`}
                    >
                      {entryChip.label}
                    </span>
                  )}
                  <span className="text-text">
                    <b>{progress}</b> <span className="text-muted">/ {detail.episodes ?? '?'} eps</span>
                  </span>
                </div>
                {entry.status === 'COMPLETED' && (
                  <Button onClick={onToggleEditing} disabled={editorBusy || actionBusy !== null} aria-expanded={editing}>
                    <Icon name="edit" className="size-4" />
                    Editar progreso
                  </Button>
                )}
              </div>

              {entry.status === 'PLANNING' ? (
                <div className="flex flex-wrap gap-2">
                  <Button variant="primary" onClick={onStart} disabled={actionBusy !== null || editorBusy}>
                    {actionBusy === 'start' ? 'Guardando…' : 'Empezar a verlo'}
                  </Button>
                  <Button onClick={onWatched} disabled={actionBusy !== null || editorBusy}>
                    {actionBusy === 'watched' ? 'Guardando…' : 'Ya lo vi'}
                  </Button>
                  <Button onClick={onToggleEditing} disabled={editorBusy || actionBusy !== null} aria-expanded={editing}>
                    <Icon name="edit" className="size-4" />
                    Editar progreso
                  </Button>
                </div>
              ) : entry.status !== 'COMPLETED' ? (
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    variant="primary"
                    onClick={onIncrement}
                    disabled={actionBusy !== null || editorBusy || finished || caughtUp}
                    className="px-2.5"
                  >
                    <Icon name="check" className="size-4 shrink-0" />
                    <span className="truncate">
                      {actionBusy === 'increment'
                        ? 'Guardando…'
                        : finished
                          ? 'Terminado'
                          : caughtUp
                            ? 'Al día'
                            : `Vi el ep ${nextNumber}`}
                    </span>
                  </Button>
                  <Button
                    onClick={onToggleEditing}
                    disabled={editorBusy || actionBusy !== null}
                    aria-expanded={editing}
                    aria-label="Editar progreso"
                    className="px-2.5"
                  >
                    <Icon name="edit" className="size-4 shrink-0" />
                    <span>Editar<span className="hidden sm:inline"> progreso</span></span>
                  </Button>
                </div>
              ) : null}
            </>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" onClick={onPlan} disabled={actionBusy !== null || editorBusy}>
                {actionBusy === 'plan' ? 'Guardando…' : 'Quiero verlo'}
              </Button>
              <Button onClick={onStart} disabled={actionBusy !== null || editorBusy}>
                {actionBusy === 'start' ? 'Guardando…' : 'Empezar a verlo'}
              </Button>
              <Button onClick={onWatched} disabled={actionBusy !== null || editorBusy}>
                {actionBusy === 'watched' ? 'Guardando…' : 'Ya lo vi'}
              </Button>
            </div>
          )}

          {editing && (
            <ProgressEditor
              media={detail}
              progress={progress}
              onSave={onSaveProgress}
              onClose={onCloseEditing}
              onBusyChange={onEditorBusyChange}
            />
          )}

          {actionError && (
            <p role="alert" className="text-xs text-red-300">
              No se pudo guardar: {actionError}
            </p>
          )}
        </section>

        {/* Dónde verlo */}
        <WhereToWatch key={detail.id} {...whereToWatch} />

        {/* Sinopsis (HTML ya saneado por sanitizeSynopsis en core: solo <br>, <i>, <b>) */}
        {detail.synopsis && (
          <section aria-label="Sinopsis" className="space-y-2">
            <h3 className="font-display text-base font-semibold text-text">Sinopsis</h3>
            <div
              className={`text-sm leading-relaxed text-text/90 [&_b]:font-semibold [&_i]:italic ${
                longSynopsis && !expandedSynopsis ? 'line-clamp-5' : ''
              }`}
              dangerouslySetInnerHTML={{ __html: detail.synopsis }}
            />
            {longSynopsis && (
              <button
                type="button"
                onClick={onToggleSynopsis}
                className="inline-flex min-h-11 items-center text-sm font-semibold text-accent hover:underline"
              >
                {expandedSynopsis ? 'Ver menos' : 'Leer sinopsis completa'}
              </button>
            )}
          </section>
        )}

        {/* Temporadas en orden */}
        {showChain && chain && (
          <section aria-label="Temporadas" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-base font-semibold text-text">Temporadas</h3>
              {!chainExpanded && chain.pendingIds.length > 0 && (
                <Button onClick={onExpandChain} disabled={loadingChain} className="text-xs">
                  {loadingChain ? 'Cargando cadena…' : 'Ver toda la cadena'}
                </Button>
              )}
            </div>

            {chainExpanded && chain.pendingIds.length > 0 && (
              <p className="text-xs text-muted">
                Hay más entregas en la cadena; abrí la primera o la última para seguir viéndolas.
              </p>
            )}

            {chainError && (
              <p role="alert" className="text-xs text-red-300">
                No se pudo cargar toda la cadena: {chainError}
              </p>
            )}

            <ol className="space-y-2">
              {chain.items.map((node, index) => {
                const isCurrent = node.id === detail.id;
                const nodeTitle = displayTitle(node);
                const nodeMeta = [
                  seasonLabel(node.season, node.seasonYear),
                  formatLabel(node.format),
                  node.episodes !== null ? plural(node.episodes, 'ep') : null,
                ]
                  .filter(Boolean)
                  .join(' · ');
                const nodeChip = listStatusChip(node.mediaListEntry?.status);
                const nodeCover = providerLink(node.coverImage?.large)?.href ?? null;

                const inner = (
                  <div className="flex items-center gap-3">
                    <span
                      className={`inline-flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums ${
                        isCurrent ? 'bg-accent-strong text-white' : 'bg-surface-2 text-muted'
                      }`}
                    >
                      {index + 1}
                    </span>
                    <div className="relative aspect-[2/3] w-10 shrink-0 overflow-hidden rounded-md border border-line bg-surface-2">
                      {nodeCover ? (
                        <img src={nodeCover} alt="" loading="lazy" className="h-full w-full object-cover" />
                      ) : (
                        <Icon name="watching" className="absolute inset-0 m-auto size-4 text-muted" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 font-display text-sm leading-snug font-semibold text-text">
                        {nodeTitle}
                      </p>
                      {nodeMeta && <p className="text-xs text-muted tabular-nums">{nodeMeta}</p>}
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      {isCurrent && (
                        <span className="rounded-md bg-accent-strong px-2 py-0.5 text-xs font-semibold text-white">
                          Estás acá
                        </span>
                      )}
                      {nodeChip && (
                        <span
                          className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${LIST_CHIP_TONE[nodeChip.tone]}`}
                        >
                          {nodeChip.label}
                        </span>
                      )}
                    </div>
                  </div>
                );

                return (
                  <li key={node.id}>
                    {isCurrent ? (
                      <div
                        aria-current="true"
                        className="rounded-xl border border-accent/60 bg-surface p-2.5"
                      >
                        {inner}
                      </div>
                    ) : (
                      <a
                        href={animeHref(node.id)}
                        className="block rounded-xl border border-line bg-surface p-2.5 transition-colors hover:border-surface-3 hover:bg-surface-2/60"
                      >
                        {inner}
                      </a>
                    )}
                  </li>
                );
              })}
            </ol>
          </section>
        )}

        {/* Relaciones agrupadas */}
        {relationGroups.length > 0 && (
          <section aria-label="Relacionados" className="space-y-4">
            <h3 className="font-display text-base font-semibold text-text">Relacionados</h3>
            {relationGroups.map((group) => (
              <div key={`${group.relationType}-${group.isAnime ? 'anime' : 'other'}`} className="space-y-2">
                <h4 className="text-xs font-semibold tracking-wide text-muted uppercase">
                  {group.label}
                  {!group.isAnime ? ' · Lectura' : ''}
                </h4>
                <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {group.items.map((node) => (
                    <li key={node.id} className="min-w-0">
                      <RelationCard node={node} isAnime={group.isAnime} />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        )}

        {/* 6 Recomendaciones */}
        {recs.length > 0 && (
          <section aria-label="Recomendaciones similares" className="space-y-3">
            <h3 className="font-display text-base font-semibold text-text">También te puede gustar</h3>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {recs.map((rec) => (
                <MediaPosterCard key={rec.id} media={rec} layout="grid" />
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

function RelationCard({ node, isAnime }: { node: RelationNode; isAnime: boolean }) {
  const title = displayTitle(node);
  const cover = providerLink(node.coverImage?.large)?.href ?? null;
  const meta = [formatLabel(node.format), node.seasonYear ? String(node.seasonYear) : null].filter(Boolean).join(' · ');
  const chip = isAnime ? listStatusChip(node.mediaListEntry?.status) : null;

  const content = (
    <div className="flex h-full items-center gap-2.5">
      <div className="relative aspect-[2/3] w-11 shrink-0 overflow-hidden rounded-md border border-line bg-surface-2">
        {cover ? (
          <img src={cover} alt="" loading="lazy" className="h-full w-full object-cover" />
        ) : (
          <Icon name="watching" className="absolute inset-0 m-auto size-4 text-muted" />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 font-display text-sm leading-snug font-semibold text-text">{title}</p>
        {meta && <p className="mt-0.5 text-xs text-muted">{meta}</p>}
        {chip && (
          <span
            className={`mt-1 inline-flex rounded-md border px-1.5 py-0.5 text-[11px] font-semibold ${LIST_CHIP_TONE[chip.tone]}`}
          >
            {chip.label}
          </span>
        )}
      </div>
    </div>
  );

  if (isAnime) {
    return (
      <a
        href={animeHref(node.id)}
        className="block h-full rounded-xl border border-line bg-surface p-2 transition-colors hover:border-surface-3 hover:bg-surface-2/60"
      >
        {content}
      </a>
    );
  }

  return <div className="h-full rounded-xl border border-line bg-surface p-2">{content}</div>;
}

function DetailSkeleton({ titleId }: { titleId: string }) {
  return (
    <div role="status" className="space-y-5 p-4 sm:p-5">
      <h2 id={titleId} className="sr-only">
        Cargando ficha del anime
      </h2>
      <RateLimitNotice />
      <p className="text-sm text-muted">Cargando ficha del anime…</p>
      <div aria-hidden="true" className="space-y-4">
        <div className="h-36 animate-pulse rounded-2xl bg-surface" />
        <div className="flex gap-4">
          <div className="aspect-[2/3] w-24 shrink-0 animate-pulse rounded-xl bg-surface" />
          <div className="flex-1 space-y-2 pt-2">
            <div className="h-6 w-3/4 animate-pulse rounded-lg bg-surface" />
            <div className="h-4 w-1/2 animate-pulse rounded-lg bg-surface" />
          </div>
        </div>
        <div className="h-24 animate-pulse rounded-2xl bg-surface" />
        <div className="h-28 animate-pulse rounded-2xl bg-surface" />
      </div>
    </div>
  );
}
