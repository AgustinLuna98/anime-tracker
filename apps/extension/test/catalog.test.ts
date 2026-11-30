import type { DubRequestItem } from '@anime-tracker/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';

const cr = vi.hoisted(() => ({ crGet: vi.fn(), hasFreshCrToken: vi.fn() }));
vi.mock('../lib/crunchyroll-api.ts', () => cr);

const { resolveDubInfo, DUB_CACHE_MS } = await import('../lib/crunchyroll-catalog.ts');

const item = (overrides: Partial<DubRequestItem> = {}): DubRequestItem => ({
  anilistId: 1,
  titles: ['Frieren'],
  crunchyrollUrl: 'https://www.crunchyroll.com/series/GG5H5XQ7D/frieren',
  seasonIndex: 1,
  episodes: null,
  ...overrides,
});
const ok = (body: unknown) => ({ status: 200, body });
const seasons = ok({
  data: [
    { season_number: 1, audio_locales: ['ja-JP', 'es-419'] },
    { season_number: 2, audio_locales: ['ja-JP', 'es-ES'] },
  ],
});
const series = ok({ data: [{ audio_locales: ['ja-JP', 'es-419'] }] });

beforeEach(() => {
  fakeBrowser.reset();
  vi.clearAllMocks();
  cr.hasFreshCrToken.mockResolvedValue(true);
  cr.crGet.mockImplementation(async (url: string) => (url.includes('/seasons') ? seasons : series));
});

