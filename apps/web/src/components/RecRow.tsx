import { useLayoutEffect, useRef, type ReactNode } from 'react';

export default function RecRow({
  title,
  note,
  loading,
  empty,
  resetKey,
  children,
}: {
  title: string;
  note?: ReactNode;
  /** Todavía no llegó: mostrar esqueletos. */
  loading?: boolean;
  /** Los filtros la dejaron vacía. */
  empty?: boolean;
  /** Cambia cuando cambian las tarjetas: la fila vuelve al principio. */
  resetKey?: string;
  children?: ReactNode;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  // Si llegan tarjetas nuevas adelante, el navegador se queda "enganchado" en la que estaba: volver al inicio.
  useLayoutEffect(() => {
    scroller.current?.scrollTo({ left: 0 });
  }, [resetKey]);
  return (
    <section className="mb-8">
      <div className="mb-3">
        <h2 className="text-lg font-semibold">{title}</h2>
        {note && <p className="text-sm text-muted">{note}</p>}
      </div>
      {loading ? (
        <div className="-mx-4 flex gap-3 overflow-hidden px-4">
          {Array.from({ length: 7 }, (_, i) => (
            <div key={i} className="aspect-[2/3] w-[150px] shrink-0 animate-pulse rounded-xl bg-surface sm:w-[180px]" />
          ))}
        </div>
      ) : empty ? (
        <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-sm text-muted">Nada con estos filtros</p>
      ) : (
        <div ref={scroller} className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto overscroll-x-contain px-4 pb-2 [scrollbar-width:thin]">
          {children}
        </div>
      )}
    </section>
  );
}
