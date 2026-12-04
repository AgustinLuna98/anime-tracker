export type Tab = 'watching' | 'calendar' | 'discover' | 'list';
export type Screen = Tab | 'import' | 'settings';

export const tabKey = 'anime-tracker.tab';
export const tabNames: Record<Tab, string> = {
  watching: 'Siguiendo', calendar: 'Calendario', discover: 'Descubrir', list: 'Mi lista',
};
export const screenNames = { ...tabNames, import: 'Importar', settings: 'Ajustes' };

export function readTab(): Screen {
  try {
    const value = localStorage.getItem(tabKey);
    if (value === 'recs') return 'discover';
    if (value === 'completed') return 'list';
    if (value && Object.prototype.hasOwnProperty.call(screenNames, value)) return value as Screen;
  } catch { /* Sin almacenamiento. */ }
  return 'watching';
}
