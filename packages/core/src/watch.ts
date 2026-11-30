/** Una serie (o película) vista en alguna plataforma, lista para emparejar con AniList. */
export interface WatchGroup {
  key: string;
  show: string;
  /** null cuando es una película o algo sin temporadas. */
  season: number | null;
  /** Títulos de episodio distintos vistos (puede estar vacío). */
  episodeTitles: string[];
  /** Episodios vistos estimados. */
  watched: number;
  lastWatched: Date | null;
}

/** Los mensajes de la extensión pasan por JSON: las fechas llegan como texto. */
export function reviveWatchGroups(groups: unknown[]): WatchGroup[] {
  return groups.map((raw) => {
    const g = raw as Omit<WatchGroup, 'lastWatched'> & { lastWatched: string | Date | null };
    const date = g.lastWatched ? new Date(g.lastWatched) : null;
    return {
      ...g,
      episodeTitles: g.episodeTitles ?? [],
      lastWatched: date && !Number.isNaN(date.getTime()) ? date : null,
    };
  });
}
