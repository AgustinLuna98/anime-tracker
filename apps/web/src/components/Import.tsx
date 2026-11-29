import {
  buildImportCandidates,
  displayTitle,
  fetchListProgress,
  fetchMedia,
  groupNetflixHistory,
  parseNetflixCsv,
  planImport,
  saveEntry,
  searchAnime,
  type ImportCandidate,
  type Media,
} from '@anime-tracker/core';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { formatDate, plural } from '../format.ts';
import { useSession } from '../session.tsx';

type Phase =
  | { name: 'upload'; error?: string }
  | { name: 'matching'; done: number; total: number }
  | { name: 'review' }
  | { name: 'saving'; done: number; total: number }
  | { name: 'done'; saved: number; skipped: number; failed: string[] };

export default function Import({ onDone }: { onDone: () => void }) {
  const { token, viewer } = useSession();
  const queryClient = useQueryClient();
  const [phase, setPhase] = useState<Phase>({ name: 'upload' });
  const [candidates, setCandidates] = useState<ImportCandidate[]>([]);
  const [showUnmatched, setShowUnmatched] = useState(false);

  async function handleFile(file: File) {
    const rows = parseNetflixCsv(await file.text());
    const groups = groupNetflixHistory(rows);
    if (!groups.length) {
      setPhase({ name: 'upload', error: 'No encontré títulos en ese archivo. ¿Es el CSV de "Actividad de visualización"?' });
      return;
    }
    setPhase({ name: 'matching', done: 0, total: groups.length });
    try {
      const result = await buildImportCandidates(
        groups,
        { search: (q) => searchAnime(q, token), fetchById: (id) => fetchMedia(id, token) },
        (done, total) => setPhase({ name: 'matching', done, total }),
      );
      setCandidates(result);
      setPhase({ name: 'review' });
    } catch (err) {
      setPhase({ name: 'upload', error: `Falló la búsqueda en AniList: ${(err as Error).message}` });
    }
  }

  function update(key: string, patch: Partial<ImportCandidate>) {
    setCandidates((list) => list.map((c) => (c.key === key ? { ...c, ...patch } : c)));
  }

  async function runImport() {
    const existing = await fetchListProgress(token, viewer.id);
    const plans = planImport(candidates, existing);
    const selected = new Set(candidates.filter((c) => c.selected && c.media).map((c) => c.media!.id)).size;
    const failed: string[] = [];
    setPhase({ name: 'saving', done: 0, total: plans.length });
    for (const [i, { media, ...input }] of plans.entries()) {
      try {
        await saveEntry(token, input);
      } catch {
        failed.push(displayTitle(media));
      }
      setPhase({ name: 'saving', done: i + 1, total: plans.length });
    }
    await queryClient.invalidateQueries({ queryKey: ['watching'] });
    await queryClient.invalidateQueries({ queryKey: ['completed'] });
    setPhase({ name: 'done', saved: plans.length - failed.length, skipped: selected - plans.length, failed });
  }

  if (phase.name === 'upload') return <Upload error={phase.error} onFile={handleFile} />;

  if (phase.name === 'matching' || phase.name === 'saving')
    return (
      <div className="mx-auto max-w-md py-16 text-center">
        <p className="text-lg font-medium">
          {phase.name === 'matching' ? 'Buscando tus series en AniList…' : 'Guardando en tu lista…'}
        </p>
        <p className="mt-1 text-sm text-muted">
          {phase.done} de {phase.total}. AniList limita los pedidos, así que puede tardar un poco.
        </p>
        <div className="mt-5 h-2 overflow-hidden rounded-full bg-line">
          <div className="bg-accent-gradient h-full transition-all" style={{ width: `${(phase.done / Math.max(1, phase.total)) * 100}%` }} />
        </div>
      </div>
    );

  if (phase.name === 'done')
    return (
      <div className="mx-auto max-w-md py-16 text-center">
        <p className="text-2xl font-semibold">¡Listo!</p>
        <p className="mt-2 text-muted">
          Se guardaron {plural(phase.saved, 'anime')}.
          {phase.skipped > 0 && ` ${plural(phase.skipped, 'anime')} ya tenía${phase.skipped === 1 ? '' : 'n'} igual o más progreso.`}
        </p>
        {phase.failed.length > 0 && (
          <p className="mt-3 text-sm text-red-300">No se pudieron guardar: {phase.failed.join(', ')}</p>
        )}
        <button onClick={onDone} className="bg-accent-gradient mt-6 rounded-xl px-5 py-2.5 font-medium text-white">
          Ver lo que estoy siguiendo
        </button>
      </div>
    );

  const matched = candidates.filter((c) => c.media);
  const unmatched = candidates.filter((c) => !c.media);
  const selectedCount = candidates.filter((c) => c.selected && c.media).length;
  const rows = showUnmatched ? [...matched, ...unmatched] : matched;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Revisá las coincidencias</h2>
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

      <ul className="space-y-2">
        {rows.map((c) => (
          <CandidateRow key={c.key} candidate={c} onChange={(patch) => update(c.key, patch)} />
        ))}
      </ul>

      <div className="sticky bottom-16 mt-6 flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface/95 p-3 backdrop-blur sm:bottom-4">
        <button className="px-3 text-sm text-muted hover:text-white" onClick={() => setPhase({ name: 'upload' })}>
          Cancelar
        </button>
        <button
          disabled={selectedCount === 0}
          onClick={runImport}
          className="bg-accent-gradient rounded-xl px-5 py-2.5 font-medium text-white disabled:opacity-40"
        >
          Importar {plural(selectedCount, 'anime')}
        </button>
      </div>
    </div>
  );
}

