import {
  dubBadge,
  genreLabel,
  passesDub,
  passesScore,
  type CrDubResult,
  type DubFilter,
  type RecItem,
} from '@anime-tracker/core';
import { useEffect, useMemo, useRef, useState } from 'react';
import { requestDubInfo, useExtension } from '../extension.ts';
import { plural } from '../format.ts';
import {
  allItems,
  selectVisibleRows,
  readFilters,
  saveFilters,
  toDubRequest,
  useRecommendations,
  type MinScore,
  type RecFilters,
} from '../recommendations.ts';
import { useSession } from '../session.tsx';
import RateLimitNotice from './RateLimitNotice.tsx';
import RecCard from './RecCard.tsx';
import RecRow from './RecRow.tsx';

const SCORE_OPTIONS: { value: MinScore; label: string }[] = [
  { value: 0, label: 'Todos' },
  { value: 60, label: '60+' },
  { value: 70, label: '70+' },
  { value: 80, label: '80+' },
];

const known = (r: CrDubResult | undefined): r is Exclude<CrDubResult, 'unknown'> => r !== undefined && r !== 'unknown';

function joinGenres(genres: string[]): string {
  const labels = genres.slice(0, 3).map(genreLabel);
  return labels.length > 1 ? `${labels.slice(0, -1).join(', ')} y ${labels.at(-1)}` : (labels[0] ?? '');
}

