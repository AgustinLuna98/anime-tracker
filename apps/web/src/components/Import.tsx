import {
  buildImportCandidates,
  BRIDGE_LIMITS,
  mergeCrunchyrollGroups,
  displayTitle,
  fetchListProgress,
  filterPendingSaves,
  fetchMedia,
  planImport,
  saveEntries,
  searchAnime,
  type ImportCandidate,
  type Media,
  type PlannedSave,
  type WatchGroup,
} from '@anime-tracker/core';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { readNetflixFile } from '../netflixFile.ts';
import { EXTENSION_ZIP, requestCrunchyrollHistory, useExtension } from '../extension.ts';
import { formatDate, plural } from '../format.ts';
import { useSession } from '../session.tsx';
import RateLimitNotice from './RateLimitNotice.tsx';

type Source = 'netflix' | 'crunchyroll';

const SOURCE_LABEL: Record<Source, string> = { netflix: 'Netflix', crunchyroll: 'Crunchyroll' };

type Phase =
  | { name: 'upload'; error?: string }
  | { name: 'ready'; notice?: string; nextPage?: number; error?: string }
  | { name: 'fetching' }
  | { name: 'matching'; done: number; total: number }
  | { name: 'review'; error?: string }
  | { name: 'saving'; done: number; total: number }
  | { name: 'done'; saved: number; skipped: number; failed: PlannedSave[]; warning?: string };

/** Segundos aproximados por consulta a AniList (límite de 30 por minuto). */
const SECONDS_PER_REQUEST = 2.1;

