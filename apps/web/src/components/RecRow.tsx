import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

/** Cuánto de la tarjeta anterior queda a la vista al pasar con las flechas. */
const ARROW_OVERLAP = 80;

export default function RecRow({
  title,
  note,
  loading,
  loadingText = 'Cargando recomendaciones…',
  empty,
  emptyText = 'Nada con estos filtros',
  resetKey,
  children,
}: {
  title: string;
  note?: ReactNode;
  /** Todavía no llegó: mostrar esqueletos. */
  loading?: boolean;
  loadingText?: string;
  /** Los filtros la dejaron vacía. */
  empty?: boolean;
  emptyText?: string;
  /** Los ids de las tarjetas: si aparece una nueva, la fila vuelve al principio. */
  resetKey?: string;
  children?: ReactNode;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  // Si hay más para cada lado (las flechas solo aparecen donde hay adónde ir).
  const [more, setMore] = useState({ before: false, after: false });

  const measure = useCallback(() => {
    const el = scroller.current;
    if (!el) return setMore({ before: false, after: false });
    const before = el.scrollLeft > 4;
    const after = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
    setMore((prev) => (prev.before === before && prev.after === after ? prev : { before, after }));
  }, []);

  // Si llegan tarjetas nuevas, el navegador se queda "enganchado" en la que estaba: volver al inicio.
  // Si solo se fueron algunas (por ejemplo "Ya lo vi"), la fila se queda donde estabas.
  const shownIds = useRef<Set<string>>(new Set());
  useLayoutEffect(() => {
    const ids = (resetKey ?? '').split(',').filter(Boolean);
    const arrived = ids.some((id) => !shownIds.current.has(id));
    shownIds.current = new Set(ids);
    if (arrived) scroller.current?.scrollTo({ left: 0 });
    measure();
  }, [resetKey, loading, empty, measure]);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    el.addEventListener('scroll', measure, { passive: true });
    window.addEventListener('resize', measure);
    return () => {
      el.removeEventListener('scroll', measure);
      window.removeEventListener('resize', measure);
    };
  }, [loading, empty, measure]);

  const page = (direction: 1 | -1) => {
    const el = scroller.current;
    if (el) el.scrollBy({ left: direction * Math.max(el.clientWidth - ARROW_OVERLAP, ARROW_OVERLAP), behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };

  const arrow = 'absolute top-[115px] z-10 hidden h-11 w-11 items-center justify-center rounded-full bg-black/75 text-2xl leading-none text-white shadow-lg ring-1 ring-white/15 hover:bg-black sm:flex';

  return (
    <section className="mb-8">
      <div className="mb-3">
        <h3 className="font-display text-lg font-semibold">{title}</h3>
        {note && <p className="text-sm text-muted">{note}</p>}
      </div>
      {loading ? (
        <div role="status"><p className="mb-3 text-sm text-muted">{loadingText}</p>
        <div aria-hidden="true" className="flex gap-3 overflow-hidden">
          {Array.from({ length: 7 }, (_, i) => (
            <div key={i} className="aspect-[2/3] w-44 shrink-0 animate-pulse rounded-xl bg-surface sm:w-48" />
          ))}
        </div></div>
      ) : empty ? (
        <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-sm text-muted">{emptyText}</p>
      ) : (
        <div className="relative">
          <div
            ref={scroller}
            className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto overscroll-x-contain px-4 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {children}
          </div>
          {more.before && (
            <button type="button" aria-label="Anteriores" onClick={() => page(-1)} className={`${arrow} -left-2`}>
              ‹
            </button>
          )}
          {more.after && (
            <button type="button" aria-label="Siguientes" onClick={() => page(1)} className={`${arrow} -right-2`}>
              ›
            </button>
          )}
        </div>
      )}
    </section>
  );
}