export default function Recommendations() {
  const { token, viewer } = useSession();
  const recs = useRecommendations(token, viewer.id);
  const extension = useExtension();
  const dubCapable = extension.status === 'ready';
  const [filters, setFilters] = useState<RecFilters>(readFilters);
  const [crunchyroll, setCrunchyroll] = useState<Record<number, CrDubResult>>({});
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);

  const items = useMemo(() => (recs.rows ? allItems(recs.rows) : []), [recs.rows]);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const idsKey = items.map((i) => i.media.id).join(',');

  // Sin abrir pestañas: lo que la extensión ya sabe o puede consultar con un token reciente.
  useEffect(() => {
    if (!dubCapable || recs.stage !== null || !idsKey) return;
    let cancelled = false;
    void requestDubInfo(itemsRef.current.map(toDubRequest), false).then((results) => {
      if (!cancelled) setCrunchyroll((prev) => ({ ...prev, ...results }));
    });
    return () => {
      cancelled = true;
    };
  }, [dubCapable, recs.stage, idsKey]);

  const setFilter = (patch: Partial<RecFilters>) => {
    const next = { ...filters, ...patch };
    setFilters(next);
    saveFilters(next);
  };

  const dubFilter: DubFilter = filters.dub === 'latam' && !dubCapable ? 'spanish' : filters.dub;
  const missing = items.filter((i) => !known(crunchyroll[i.media.id]));

  const view = (item: RecItem) => {
    const cr = crunchyroll[item.media.id];
    const badge = dubBadge(item.media.hasSpanishVoices, cr);
    const unconfirmed = dubFilter === 'latam' && !known(cr) && item.media.hasSpanishVoices;
    const passes =
      passesScore(item.media, filters.minScore) &&
      (dubFilter === 'latam' ? badge === 'latam' || unconfirmed : passesDub(badge, dubFilter));
    return { badge, level: known(cr) ? cr.level : undefined, unconfirmed, passes };
  };

  const checkCrunchyroll = async () => {
    setChecking(true);
    setCheckError(null);
    const results = await requestDubInfo(missing.map(toDubRequest), true);
    setCrunchyroll((prev) => ({ ...prev, ...results }));
    if (!Object.values(results).some(known)) {
      setCheckError('No pude consultar Crunchyroll. Abrí crunchyroll.com en este navegador, iniciá sesión y probá de nuevo.');
    }
    setChecking(false);
  };

  const renderRow = (visible: RecItem[], canPlan: boolean) => {
    return {
      empty: visible.length === 0,
      resetKey: visible.map((i) => i.media.id).join(','),
      cards: visible.map((item) => {
        const v = view(item);
        return (
          <RecCard
            key={item.media.id}
            item={item}
            badge={v.badge}
            badgeLevel={v.level}
            unconfirmed={v.unconfirmed}
            canPlan={canPlan}
            onPlan={() => recs.markPlanned(item.media.id)}
            onWatched={canPlan ? (update) => recs.markWatched(item.media.id, update) : undefined}
            onSaveProgress={canPlan ? undefined : (update) => recs.updateProgress(item.media.id, update)}
          />
        );
      }),
    };
  };

  const rows = recs.rows && selectVisibleRows(recs.rows, item => view(item).passes);
  const early = recs.stage === 'profile' || recs.stage === 'genres';
  const forYou = rows ? renderRow(rows.forYou, true) : null;
  const resume = rows && recs.rows!.resume.length > 0 ? renderRow(rows.resume, false) : null;

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-[22px] font-semibold">Recomendaciones</h2>
          <p className="text-sm text-muted">Lo que no viste o dejaste por la mitad, según lo que más mirás.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center min-h-11 max-w-full gap-2 rounded-xl border border-line bg-surface px-3 text-sm">
            <span className="text-muted">Puntaje</span>
            <select
              value={filters.minScore}
              onChange={(e) => setFilter({ minScore: Number(e.target.value) as MinScore })}
              className="min-w-0 min-h-11 bg-transparent text-text [&>option]:bg-surface"
            >
              {SCORE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center min-h-11 max-w-full gap-2 rounded-xl border border-line bg-surface px-3 text-sm">
            <span className="text-muted">Doblaje</span>
            <select
              value={dubFilter}
              onChange={(e) => setFilter({ dub: e.target.value as DubFilter })}
              className="min-w-0 min-h-11 bg-transparent text-text [&>option]:bg-surface"
            >
              <option value="all">Todos</option>
              <option value="spanish">Con doblaje en español</option>
              <option value="latam" disabled={!dubCapable}>
                Solo latino
              </option>
            </select>
          </label>
          <button
            onClick={recs.refresh}
            disabled={recs.stage !== null}
            className="min-h-11 rounded-xl bg-surface-2 px-3 py-1.5 text-sm text-muted hover:text-white disabled:opacity-50"
          >
            {recs.stage !== null ? 'Actualizando…' : 'Actualizar'}
          </button>
        </div>
      </div>

      {!dubCapable && (
        <p className="-mt-3 mb-5 text-sm text-muted">Solo latino: Necesita la extensión (en la compu)</p>
      )}

      {dubCapable && recs.stage === null && missing.length > 0 && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-surface px-4 py-3 text-sm">
          <span className="text-muted">
            {checking
              ? 'Consultando Crunchyroll… puede abrirse una pestaña un momento.'
              : `${plural(missing.length, 'anime')} sin dato de doblaje de Crunchyroll.`}
          </span>
          <button
            onClick={checkCrunchyroll}
            disabled={checking}
            className="min-h-11 rounded-xl border border-line bg-surface-2 px-3 py-1.5 text-text hover:bg-surface-3 disabled:opacity-50"
          >
            Consultar doblajes en Crunchyroll
          </button>
          {checkError && <p className="w-full text-amber-200">{checkError}</p>}
        </div>
      )}

      <RateLimitNotice />
      {recs.error && (
        <div className="my-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-red-500/10 px-4 py-3 text-sm text-red-200">
          <span>No pude terminar de armar las recomendaciones: {recs.error}</span>
          <button onClick={recs.refresh} className="min-h-11 rounded-xl border border-line bg-surface-2 px-3 py-1.5 text-text hover:bg-surface-3">
            Reintentar
          </button>
        </div>
      )}

      <div className="mt-4">
        <RecRow
          title="Para vos"
          note={
            recs.topGenres.length > 0
              ? `Armado con lo que más mirás: ${joinGenres(recs.topGenres)}.`
              : 'Cuando termines algunos animes, esta fila se arma con tus géneros. Por ahora, los mejor puntuados.'
          }
          loading={early && !forYou?.cards.length}
          empty={!forYou || forYou.empty}
          resetKey={forYou?.resetKey}
        >
          {forYou?.cards}
        </RecRow>

        {!rows && recs.stage === 'profile' && <RecRow title="Para retomar" loading />}
        {resume && (
          <RecRow title="Para retomar" note="Lo que dejaste por la mitad." empty={resume.empty} resetKey={resume.resetKey}>
            {resume.cards}
          </RecRow>
        )}

        {rows?.byGenre.map((row, i) => {
          if (!early && !row.items.length) return null;
          const r = renderRow(row.items, true);
          return (
            <RecRow
              key={row.genre}
              title={genreLabel(row.genre)}
              note={i === 0 ? 'Tu género más visto.' : undefined}
              loading={row.items.length === 0 && early}
              empty={r.empty}
              resetKey={r.resetKey}
            >
              {r.cards}
            </RecRow>
          );
        })}
      </div>
    </div>
  );
}