export default function Import({ onDone }: { onDone: () => void }) {
  const extension = useExtension();
  const { token, viewer } = useSession();
  const queryClient = useQueryClient();
  const [phase, setPhase] = useState<Phase>({ name: 'upload' });
  const [candidates, setCandidates] = useState<ImportCandidate[]>([]);
  const [showUnmatched, setShowUnmatched] = useState(false);
  const [source, setSource] = useState<Source>('netflix');
  const [groups, setGroups] = useState<WatchGroup[]>([]);
  const [retrying, setRetrying] = useState(false);
  const matching = useRef<AbortController | null>(null);
  const readingHistory = useRef(false);
  const writing = useRef(false);
  const saving = useRef<AbortController | null>(null);
  useEffect(() => () => {
    matching.current?.abort();
    saving.current?.abort();
  }, []);

  const searchDeps = { search: (q: string) => searchAnime(q, token), fetchById: (id: number) => fetchMedia(id, token) };

  async function handleFile(file: File) {
    try {
      const selectedGroups = await readNetflixFile(file);
      setSource('netflix');
      setGroups(selectedGroups);
      setPhase({ name: 'ready' });
    } catch (err) {
      setPhase({ name: 'upload', error: (err as Error).message });
    }
  }

  async function handleCrunchyroll() {
    if (readingHistory.current) return;
    readingHistory.current = true;
    const previous = phase.name === 'ready' && phase.nextPage ? phase : null;
    const startPage = previous?.nextPage ?? 1;
    setPhase({ name: 'fetching' });
    try {
      const page = await requestCrunchyrollHistory(startPage);
      const collected = mergeCrunchyrollGroups(previous ? groups : [], page.groups);
      const partial = page.status === 'partial';
      const cursor = page.nextPage;
      const nextPage = partial && cursor !== null && Number.isInteger(cursor)
        && cursor >= startPage && cursor <= BRIDGE_LIMITS.maxHistoryPage ? cursor : undefined;
      if (!collected.length && !nextPage) {
        const error = partial ? 'La lectura se cortó antes de encontrar episodios terminados.'
          : page.status === 'empty' && !previous ? 'Tu historial de Crunchyroll está vacío.'
          : 'No encontramos episodios terminados en tu historial.';
        setPhase({ name: 'upload', error });
        return;
      }
      setSource('crunchyroll');
      setGroups(collected);
      setPhase({ name: 'ready', nextPage, notice: partial ? 'La extensión leyó una parte del historial.' : undefined });
    } catch (err) {
      const error = (err as Error).message;
      setPhase(previous ? { ...previous, error } : { name: 'upload', error });
    } finally {
      readingHistory.current = false;
    }
  }

  async function handleGroups(newGroups: WatchGroup[], from: Source) {
    matching.current?.abort();
    const controller = new AbortController();
    matching.current = controller;
    setSource(from);
    setGroups(newGroups);
    setPhase({ name: 'matching', done: 0, total: newGroups.length });
    try {
      const result = await buildImportCandidates(newGroups, searchDeps, (done, total) => {
        if (!controller.signal.aborted) setPhase({ name: 'matching', done, total });
      }, { signal: controller.signal });
      if (controller.signal.aborted) return;
      setCandidates(result);
      setPhase({ name: 'review' });
    } catch (err) {
      if (!controller.signal.aborted) setPhase({ name: 'upload', error: `Falló la búsqueda en AniList: ${(err as Error).message}` });
    }
  }

  function update(key: string, patch: Partial<ImportCandidate>) {
    setCandidates((list) => list.map((c) => (c.key === key ? { ...c, ...patch } : c)));
  }

  /** Vuelve a buscar solo los títulos cuya búsqueda falló (p. ej. por el límite de AniList). */
  async function retryFailedSearches() {
    const keys = new Set(candidates.filter((c) => c.error).map((c) => c.key));
    const controller = new AbortController();
    matching.current?.abort();
    matching.current = controller;
    setRetrying(true);
    try {
      const fresh = await buildImportCandidates(
        groups.filter((g) => keys.has(g.key)),
        searchDeps,
        undefined,
        { signal: controller.signal },
      );
      if (controller.signal.aborted) return;
      const byKey = new Map(fresh.map((c) => [c.key, c]));
      setCandidates((list) => list.map((c) => byKey.get(c.key) ?? c));
    } catch (err) {
      if (!controller.signal.aborted) setPhase({ name: 'review', error: (err as Error).message });
    } finally {
      if (!controller.signal.aborted) setRetrying(false);
    }
  }

  async function savePlans(plans: PlannedSave[], skipped: number, signal: AbortSignal, previousSaved: number) {
    if (!plans.length) {
      setPhase({ name: 'done', saved: previousSaved, skipped, failed: [] });
      return;
    }
    setPhase({ name: 'saving', done: 0, total: plans.length });
    const result = await saveEntries(
      token,
      plans.map(({ mediaId, status, progress }) => ({ mediaId, status, progress })),
      (done, total) => setPhase({ name: 'saving', done, total }),
      { signal },
    );
    if (signal.aborted) return;
    const failedIds = new Set([...result.failed.map((f) => f.input.mediaId), ...result.pending.map((p) => p.mediaId)]);
    const failedPlans = plans.filter((p) => failedIds.has(p.mediaId));
    await queryClient.invalidateQueries({ queryKey: ['watching'] });
    await queryClient.invalidateQueries({ queryKey: ['completed'] });
    setPhase({ name: 'done', saved: previousSaved + result.saved.length, skipped, failed: failedPlans, warning: result.stopped?.message });
  }

  async function runImport(previous?: Extract<Phase, { name: 'done' }>) {
    if (writing.current) return;
    writing.current = true;
    const controller = new AbortController();
    saving.current = controller;
    const selected = previous?.failed.length ?? new Set(candidates.filter((c) => c.selected && c.media).map((c) => c.media!.id)).size;
    setPhase({ name: 'saving', done: 0, total: selected });
    try {
      const existing = await fetchListProgress(token, viewer.id, { signal: controller.signal });
      if (controller.signal.aborted) return;
      let plans: PlannedSave[];
      if (previous) {
        const pending = new Set(filterPendingSaves(previous.failed, existing).map(p => p.mediaId));
        plans = previous.failed.filter(p => pending.has(p.mediaId));
      } else {
        plans = planImport(candidates, existing);
      }
      await savePlans(plans, (previous?.skipped ?? 0) + selected - plans.length, controller.signal, previous?.saved ?? 0);
    } catch (err) {
      if (controller.signal.aborted) return;
      const error = `No se pudo terminar la importación. ${(err as Error).message}`;
      setPhase(previous ? { ...previous, warning: error } : { name: 'review', error });
    } finally {
      writing.current = false;
    }
  }

  if (phase.name === 'upload')
    return <Sources extension={extension} error={phase.error} onFile={handleFile} onCrunchyroll={handleCrunchyroll} />;

  if (phase.name === 'ready') return (
    <section className="mx-auto max-w-md space-y-4 rounded-2xl border border-line bg-surface p-6 text-center">
      {phase.notice && <p role="status">{phase.notice}</p>}
      {phase.error && <p role="alert">{phase.error}</p>}
      {phase.nextPage && <button onClick={handleCrunchyroll} disabled={extension.status !== 'ready'} className="min-h-11 rounded-xl border border-line bg-surface-2 px-4 py-2 disabled:opacity-50">Continuar importación</button>}
      {groups.length > 0 ? <>
        <p>Se consultarán {plural(groups.length, 'título')} en AniList.</p>
        <button onClick={() => handleGroups(groups, source)} className="min-h-11 rounded-xl border border-line bg-surface-2 px-4 py-2">Buscar coincidencias</button>
      </> : <p>Todavía no encontramos episodios terminados.</p>}
      <button onClick={() => setPhase({ name: 'upload' })} className="min-h-11 rounded-xl px-4 py-2 text-muted hover:bg-surface-2">Cancelar</button>
    </section>
  );

  if (phase.name === 'fetching')
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-line bg-surface p-6 text-center">
        <p className="font-display text-lg font-medium">Leyendo tu historial de Crunchyroll…</p>
        <p className="mt-1 text-sm text-muted">
          Si no tenías Crunchyroll abierto, la extensión lo abre un momento en otra pestaña para conectarse.
        </p>
        <div className="mx-auto mt-5 h-2 w-40 animate-pulse rounded-full bg-accent/50" />
      </div>
    );

  if (phase.name === 'matching' || phase.name === 'saving')
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-line bg-surface p-6 text-center">
        <p className="font-display text-lg font-medium">
          {phase.name === 'matching' ? 'Buscando tus series en AniList…' : 'Guardando en tu lista…'}
        </p>
        <p className="mt-1 text-sm text-muted">
          {phase.done} de {phase.total}.{' '}
          {phase.name === 'matching' && phase.total - phase.done > 5
            ? `Quedan ≈ ${Math.max(1, Math.round(((phase.total - phase.done) * SECONDS_PER_REQUEST) / 60))} min: AniList permite pocas consultas por minuto.`
            : 'AniList limita las consultas, así que puede tardar un poco.'}
        </p>
        <div className="mt-5 h-2 overflow-hidden rounded-full bg-line">
          <div className="bg-accent-gradient h-full transition-all" style={{ width: `${(phase.done / Math.max(1, phase.total)) * 100}%` }} />
        </div>
        <RateLimitNotice />
        {phase.name === 'matching' && <button className="mt-4 px-4 py-2" onClick={() => {
          matching.current?.abort();
          setPhase({ name: 'upload' });
        }}>Cancelar búsqueda</button>}
      </div>
    );

  if (phase.name === 'done')
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-line bg-surface p-6 text-center">
        <p className="font-display text-[22px] font-semibold">{phase.failed.length ? 'Importación pendiente' : '¡Listo!'}</p>
        {phase.warning && <p role="alert">{phase.warning}</p>}
        <p className="mt-2 text-muted">
          Se guardaron {plural(phase.saved, 'anime')}.
          {phase.skipped > 0 && ` ${plural(phase.skipped, 'anime')} ya tenía${phase.skipped === 1 ? '' : 'n'} igual o más progreso.`}
        </p>
        {phase.failed.length > 0 && (
          <div className="mt-4 rounded-xl bg-red-500/10 px-4 py-3 text-sm text-red-300">
            <p>Pendientes de confirmar: {phase.failed.map((p) => displayTitle(p.media)).join(', ')}</p>
            <button
              className="mt-2 rounded-lg bg-surface-2 px-3 py-1.5 text-white hover:bg-line"
              onClick={() => runImport(phase)}
            >
              Reintentar los pendientes
            </button>
          </div>
        )}
        <button onClick={onDone} className="bg-accent-gradient mt-6 rounded-xl px-5 py-2.5 font-medium text-white">
          Ver lo que estoy siguiendo
        </button>
      </div>
    );

  const matched = candidates.filter((c) => c.media);
  const unmatched = candidates.filter((c) => !c.media && !c.error);
  const errored = candidates.filter((c) => c.error);
  const selectedCount = candidates.filter((c) => c.selected && c.media).length;
  const rows = showUnmatched ? [...matched, ...unmatched] : matched;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        {phase.error && <p role="alert" className="w-full text-red-300">{phase.error}</p>}
        <div>
          <h2 className="font-display text-[22px] font-semibold">Revisá las coincidencias</h2>
          <p className="text-sm text-muted">
            Marcamos las seguras. Corregí las dudosas con <b className="text-white">Cambiar</b> o destildalas si no son anime.
          </p>
        </div>
        {unmatched.length > 0 && (
          <button className="text-sm text-muted underline hover:text-white" onClick={() => setShowUnmatched((v) => !v)}>
            {showUnmatched ? 'Ocultar' : 'Mostrar'} {plural(unmatched.length, 'título')} sin coincidencia
          </button>
        )}
      </div>

      {errored.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
          <span>
            No pude buscar {plural(errored.length, 'título')} porque AniList pidió una pausa:{' '}
            {errored
              .slice(0, 4)
              .map((c) => c.show)
              .join(', ')}
            {errored.length > 4 ? '…' : ''}
          </span>
          <button
            disabled={retrying}
            onClick={retryFailedSearches}
            className="min-h-11 rounded-xl border border-line bg-surface-2 px-3 py-1.5 text-white hover:bg-line disabled:opacity-50"
          >
            {retrying ? 'Buscando…' : 'Reintentar'}
          </button>
          {retrying && <RateLimitNotice />}
        </div>
      )}

      <ul className="space-y-2">
        {rows.map((c) => (
          <CandidateRow
            key={c.key}
            candidate={c}
            sourceLabel={SOURCE_LABEL[source]}
            onChange={(patch) => update(c.key, patch)}
          />
        ))}
      </ul>

      <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] mt-6 flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface/95 p-3 backdrop-blur md:bottom-4">
        <button className="min-h-11 rounded-xl px-3 text-sm text-muted hover:text-white" onClick={() => setPhase({ name: 'upload' })}>
          Cancelar
        </button>
        <button
          disabled={selectedCount === 0}
          onClick={() => runImport()}
          className="bg-accent-gradient rounded-xl px-5 py-2.5 font-medium text-white disabled:opacity-40"
        >
          Importar {plural(selectedCount, 'anime')}
        </button>
      </div>
    </div>
  );
}

