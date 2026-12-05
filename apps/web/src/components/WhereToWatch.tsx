import type { TmdbCandidate, TmdbMatchRecord, WatchChip, WatchSources } from '@anime-tracker/core';
import { useState, type FormEvent, type ReactNode } from 'react';
import type { WatchPlatformItem } from '../discover.ts';
import { providerLink } from '../providerLink.ts';
import { safeTmdbImageUrl, safeWatchChipUrl } from '../tmdb.ts';
import Button from './ui/Button.tsx';
import Icon from './ui/Icon.tsx';

export interface ManualPickerState {
  open: boolean;
  query: string;
  loading: boolean;
  error: string | null;
  results: TmdbCandidate[];
  onQueryChange: (next: string) => void;
  onSearch: () => void;
  onChooseNone: () => void;
  onCancel: () => void;
}

export interface WhereToWatchProps {
  platforms: WatchPlatformItem[];
  crunchyrollChecking?: boolean;
  crunchyrollDubNote?: string | null;
  /** Datos de TMDB región AR (fase 5). Si viene con source === 'tmdb', reemplaza el respaldo AniList. */
  tmdbSources?: WatchSources | null;
  tmdbMatch?: TmdbMatchRecord | null;
  tmdbCandidates?: TmdbCandidate[];
  tmdbLoading?: boolean;
  tmdbConnected?: boolean;
  tmdbInvalid?: boolean;
  tmdbSupported?: boolean;
  onSelectCandidate?: (candidate: TmdbCandidate) => void;
  onRejectMatch?: () => void;
  onOpenSettings?: () => void;
  manualPicker?: ManualPickerState;
  /** Slot explícito opcional para pruebas o futuras extensiones. */
  tmdbSection?: ReactNode;
  sourceNote?: string;
}

