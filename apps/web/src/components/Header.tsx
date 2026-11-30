import { useSession } from '../session.tsx';

export type Tab = 'watching' | 'recs' | 'completed' | 'import';

const TABS: { id: Tab; label: string; short?: string; icon: string }[] = [
  { id: 'watching', label: 'Siguiendo', icon: 'M8 5v14l11-7z' },
  {
    id: 'recs',
    label: 'Recomendaciones',
    short: 'Recomendados',
    icon: 'm12 17.3 6.2 3.7-1.6-7 5.4-4.7-7.2-.6L12 2 9.2 8.7 2 9.3l5.4 4.7-1.6 7z',
  },
  { id: 'completed', label: 'Completados', icon: 'M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z' },
  { id: 'import', label: 'Importar', icon: 'M5 20h14v-2H5zm7-18-5.5 5.5 1.41 1.41L11 5.83V16h2V5.83l3.09 3.08 1.41-1.41z' },
];

export default function Header({ tab, onTab, onLogout }: { tab: Tab; onTab: (t: Tab) => void; onLogout: () => void }) {
  const { viewer } = useSession();
  return (
    <>
      <header className="sticky top-0 z-20 border-b border-line bg-bg/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4">
          <div className="flex items-center gap-2 font-semibold">
            <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="h-7 w-7" />
            <span>Anime Tracker</span>
          </div>
          <nav className="ml-4 hidden gap-1 sm:flex">
            {TABS.map((t) => (
              <button
                key={t.id}
                onClick={() => onTab(t.id)}
                className={`rounded-lg px-3 py-1.5 text-sm transition ${
                  tab === t.id ? 'bg-surface-2 text-white' : 'text-muted hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            {viewer.avatar?.medium && <img src={viewer.avatar.medium} alt="" className="h-8 w-8 rounded-full" />}
            <span className="hidden text-sm text-muted md:inline">{viewer.name}</span>
            <button onClick={onLogout} className="text-sm text-muted hover:text-white">
              Salir
            </button>
          </div>
        </div>
      </header>
      <nav className="fixed inset-x-0 bottom-0 z-20 flex border-t border-line bg-bg/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:hidden">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => onTab(t.id)}
            className={`flex flex-1 flex-col items-center gap-0.5 py-2 text-xs ${tab === t.id ? 'text-accent' : 'text-muted'}`}
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current" aria-hidden>
              <path d={t.icon} />
            </svg>
            {t.short ?? t.label}
          </button>
        ))}
      </nav>
    </>
  );
}