function Sources({
  extension,
  error,
  onFile,
  onCrunchyroll,
}: {
  extension: ReturnType<typeof useExtension>;
  error?: string;
  onFile: (f: File) => void;
  onCrunchyroll: () => void;
}) {
  const [dragging, setDragging] = useState(false);
  return (
    <div className="w-full">
      <h2 className="font-display text-[22px] font-semibold">Importar historial</h2>
      <p className="text-sm text-muted">
        Trae lo que ya viste. Podés importar las dos plataformas: nunca se baja un progreso que ya tengas.
      </p>
      {error && <p role="alert" className="mt-3 rounded-xl bg-red-500/10 px-4 py-2 text-sm text-red-300">{error}</p>}

      <div className="mt-5 grid gap-4 md:grid-cols-2">
        <section className="flex flex-col rounded-2xl border border-line bg-surface p-5">
          <h3 className="font-display text-[22px] font-semibold">Netflix</h3>
          <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm text-muted">
            <li>
              Abrí{' '}
              <a className="text-accent underline" href="https://www.netflix.com/viewingactivity" target="_blank" rel="noreferrer">
                netflix.com/viewingactivity
              </a>
              .
            </li>
            <li>
              Abajo de todo tocá <b className="text-white">Descargar todo</b>.
            </li>
            <li>Subí el archivo .csv acá.</li>
          </ol>
          <label
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              const file = e.dataTransfer.files[0];
              if (file) onFile(file);
            }}
            className={`relative mt-4 flex flex-1 cursor-pointer focus-within:outline-2 focus-within:outline-accent flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-8 text-center transition ${
              dragging ? 'border-accent bg-accent/5' : 'border-line hover:border-muted'
            }`}
          >
            <span className="font-medium">Elegí o arrastrá tu archivo CSV</span>
            <span className="mt-1 text-sm text-muted">El archivo se lee en tu navegador. Las coincidencias se buscan en AniList.</span>
            <input
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onFile(file);
                e.target.value = '';
              }}
            />
          </label>
        </section>

        <section className="flex flex-col rounded-2xl border border-line bg-surface p-5">
          <h3 className="flex flex-wrap items-center gap-2 font-display text-[22px] font-semibold">
            Crunchyroll
            {extension.status === 'ready' && (
              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-normal text-emerald-300">
                Extensión {extension.version}
              </span>
            )}
          </h3>
          {extension.status === 'ready' ? (
            <>
              <p className="mt-2 text-sm text-muted">
                La extensión lee tu historial usando la sesión de Crunchyroll de este navegador. Tenés que tener la
                sesión iniciada en crunchyroll.com.
              </p>
              <button
                onClick={onCrunchyroll}
                className="bg-accent-gradient mt-auto rounded-xl px-4 py-3 font-medium text-white"
              >
                Importar desde Crunchyroll
              </button>
              <p className="mt-3 text-xs text-muted">
                ¿Hay una versión nueva?{' '}
                <a className="text-accent underline" href={EXTENSION_ZIP} download>
                  Descargala
                </a>
                , reemplazá la carpeta y tocá ↻ en chrome://extensions.
              </p>
            </>
          ) : extension.status === 'outdated' ? <p className="mt-2 text-sm text-muted">Para leer el historial, actualizá la extensión y recargá esta página.</p> : (
            <ExtensionInstall />
          )}
        </section>
      </div>
    </div>
  );
}

