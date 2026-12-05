import type { ReactNode } from 'react';
import type { WatchPlatformItem } from '../discover.ts';
import Icon from './ui/Icon.tsx';

export interface WhereToWatchProps {
  platforms: WatchPlatformItem[];
  crunchyrollChecking?: boolean;
  /** Espacio reservado para los proveedores de TMDB región AR (fase 5). */
  tmdbSection?: ReactNode;
  sourceNote?: string;
}

export default function WhereToWatch({
  platforms,
  crunchyrollChecking = false,
  tmdbSection,
  sourceNote,
}: WhereToWatchProps) {
  const hasCrConfirmed = platforms.some((p) => p.confirmedInAccount);
  const hasOtherSources = platforms.some((p) => !p.confirmedInAccount);

  const defaultSourceNote =
    hasCrConfirmed && !hasOtherSources
      ? 'Confirmado en tu cuenta de Crunchyroll.'
      : hasCrConfirmed
        ? 'Según AniList (puede no estar disponible en Argentina) y tu cuenta de Crunchyroll.'
        : 'Según AniList; puede no estar disponible en Argentina.';

  return (
    <section
      aria-label="Dónde verlo"
      data-watch-source={tmdbSection ? 'tmdb' : 'anilist-fallback'}
      className="space-y-3 rounded-2xl border border-line bg-surface p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-display text-base font-semibold text-text">Dónde verlo</h3>
        {crunchyrollChecking && <span className="text-xs text-muted">Verificando Crunchyroll…</span>}
      </div>

      {tmdbSection}

      {!tmdbSection && (
        <>
          {platforms.length > 0 ? (
            <ul className="flex flex-wrap gap-2">
              {platforms.map((platform) => {
                const content = (
                  <>
                    <Icon name="play" className="size-3.5 shrink-0 text-accent" />
                    <span className="font-semibold text-text">{platform.label}</span>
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
                    {platform.url && <Icon name="external" className="size-3.5 shrink-0 text-muted" />}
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
        </>
      )}

      <p className="text-xs text-muted">{sourceNote ?? defaultSourceNote}</p>
    </section>
  );
}