describe('resolveDubInfo', () => {
  it('usa la caché de 7 días sin pedir nada', async () => {
    const cached = { onCrunchyroll: true, latam: true, spain: false, level: 'season' };
    await fakeBrowser.storage.local.set({ 'dub:1': { at: Date.now() - DUB_CACHE_MS + 60_000, result: cached } });
    expect(await resolveDubInfo([item()], { allowOpenTab: false })).toEqual({ 1: cached });
    expect(cr.crGet).not.toHaveBeenCalled();
  });

  it('vuelve a consultar si la caché venció', async () => {
    const cached = { onCrunchyroll: false, latam: false, spain: false, level: 'series' };
    await fakeBrowser.storage.local.set({ 'dub:1': { at: Date.now() - DUB_CACHE_MS - 1, result: cached } });
    const result = await resolveDubInfo([item()], { allowOpenTab: false });
    expect(result[1]).toMatchObject({ onCrunchyroll: true, latam: true });
  });

  it('sin token reciente y sin permiso para abrir pestañas, solo devuelve la caché', async () => {
    cr.hasFreshCrToken.mockResolvedValue(false);
    expect(await resolveDubInfo([item()], { allowOpenTab: false })).toEqual({});
    expect(cr.crGet).not.toHaveBeenCalled();
  });

  it('con permiso para abrir pestañas consulta aunque no haya token', async () => {
    cr.hasFreshCrToken.mockResolvedValue(false);
    const result = await resolveDubInfo([item()], { allowOpenTab: true });
    expect(result[1]).toMatchObject({ latam: true });
    expect(cr.crGet.mock.calls[0]![1]).toEqual({ allowOpenTab: true });
  });

  it('elige la temporada según su número: la 2 no tiene latino aunque la 1 sí', async () => {
    const result = await resolveDubInfo([item({ seasonIndex: 2 })], { allowOpenTab: false });
    expect(result[1]).toEqual({ onCrunchyroll: true, latam: false, spain: true, level: 'season' });
    expect(cr.crGet.mock.calls[0]![0]).toContain('/content/v2/cms/series/GG5H5XQ7D/seasons');
  });

  it('sin número de temporada usa el dato de la serie', async () => {
    const result = await resolveDubInfo([item({ seasonIndex: null })], { allowOpenTab: false });
    expect(result[1]).toEqual({ onCrunchyroll: true, latam: true, spain: false, level: 'series' });
    expect(cr.crGet.mock.calls.map((c) => c[0])).toEqual([
      expect.stringContaining('/content/v2/cms/series/GG5H5XQ7D?'),
    ]);
  });

  it('si la temporada no aparece en Crunchyroll, usa el dato de la serie', async () => {
    const result = await resolveDubInfo([item({ seasonIndex: 5 })], { allowOpenTab: false });
    expect(result[1]).toMatchObject({ latam: true, level: 'series' });
  });

  it('sin link busca por título y acepta solo coincidencias seguras', async () => {
    cr.crGet.mockImplementation(async (url: string) =>
      url.includes('/discover/search')
        ? ok({ data: [{ items: [{ id: 'GX1', type: 'series', title: 'Frieren', series_metadata: { audio_locales: ['es-419'] } }] }] })
        : seasons,
    );
    const found = await resolveDubInfo([item({ anilistId: 2, crunchyrollUrl: null, seasonIndex: null })], { allowOpenTab: false });
    expect(found[2]).toEqual({ onCrunchyroll: true, latam: true, spain: false, level: 'series' });
    expect(cr.crGet.mock.calls[0]![0]).toContain('q=Frieren');

    const notFound = await resolveDubInfo(
      [item({ anilistId: 3, titles: ['Fire Force'], crunchyrollUrl: null, seasonIndex: null })],
      { allowOpenTab: false },
    );
    expect(notFound[3]).toEqual({ onCrunchyroll: false, latam: false, spain: false, level: 'series' });
  });

  it('prueba con todos los títulos del anime', async () => {
    cr.crGet.mockResolvedValue(
      ok({ data: [{ items: [{ id: 'GX1', type: 'series', title: "Frieren: Beyond Journey's End", series_metadata: { audio_locales: ['es-ES'] } }] }] }),
    );
    const result = await resolveDubInfo(
      [item({ crunchyrollUrl: null, seasonIndex: null, titles: ['Sousou no Frieren', "Frieren: Beyond Journey's End"] })],
      { allowOpenTab: false },
    );
    expect(result[1]).toMatchObject({ onCrunchyroll: true, spain: true });
  });

  it('una respuesta que no entendemos da "unknown" y no se guarda', async () => {
    cr.crGet.mockResolvedValue(ok({ foo: 1 }));
    const result = await resolveDubInfo([item({ seasonIndex: null })], { allowOpenTab: false });
    expect(result[1]).toBe('unknown');
    expect(await fakeBrowser.storage.local.get('dub:1')).toEqual({});
  });

  it('si la temporada tiene otra cantidad de episodios, no es segura: usa la serie', async () => {
    cr.crGet.mockImplementation(async (url: string) =>
      url.includes('/seasons')
        ? ok({ data: [{ season_number: 2, audio_locales: ['ja-JP', 'es-419'], number_of_episodes: 12 }] })
        : ok({ data: [{ audio_locales: ['ja-JP'] }] }),
    );
    const mismatch = await resolveDubInfo([item({ seasonIndex: 2, episodes: 11 })], { allowOpenTab: false });
    expect(mismatch[1]).toEqual({ onCrunchyroll: true, latam: false, spain: false, level: 'series' });
    const match = await resolveDubInfo([item({ anilistId: 2, seasonIndex: 2, episodes: 12 })], { allowOpenTab: false });
    expect(match[2]).toMatchObject({ latam: true, level: 'season' });
  });

  it('una serie sin idiomas de audio es "unknown", no "sin doblaje"', async () => {
    cr.crGet.mockResolvedValue(ok({ data: [{ audio_locales: [] }] }));
    const result = await resolveDubInfo([item({ seasonIndex: null })], { allowOpenTab: false });
    expect(result[1]).toBe('unknown');
  });

  it('una búsqueda con resultados que no entendemos es "unknown", no "no está"', async () => {
    cr.crGet.mockResolvedValue(ok({ data: [{ items: [{ slug: 'frieren', name: 'Frieren' }] }] }));
    const result = await resolveDubInfo([item({ crunchyrollUrl: null, seasonIndex: null })], { allowOpenTab: false });
    expect(result[1]).toBe('unknown');
    expect(await fakeBrowser.storage.local.get('dub:1')).toEqual({});
  });

  it('si Crunchyroll pide una pausa (429), deja de consultar', async () => {
    cr.crGet.mockResolvedValue({ status: 429, body: null });
    const result = await resolveDubInfo([item(), item({ anilistId: 2 }), item({ anilistId: 3 }), item({ anilistId: 4 }), item({ anilistId: 5 }), item({ anilistId: 6 })], {
      allowOpenTab: false,
    });
    expect(result).toEqual({});
    expect(cr.crGet.mock.calls.length).toBeLessThanOrEqual(4);
  });

  it('guarda los resultados para la próxima', async () => {
    await resolveDubInfo([item()], { allowOpenTab: false });
    const stored = (await fakeBrowser.storage.local.get('dub:1')) as { 'dub:1': { at: number; result: unknown } };
    expect(stored['dub:1'].result).toMatchObject({ latam: true });
  });

  it('si el token se pierde a mitad de camino, deja afuera lo que falta', async () => {
    cr.crGet.mockResolvedValueOnce(seasons).mockResolvedValue(null);
    const result = await resolveDubInfo([item(), item({ anilistId: 2 }), item({ anilistId: 3 })], { allowOpenTab: false });
    expect(Object.keys(result)).toEqual(['1']);
  });

  it('un error de red en un anime no frena a los demás', async () => {
    cr.crGet.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue(seasons);
    const result = await resolveDubInfo([item(), item({ anilistId: 2 })], { allowOpenTab: false });
    expect(result[1]).toBe('unknown');
    expect(result[2]).toMatchObject({ latam: true });
  });
});
