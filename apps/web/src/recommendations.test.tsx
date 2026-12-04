import * as core from '@anime-tracker/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import RecCard from './components/RecCard.tsx';
import { allItems, selectVisibleRows, crunchyrollLink, toDubRequest, useRecommendations, type RecommendationsState } from './recommendations.ts';

vi.mock('@anime-tracker/core', async (original) => ({
  ...(await original<typeof core>()), fetchProfile: vi.fn(), fetchGenreRows: vi.fn(),
  fetchSpanishVoices: vi.fn(), fetchRecommendationsFor: vi.fn(), addToPlanning: vi.fn(), saveEntry: vi.fn(),
}));

const media: core.RecMedia = {
  id: 42, title: { english: 'Example', romaji: 'Example', userPreferred: null, native: null },
  format: 'TV', status: 'FINISHED', episodes: 12, seasonYear: null, coverImage: { extraLarge: null, large: null, color: null },
  bannerImage: null, siteUrl: null, nextAiringEpisode: null, genres: ['Action'], averageScore: 78, isAdult: false,
  externalLinks: [{ site: 'Crunchyroll', url: 'https://otro.example/serie' }, { site: 'Crunchyroll', url: 'https://www.crunchyroll.com/series/prueba' }],
  hasSpanishVoices: false,
};
const item: core.RecItem = { media, planned: false, reason: 'Ejemplo', seasonIndex: 1, progress: 3, score: 80 };
const rows: core.RecRows = { forYou: [item], resume: [item], byGenre: [{ genre: 'Action', items: [item] }] };
const key = 'anime-tracker.recs.17';
let hook: RecommendationsState;
let root: ReturnType<typeof createRoot>;

function Probe() { hook = useRecommendations('test-only', 17); return null; }
async function mount(age = 0, listUpdatedAt = 0) {
  localStorage.setItem(key, JSON.stringify({ at: Date.now() - age, listUpdatedAt, rows, topGenres: ['Action'] }));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => root.render(<QueryClientProvider client={client}><Probe /></QueryClientProvider>));
}
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.clearAllMocks();
  localStorage.clear();
  root = createRoot(document.createElement('div'));
  vi.mocked(core.fetchProfile).mockResolvedValue([]);
  vi.mocked(core.fetchGenreRows).mockResolvedValue({});
  vi.mocked(core.fetchSpanishVoices).mockResolvedValue(new Set());
  vi.mocked(core.fetchRecommendationsFor).mockResolvedValue([]);
});
afterEach(() => { act(() => root.unmount()); vi.unstubAllGlobals(); });

it('reutiliza la caché vigente y actualiza la planificación en todas las filas', async () => {
  await mount();
  expect(core.fetchGenreRows).not.toHaveBeenCalled();
  await act(async () => hook.markPlanned(42));
  expect(core.addToPlanning).toHaveBeenCalledWith('test-only', 42);
  expect(hook.rows!.byGenre[0]!.items[0]!.planned).toBe(true);
  expect(JSON.parse(localStorage.getItem(key)!).rows.forYou[0].planned).toBe(true);
});
it.each([[12 * 3600_000, 0], [0, 10]])('recalcula la caché vencida o de otra versión de la lista', async (age, version) => {
  await mount(age, version);
  expect(core.fetchGenreRows).toHaveBeenCalledOnce();
  expect(hook.stage).toBeNull();
});
it('actualiza el progreso y quita un título completado de todas las filas y la caché', async () => {
  await mount();
  vi.mocked(core.saveEntry).mockResolvedValueOnce({ mediaId: 42, progress: 5, status: 'CURRENT' });
  await act(async () => hook.updateProgress(42, { status: 'CURRENT', progress: 5 }));
  expect(hook.rows!.resume[0]!.progress).toBe(5);
  vi.mocked(core.saveEntry).mockResolvedValueOnce({ mediaId: 42, progress: 12, status: 'COMPLETED' });
  await act(async () => hook.markWatched(42));
  expect(allItems(hook.rows!)).toEqual([]);
  expect(allItems(JSON.parse(localStorage.getItem(key)!).rows)).toEqual([]);
});
it('el puente recibe solo el enlace del proveedor y títulos únicos', () => {
  expect(crunchyrollLink(item)).toBe('https://www.crunchyroll.com/series/prueba');
  expect(toDubRequest(item).titles).toEqual(['Example']);
  expect(crunchyrollLink({ ...item, media: { ...media, externalLinks: [media.externalLinks![0]!] } })).toBeUndefined();
});

it('deduplica las tarjetas visibles, conserva las acciones de retomar y repone títulos al filtrar', () => {
  const make = (id: number) => ({ ...item, media: { ...media, id } });
  const pool = Array.from({ length: 40 }, (_, i) => make(i + 1));
  const input = { resume: [make(1)], forYou: pool, byGenre: [{ genre: 'Action', items: [...pool, make(41), make(41)] }] };
  const visible = selectVisibleRows(input, i => i.media.id % 2 === 1);
  const ids = [...visible.resume, ...visible.forYou, ...visible.byGenre[0]!.items].map(i => i.media.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(visible.resume[0]?.media.id).toBe(1);
  expect(visible.forYou[0]?.media.id).toBe(3);
  expect(ids).toContain(41);
  expect(ids.every(id => id % 2 === 1)).toBe(true);
});

it('el enlace de la portada en RecCard expone el título como nombre accesible', async () => {
  const host = document.createElement('div');
  const root = createRoot(host);
  await act(async () => root.render(<RecCard item={item} badge={null} unconfirmed={false} canPlan onPlan={async () => {}} />));
  expect(host.querySelector('a')?.getAttribute('aria-label')).toBe('Example en AniList');
  await act(async () => root.unmount());
});