export function ExtensionInstall() {
  return (
    <div className="mt-2 text-sm text-muted">
      <p>Necesitás la extensión para Chrome, Edge o Brave. También marca solos los episodios mientras mirás.</p>
      <ol className="mt-2 list-decimal space-y-1.5 pl-5">
        <li>
          <a className="text-accent underline" href={EXTENSION_ZIP} download>
            Descargá la extensión
          </a>{' '}
          y descomprimí el .zip en una carpeta que no vayas a borrar.
        </li>
        <li>
          Abrí <code className="rounded bg-surface-2 px-1 text-white">chrome://extensions</code> y activá el{' '}
          <b className="text-white">Modo de desarrollador</b> (arriba a la derecha).
        </li>
        <li>
          Tocá <b className="text-white">Cargar descomprimida</b> y elegí esa carpeta.
        </li>
        <li>Recargá esta página.</li>
      </ol>
    </div>
  );
}

function confidence(c: ImportCandidate): { label: string; cls: string } {
  if (!c.seasonExact) return { label: 'Revisar temporada', cls: 'bg-amber-500/15 text-amber-300' };
  if (c.score >= 0.85) return { label: 'Alta', cls: 'bg-emerald-500/15 text-emerald-300' };
  if (c.score >= 0.6) return { label: 'Media', cls: 'bg-sky-500/15 text-sky-300' };
  return { label: 'Baja', cls: 'bg-red-500/15 text-red-300' };
}