function Upload({ error, onFile }: { error?: string; onFile: (f: File) => void }) {
  const [dragging, setDragging] = useState(false);
  return (
    <div className="mx-auto max-w-xl py-6">
      <h2 className="text-lg font-semibold">Importar historial de Netflix</h2>
      <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm text-muted">
        <li>
          Abrí{' '}
          <a className="text-accent underline" href="https://www.netflix.com/viewingactivity" target="_blank" rel="noreferrer">
            netflix.com/viewingactivity
          </a>{' '}
          (Cuenta → tu perfil → Actividad de visualización).
        </li>
        <li>
          Bajá hasta el final y tocá <b className="text-white">Descargar todo</b>. Te baja un archivo .csv.
        </li>
        <li>Subilo acá. Nada sale de tu navegador salvo las búsquedas a AniList.</li>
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
        className={`mt-6 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-12 text-center transition ${
          dragging ? 'border-accent bg-accent/5' : 'border-line hover:border-muted'
        }`}
      >
        <span className="font-medium">Elegí o arrastrá el archivo NetflixViewingHistory.csv</span>
        <span className="mt-1 text-sm text-muted">Solo se importan los títulos que existan en AniList</span>
        <input
          type="file"
          accept=".csv,text/csv"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onFile(file);
            e.target.value = '';
          }}
        />
      </label>
      {error && <p className="mt-3 text-sm text-red-300">{error}</p>}
      <p className="mt-6 text-xs text-muted">La importación de Crunchyroll llega con la extensión del navegador.</p>
    </div>
  );
}

function confidence(c: ImportCandidate): { label: string; cls: string } {
  if (!c.seasonExact) return { label: 'Revisar temporada', cls: 'bg-amber-500/15 text-amber-300' };
  if (c.score >= 0.85) return { label: 'Alta', cls: 'bg-emerald-500/15 text-emerald-300' };
  if (c.score >= 0.6) return { label: 'Media', cls: 'bg-sky-500/15 text-sky-300' };
  return { label: 'Baja', cls: 'bg-red-500/15 text-red-300' };
}

function CandidateRow({ candidate: c, onChange }: { candidate: ImportCandidate; onChange: (p: Partial<ImportCandidate>) => void }) {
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
    <li className={`rounded-xl border bg-surface p-3 ${c.selected ? 'border-accent/40' : 'border-line'}`}>
      <div className="flex items-center gap-3">
        <input
          type="checkbox"
          checked={c.selected}
          disabled={!c.media}
          onChange={(e) => onChange({ selected: e.target.checked })}
          className="h-5 w-5 shrink-0 accent-[#ff5c8a]"
          aria-label={`Importar ${c.show}`}
        />
        {c.media?.coverImage.large ? (
          <img src={c.media.coverImage.large} alt="" className="h-16 w-11 shrink-0 rounded-md object-cover" />
        ) : (
          <div className="h-16 w-11 shrink-0 rounded-md bg-surface-2" />
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm text-muted">
            Netflix: <span className="text-white">{c.show}</span>
            {c.season !== null ? ` · Temporada ${c.season}` : ' · Película'}
            {c.lastWatched && <span className="hidden sm:inline"> · {formatDate(c.lastWatched)}</span>}
          </p>
          {c.media ? (
            <p className="truncate font-medium">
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
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
            {c.media && <span className={`rounded-full px-2 py-0.5 ${conf.cls}`}>{conf.label}</span>}
            <label className="flex items-center gap-1 text-muted">
              Vistos
              <input
                type="number"
                min={0}
                max={c.media?.episodes ?? 9999}
                value={c.watched}
                onChange={(e) => onChange({ watched: Math.max(0, Number(e.target.value) || 0) })}
                className="w-16 rounded-md border border-line bg-surface-2 px-1.5 py-0.5 text-white"
              />
            </label>
            <button className="text-accent hover:underline" onClick={() => setSearching((v) => !v)}>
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
              placeholder="Buscar en AniList"
            />
            <button className="rounded-lg bg-surface-2 px-3 py-1.5 text-sm hover:bg-line">{loading ? '…' : 'Buscar'}</button>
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
