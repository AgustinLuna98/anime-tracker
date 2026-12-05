import { useEffect, useRef, useState, type ReactNode, type TouchEvent } from 'react';
import Icon from './Icon.tsx';

const SWIPE_CLOSE_PX = 84;

export default function Sheet({
  open,
  onClose,
  labelledBy,
  closeOnEscape = true,
  scrollKey,
  headerActions,
  children,
}: {
  open: boolean;
  onClose: () => void;
  labelledBy: string;
  closeOnEscape?: boolean;
  scrollKey?: string | number;
  headerActions?: ReactNode;
  children: ReactNode;
}) {
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const touchStartY = useRef<number | null>(null);
  const [dragY, setDragY] = useState(0);

  useEffect(() => {
    if (!open) return;
    const prevFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeBtnRef.current?.focus();

    return () => {
      document.body.style.overflow = prevOverflow;
      if (prevFocus && prevFocus.isConnected) prevFocus.focus();
    };
  }, [open]);

  useEffect(() => {
    if (!open || !closeOnEscape) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, closeOnEscape, onClose]);

  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
    setDragY(0);
  }, [scrollKey]);

  if (!open) return null;

  const onTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    if ((bodyRef.current?.scrollTop ?? 0) > 0) return;
    touchStartY.current = e.touches[0]?.clientY ?? null;
  };

  const onTouchMove = (e: TouchEvent<HTMLDivElement>) => {
    if (touchStartY.current === null) return;
    const delta = (e.touches[0]?.clientY ?? touchStartY.current) - touchStartY.current;
    if (delta > 0) setDragY(Math.min(delta, 240));
    else setDragY(0);
  };

  const onTouchEnd = () => {
    if (touchStartY.current === null) return;
    const shouldClose = dragY >= SWIPE_CLOSE_PX;
    touchStartY.current = null;
    setDragY(0);
    if (shouldClose) onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-end bg-black/70 backdrop-blur-[2px] md:items-stretch"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        style={dragY > 0 ? { transform: `translateY(${dragY}px)` } : undefined}
        className="flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl border-t border-line bg-bg shadow-2xl transition-transform duration-150 md:h-full md:max-h-none md:max-w-[540px] md:rounded-t-none md:rounded-l-3xl md:border-t-0 md:border-l"
      >
        <div className="flex shrink-0 flex-col border-b border-line bg-bg/95 px-4 pt-2 pb-2 backdrop-blur-sm md:pt-3">
          <div aria-hidden="true" className="mx-auto mb-2 h-1 w-10 rounded-full bg-line md:hidden" />
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1">{headerActions}</div>
            <button
              ref={closeBtnRef}
              type="button"
              aria-label="Cerrar ficha"
              onClick={onClose}
              className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl text-muted transition hover:bg-surface-2 hover:text-text"
            >
              <Icon name="close" className="size-5" />
            </button>
          </div>
        </div>

        <div
          ref={bodyRef}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[calc(1.5rem+env(safe-area-inset-bottom))]"
        >
          {children}
        </div>
      </div>
    </div>
  );
}