function CandidateRow({
  candidate: c,
  sourceLabel,
  onChange,
}: {
  candidate: ImportCandidate;
  sourceLabel: string;
  onChange: (p: Partial<ImportCandidate>) => void;
}) {
  const { token } = useSession();
  const [searching, setSearching] = useState(false);
  const [term, setTerm] = useState(c.show);
  const [results, setResults] = useState<Media[] | null>(null);
  const [loading, setLoading] = useState(false);
  const conf = confidence(c);

  async function doSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!term.trim()) return;
    setLoading(true);
    try {
      setResults(await searchAnime(term.trim(), token, 8));
    } catch {
      setResults([]);
    } finally {
      setLoading(false);
    }
  }

  const options = results ?? c.alternatives;

  return (
    <li className={`rounded-2xl border bg-surface p-3 sm:p-4 ${c.selected ? 'border-accent/40' : 'border-line'}`}>
      <div className="flex items-start gap-2.5 sm:gap-4">
        <input
          type="checkbox"
          checked={c.selected}
          disabled={!c.media}
          onChange={(e) => onChange({ selected: e.target.checked })}
          className="mt-2 size-5 shrink-0 accent-accent"
          aria-label={`Importar ${c.show}`}
        />
        {c.media?.coverImage.large ? (
          <img src={c.media.coverImage.large} alt="" className="h-16 w-11 shrink-0 rounded-md object-cover" />
        ) : (
          <div className="h-16 w-11 shrink-0 rounded-md bg-surface-2" />
        )}
        <div className="min-w-0 flex-1">
          <p className="break-words text-sm text-muted">
            {sourceLabel}: <span className="text-white">{c.show}</span>
            <span className="block font-medium text-text sm:ml-2 sm:inline">{c.season !== null ? `Temporada ${c.season}` : 'Película'}</span>
            {c.lastWatched && <span className="hidden sm:inline"> · {formatDate(c.lastWatched)}</span>}
          </p>
          {c.media ? (
            <p className="mt-1 break-words font-display text-base font-semibold">
              {displayTitle(c.media)}
              <span className="font-normal text-muted">
                {' '}
                · {c.media.format?.replace('_', ' ') ?? '?'}
                {c.media.seasonYear ? ` ${c.media.seasonYear}` : ''} · {c.media.episodes ?? '?'} eps
              </span>
            </p>
          ) : (
            <p className="text-sm text-muted">Sin coincidencia en AniList</p>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
            {c.media && <span className={`rounded-full px-2 py-0.5 ${conf.cls}`}>{conf.label}</span>}
            <label className="flex items-center gap-1 text-muted">
              Vistos
              <input
                type="number"
                min={0}
                max={c.media?.episodes ?? 9999}
                value={c.watched}
                onChange={(e) => onChange({ watched: Math.max(0, Number(e.target.value) || 0) })}
                className="min-h-11 w-16 rounded-lg border border-line bg-surface-2 px-1.5 py-0.5 text-white"
              />
            </label>
            <button className="min-h-11 rounded-lg px-1.5 text-accent hover:underline" onClick={() => setSearching((v) => !v)}>
              {searching ? 'Cerrar' : 'Cambiar'}
            </button>
          </div>
        </div>
      </div>

      {searching && (
        <div className="mt-3 border-t border-line pt-3">
          <form onSubmit={doSearch} className="flex gap-2">
            <input
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              className="min-w-0 flex-1 rounded-lg border border-line bg-surface-2 px-3 py-1.5 text-sm outline-none focus:border-accent"
              aria-label="Buscar en AniList" placeholder="Buscar en AniList"
            />
            <button className="min-h-11 rounded-xl border border-line bg-surface-2 px-3 py-1.5 text-sm hover:bg-line">{loading ? 'Buscando…' : 'Buscar'}</button>
          </form>
          <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {options.map((m) => (
              <button
                key={m.id}
                onClick={() => {
                  onChange({ media: m, score: 1, seasonExact: true, selected: true });
                  setSearching(false);
                }}
                className="flex items-center gap-2 rounded-lg p-1.5 text-left hover:bg-surface-2"
              >
                {m.coverImage.large && <img src={m.coverImage.large} alt="" className="h-12 w-8 rounded object-cover" />}
                <span className="min-w-0 text-sm">
                  <span className="line-clamp-1">{displayTitle(m)}</span>
                  <span className="text-xs text-muted">
                    {m.format?.replace('_', ' ') ?? '?'} {m.seasonYear ?? ''} · {m.episodes ?? '?'} eps
                  </span>
                </span>
              </button>
            ))}
            {results?.length === 0 && <p className="text-sm text-muted">Sin resultados.</p>}
          </div>
        </div>
      )}
    </li>
  );
}