export default function WhereToWatch({
  platforms,
  crunchyrollChecking = false,
  crunchyrollDubNote = null,
  tmdbSources = null,
  tmdbMatch = null,
  tmdbCandidates = [],
  tmdbLoading = false,
  tmdbConnected = false,
  tmdbInvalid = false,
  tmdbSupported = true,
  onSelectCandidate,
  onRejectMatch,
  onOpenSettings,
  manualPicker,
  tmdbSection,
  sourceNote,
}: WhereToWatchProps) {
  const [showCandidates, setShowCandidates] = useState(false);

  const isTmdbActive = tmdbSources?.source === 'tmdb';
  const hasCrConfirmed = platforms.some((p) => p.confirmedInAccount);
  const hasOtherSources = platforms.some((p) => !p.confirmedInAccount);

  const defaultFallbackNote =
    hasCrConfirmed && !hasOtherSources
      ? 'Confirmado en tu cuenta de Crunchyroll.'
      : hasCrConfirmed
        ? 'Según AniList (puede no estar disponible en Argentina) y tu cuenta de Crunchyroll.'
        : 'Según AniList; puede no estar disponible en Argentina.';

  const statusText = tmdbLoading
    ? 'Consultando TMDB…'
    : crunchyrollChecking
      ? 'Verificando Crunchyroll…'
      : null;

  const renderedTmdbSection =
    tmdbSection ??
    (isTmdbActive && tmdbSources ? (
      <TmdbRegionSection
        sources={tmdbSources}
        match={tmdbMatch}
        crunchyrollDubNote={crunchyrollDubNote}
        onRejectMatch={onRejectMatch}
      />
    ) : null);

  return (
    <section
      aria-label="Dónde verlo"
      data-watch-source={renderedTmdbSection ? 'tmdb' : 'anilist-fallback'}
      className="space-y-3 rounded-2xl border border-line bg-surface p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display text-base font-semibold text-text">
          Dónde verlo
          {isTmdbActive && tmdbSources?.wholeSeries && (
            <span className="ml-1.5 font-sans text-xs font-normal text-muted">(la serie)</span>
          )}
        </h3>
        {statusText && <span className="text-xs text-muted">{statusText}</span>}
      </div>

      {manualPicker?.open ? (
        <ManualMatchPicker
          picker={manualPicker}
          onSelect={(candidate) => onSelectCandidate?.(candidate)}
        />
      ) : renderedTmdbSection ? (
        renderedTmdbSection
      ) : (
        <>
          {platforms.length > 0 ? (
            <ul className="flex flex-wrap gap-2">
              {platforms.map((platform) => {
                const content = (
                  <>
                    <Icon name="play" className="size-3.5 shrink-0 text-accent" />
                    <span className="inline-flex items-center gap-1.5 font-semibold text-text">
                      {platform.label}
                      {platform.url && <Icon name="external" className="size-3.5 shrink-0 text-muted" />}
                    </span>
                    {platform.confirmedInAccount && (
                      <span className="rounded-md bg-bg px-1.5 py-0.5 text-xs font-semibold text-success">
                        Confirmado en tu cuenta
                      </span>
                    )}
                    {platform.dubNote && (
                      <span className="rounded-md bg-bg px-1.5 py-0.5 text-xs font-medium text-accent">
                        {platform.dubNote}
                      </span>
                    )}
                  </>
                );

                return (
                  <li key={platform.id} className="max-w-full">
                    {platform.url ? (
                      <a
                        href={platform.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-11 max-w-full flex-wrap items-center gap-2 rounded-xl border border-line bg-surface-2 px-3 py-1.5 text-sm transition hover:border-surface-3 hover:bg-surface-3"
                      >
                        {content}
                      </a>
                    ) : (
                      <span className="inline-flex min-h-11 max-w-full flex-wrap items-center gap-2 rounded-xl border border-line bg-surface-2 px-3 py-1.5 text-sm">
                        {content}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-muted">AniList no informa plataformas disponibles para este título.</p>
          )}

          {tmdbCandidates.length > 0 && onSelectCandidate && (
            <div className="space-y-2 rounded-xl border border-line bg-bg/70 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-muted">
                  {tmdbCandidates.length === 1
                    ? 'Hay un resultado parecido en TMDB.'
                    : 'Hay varios resultados parecidos en TMDB.'}
                </p>
                <button
                  type="button"
                  aria-expanded={showCandidates}
                  onClick={() => setShowCandidates((v) => !v)}
                  className="inline-flex min-h-11 items-center rounded-lg px-2 text-xs font-semibold text-accent hover:bg-surface-2 sm:min-h-8"
                >
                  {showCandidates
                    ? 'Ocultar opciones'
                    : tmdbCandidates.length === 1
                      ? '¿Es este?'
                      : '¿Es alguno de estos?'}
                </button>
              </div>
              {showCandidates && (
                <CandidateList
                  candidates={tmdbCandidates.slice(0, 3)}
                  onSelect={(candidate) => {
                    setShowCandidates(false);
                    onSelectCandidate(candidate);
                  }}
                />
              )}
            </div>
          )}

          {tmdbConnected && !tmdbInvalid && tmdbSupported && tmdbMatch?.kind === 'none' && onRejectMatch && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
              <span>No se encontró coincidencia automática en TMDB.</span>
              <button
                type="button"
                onClick={onRejectMatch}
                className="inline-flex min-h-11 items-center rounded-lg px-2 font-semibold text-accent hover:bg-surface-2 sm:min-h-8"
              >
                Elegir en TMDB
              </button>
            </div>
          )}

          <p className="text-xs text-muted">{sourceNote ?? defaultFallbackNote}</p>

          {tmdbInvalid ? (
            <p role="alert" className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-warning">
              <span>Token de TMDB inválido.</span>
              {onOpenSettings && (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="inline-flex min-h-6 items-center font-semibold text-accent underline-offset-2 hover:underline"
                >
                  Revisar en Ajustes
                </button>
              )}
            </p>
          ) : !tmdbConnected ? (
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
              <span>Conectá TMDB en Ajustes para ver qué hay en Argentina.</span>
              {onOpenSettings && (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="inline-flex min-h-6 items-center font-semibold text-accent underline-offset-2 hover:underline"
                >
                  Ir a Ajustes
                </button>
              )}
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}

function TmdbRegionSection({
  sources,
  match,
  crunchyrollDubNote,
  onRejectMatch,
}: {
  sources: WatchSources;
  match: TmdbMatchRecord | null;
  crunchyrollDubNote: string | null;
  onRejectMatch?: () => void;
}) {
  const attributionUrl = sources.attribution.url ? providerLink(sources.attribution.url, 'justwatch')?.href ?? null : null;
  const matchedTitle = match && (match.kind === 'auto' || match.kind === 'manual') ? match : null;

  return (
    <div className="space-y-3">
      {sources.included.length > 0 && (
        <ProviderGroup
          title="Incluido en"
          chips={sources.included}
          crunchyrollDubNote={crunchyrollDubNote}
        />
      )}

      {sources.free.length > 0 && (
        <ProviderGroup
          title="Gratis / con anuncios"
          chips={sources.free}
          crunchyrollDubNote={crunchyrollDubNote}
        />
      )}

      {sources.notice && <p className="text-sm text-muted">{sources.notice}</p>}

      {sources.rentOrBuy.length > 0 && (
        <details className="rounded-xl border border-line bg-bg/60 px-3 py-2">
          <summary className="flex min-h-11 items-center text-xs font-semibold text-muted hover:text-text">
            Alquiler o compra ({sources.rentOrBuy.length})
          </summary>
          <div className="pt-2 pb-1">
            <ChipList chips={sources.rentOrBuy} crunchyrollDubNote={crunchyrollDubNote} />
          </div>
        </details>
      )}

      {sources.otherRegions.length > 0 && (
        <details className="rounded-xl border border-line bg-bg/60 px-3 py-2">
          <summary className="flex min-h-11 items-center text-xs font-semibold text-muted hover:text-text">
            Otras regiones ({sources.otherRegions.length})
          </summary>
          <div className="pt-2 pb-1">
            <ChipList chips={sources.otherRegions} crunchyrollDubNote={crunchyrollDubNote} />
          </div>
        </details>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/70 pt-2.5 text-xs text-muted">
        <div>
          {attributionUrl ? (
            <a
              href={attributionUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-6 items-center gap-1 text-muted underline-offset-2 hover:text-text hover:underline"
            >
              {sources.attribution.text}
              <Icon name="external" className="size-3" />
            </a>
          ) : (
            <span>{sources.attribution.text}</span>
          )}
        </div>

        {matchedTitle && onRejectMatch && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-muted">
              {matchedTitle.name}
              {matchedTitle.year ? ` (${matchedTitle.year})` : ''}
            </span>
            <button
              type="button"
              onClick={onRejectMatch}
              className="inline-flex min-h-11 items-center rounded-lg px-2 font-semibold text-accent hover:bg-surface-2 sm:min-h-8"
            >
              No es este
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function ProviderGroup({
  title,
  chips,
  crunchyrollDubNote,
}: {
  title: string;
  chips: WatchChip[];
  crunchyrollDubNote: string | null;
}) {
  return (
    <div className="space-y-1.5">
      <h4 className="text-xs font-semibold text-muted">{title}</h4>
      <ChipList chips={chips} crunchyrollDubNote={crunchyrollDubNote} />
    </div>
  );
}

function ChipList({ chips, crunchyrollDubNote }: { chips: WatchChip[]; crunchyrollDubNote: string | null }) {
  return (
    <ul className="flex flex-wrap gap-2">
      {chips.map((chip) => {
        const safeUrl = safeWatchChipUrl(chip.url, chip.name);
        const safeLogo = safeTmdbImageUrl(chip.logoUrl);
        const dubNote = chip.confirmedInAccount && chip.key === 'crunchyroll' ? crunchyrollDubNote : null;
        const content = (
          <>
            {safeLogo ? (
              <img src={safeLogo} alt="" loading="lazy" className="size-5 shrink-0 rounded object-cover" />
            ) : (
              <Icon name="play" className="size-3.5 shrink-0 text-accent" />
            )}
            <span className="inline-flex items-center gap-1.5 font-semibold text-text">
              {chip.name}
              {safeUrl && <Icon name="external" className="size-3.5 shrink-0 text-muted" />}
            </span>
            {chip.confirmedInAccount && (
              <span className="rounded-md bg-bg px-1.5 py-0.5 text-xs font-semibold text-success">
                Confirmado en tu cuenta
              </span>
            )}
            {dubNote && (
              <span className="rounded-md bg-bg px-1.5 py-0.5 text-xs font-medium text-accent">{dubNote}</span>
            )}
          </>
        );

        return (
          <li key={chip.key} className="max-w-full">
            {safeUrl ? (
              <a
                href={safeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 max-w-full flex-wrap items-center gap-2 rounded-xl border border-line bg-surface-2 px-3 py-1.5 text-sm transition hover:border-surface-3 hover:bg-surface-3"
              >
                {content}
              </a>
            ) : (
              <span className="inline-flex min-h-11 max-w-full flex-wrap items-center gap-2 rounded-xl border border-line bg-surface-2 px-3 py-1.5 text-sm">
                {content}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function CandidateList({
  candidates,
  onSelect,
}: {
  candidates: TmdbCandidate[];
  onSelect: (candidate: TmdbCandidate) => void;
}) {
  return (
    <ul className="space-y-2">
      {candidates.map((candidate) => {
        const poster = safeTmdbImageUrl(candidate.posterUrl);
        const altName =
          candidate.originalName && candidate.originalName !== candidate.name ? candidate.originalName : null;

        return (
          <li key={`${candidate.mediaType}:${candidate.id}`}>
            <button
              type="button"
              onClick={() => onSelect(candidate)}
              className="flex min-h-11 w-full items-center gap-3 rounded-xl border border-line bg-surface p-2 text-left transition hover:border-accent/60 hover:bg-surface-2"
            >
              <div className="relative aspect-[2/3] w-9 shrink-0 overflow-hidden rounded-md border border-line bg-surface-2">
                {poster ? (
                  <img src={poster} alt="" loading="lazy" className="h-full w-full object-cover" />
                ) : (
                  <Icon name="watching" className="absolute inset-0 m-auto size-4 text-muted" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-display text-sm font-semibold text-text">{candidate.name}</p>
                <p className="truncate text-xs text-muted">
                  {[candidate.year ? String(candidate.year) : null, candidate.mediaType === 'movie' ? 'Película' : 'Serie', altName]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
              <span className="shrink-0 text-xs font-semibold text-accent">Elegir</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function ManualMatchPicker({
  picker,
  onSelect,
}: {
  picker: ManualPickerState;
  onSelect: (candidate: TmdbCandidate) => void;
}) {
  const submit = (e: FormEvent) => {
    e.preventDefault();
    picker.onSearch();
  };

  return (
    <div className="space-y-3 rounded-xl border border-line bg-bg/70 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold text-text">Elegir coincidencia en TMDB</p>
        <button
          type="button"
          onClick={picker.onCancel}
          className="inline-flex min-h-11 items-center rounded-lg px-2 text-xs font-semibold text-muted hover:bg-surface-2 hover:text-text sm:min-h-8"
        >
          Cancelar
        </button>
      </div>

      <form onSubmit={submit} className="flex flex-wrap gap-2">
        <input
          type="text"
          aria-label="Buscar título en TMDB"
          value={picker.query}
          onChange={(e) => picker.onQueryChange(e.target.value)}
          placeholder="Título en inglés o japonés…"
          className="min-h-11 min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 text-sm text-text placeholder:text-muted focus:border-accent focus:outline-none"
        />
        <Button type="submit" disabled={picker.loading || picker.query.trim().length < 2}>
          {picker.loading ? 'Buscando…' : 'Buscar'}
        </Button>
      </form>

      {picker.error && (
        <p role="alert" className="text-xs text-red-300">
          {picker.error}
        </p>
      )}

      {picker.loading ? (
        <p role="status" className="text-xs text-muted">
          Buscando candidatos en TMDB…
        </p>
      ) : picker.results.length > 0 ? (
        <CandidateList candidates={picker.results} onSelect={onSelect} />
      ) : (
        <p className="text-xs text-muted">Sin resultados en TMDB para esa búsqueda.</p>
      )}

      <div className="pt-1">
        <button
          type="button"
          onClick={picker.onChooseNone}
          className="inline-flex min-h-11 items-center rounded-lg px-2 text-xs font-semibold text-muted hover:bg-surface-2 hover:text-text sm:min-h-8"
        >
          Ninguno · usar AniList
        </button>
      </div>
    </div>
  );
}
