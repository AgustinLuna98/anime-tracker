import { useEffect, useId, useRef, useState } from 'react';
import { tabNames, type Screen, type Tab } from '../navigation.ts';
import { useSession } from '../session.tsx';
import NovedadesBell from './NovedadesBell.tsx';
import Icon from './ui/Icon.tsx';

function Navigation({ screen, onTab, mobile }: { screen: Screen | null; onTab: (tab: Tab) => void; mobile?: boolean }) {
  return <nav aria-label="Navegación principal" className={mobile
    ? 'fixed inset-x-0 bottom-0 z-20 grid grid-cols-4 border-t border-line bg-bg/95 px-2 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden'
    : 'hidden h-full items-center gap-2 md:flex'}>
    {(Object.keys(tabNames) as Tab[]).map(tab => <button type="button" key={tab} aria-current={screen === tab ? 'page' : undefined}
      onClick={() => onTab(tab)} className={`relative inline-flex min-h-11 items-center justify-center gap-2 rounded-xl text-sm font-medium transition
        ${mobile ? 'my-1 flex-col gap-1 px-1 py-2 text-xs' : 'px-3'} ${screen === tab ? 'bg-surface-2 text-text' : 'text-muted hover:bg-surface hover:text-text'}`}>
      <Icon name={tab} className={`size-[18px] ${screen === tab ? 'text-accent' : ''}`} />{tabNames[tab]}
    </button>)}
  </nav>;
}

export default function Header({
  tab,
  inSummary = false,
  onTab,
  onOpenSummary,
  onLogout,
}: {
  tab: Screen;
  inSummary?: boolean;
  onTab: (screen: Screen) => void;
  onOpenSummary: () => void;
  onLogout: () => void;
}) {
  const { viewer } = useSession();
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent) => {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [open]);

  return <>
    <header className="sticky top-0 z-20 border-b border-line bg-bg/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-3 min-[360px]:gap-3 min-[360px]:px-4 sm:px-6">
        <button type="button" onClick={() => onTab('watching')} aria-label="Anime Tracker, ir a Siguiendo"
          className="flex min-h-11 min-w-0 items-center gap-2 font-display text-lg font-semibold tracking-tight min-[360px]:gap-2.5 min-[360px]:text-[22px]">
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="size-8 shrink-0 rounded-xl border border-line min-[360px]:size-9" />
          <span className="truncate">Anime Tracker</span>
        </button>
        <Navigation screen={inSummary ? null : tab} onTab={onTab} />
        <div className="flex shrink-0 items-center gap-1 min-[360px]:gap-1.5">
          <NovedadesBell onOpenCalendar={() => onTab('calendar')} />
          <div className="relative" ref={container}
          onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}
          onKeyDown={e => { if (e.key === 'Escape' && open) { setOpen(false); toggle.current?.focus(); } }}>
          <button type="button" ref={toggle} aria-label={`Menú de ${viewer.name}`} aria-expanded={open} aria-controls={menuId}
            onClick={() => setOpen(!open)} className="flex min-h-11 items-center gap-1 rounded-xl px-1.5 hover:bg-surface-2 min-[360px]:gap-2 min-[360px]:px-2">
            {viewer.avatar?.medium ? <img src={viewer.avatar.medium} alt="" className="size-8 rounded-full object-cover" />
              : <span className="grid size-8 place-items-center rounded-full bg-surface-3 font-display text-sm font-semibold">{viewer.name.slice(0, 1)}</span>}
            <span className="hidden max-w-32 truncate text-sm md:inline">{viewer.name}</span>
            <Icon name="down" className="size-4 text-muted" />
          </button>
          {open && <div id={menuId} className="absolute right-0 top-full mt-1 w-52 rounded-2xl border border-line bg-surface p-1.5 shadow-lg">
            {([
              { id: 'summary', label: 'Tu año en anime' },
              { id: 'import', label: 'Importar' },
              { id: 'settings', label: 'Ajustes' },
              { id: 'logout', label: 'Salir' },
            ] as const).map((item) => <button type="button" key={item.id}
              className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm hover:bg-surface-2"
              onClick={() => {
                setOpen(false);
                toggle.current?.focus();
                if (item.id === 'logout') onLogout();
                else if (item.id === 'summary') onOpenSummary();
                else onTab(item.id);
              }}>
              <Icon name={item.id} className="size-4 text-muted" />{item.label}
            </button>)}
          </div>}
          </div>
        </div>
      </div>
    </header>
    <Navigation screen={inSummary ? null : tab} onTab={onTab} mobile />
  </>;
}
