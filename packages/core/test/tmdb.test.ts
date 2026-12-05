import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ANILIST_NOTICE,
  chooseTmdbCandidate,
  configureTmdbClient,
  createTmdbClient,
  fetchTmdbProviders,
  findTmdbMatch,
  forgetTmdbMatch,
  getCachedMatch,
  getCachedProviders,
  isValidTmdbToken,
  loadWhereToWatch,
  mergeWatchSources,
  NOT_IN_AR_NOTICE,
  parseTmdbCache,
  pickTmdbMatch,
  resetTmdbClientForTests,
  scoreTmdbMatch,
  searchTmdb,
  serializeTmdbCache,
  setTmdbMatch,
  setTmdbProviders,
  testTmdbToken,
  TMDB_CACHE_LIMIT,
  tmdbRoot,
  type ExternalLink,
  type TmdbAnimeQuery,
  type TmdbCache,
  type TmdbCandidate,
} from '../src/index.ts';
import {
  BEBOP_ANIME_TV,
  BEBOP_LIVE_TV,
  FRIEREN_PROVIDERS,
  FRIEREN_TV,
  FRUITS_2001_TV,
  FRUITS_2019_TV,
  HXH_1999_TV,
  HXH_2011_TV,
  NO_AR_PROVIDERS,
  YOUR_NAME_MOVIE,
  search,
  tv,
} from './fixtures/tmdb.ts';

const TOKEN = 'eyJhbGciOiJIUzI1NiJ9.eyJhdWQiOiJ0ZXN0In0.c2lnbmF0dXJl';
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });

let fetchMock: ReturnType<typeof vi.fn>;
const urls = () => fetchMock.mock.calls.map((c) => new URL(c[0] as string));

beforeEach(() => {
  fetchMock = vi.fn();
  configureTmdbClient({ fetch: fetchMock as unknown as typeof fetch, minIntervalMs: 0, sleep: async () => undefined });
});
afterEach(() => resetTmdbClientForTests());

const anime = (o: Partial<TmdbAnimeQuery> & { romaji: string; english?: string | null; native?: string | null }): TmdbAnimeQuery => ({
  id: o.id ?? 1,
  title: { romaji: o.romaji, english: o.english ?? null, native: o.native ?? null, userPreferred: o.romaji },
  format: o.format ?? 'TV',
  year: o.year === undefined ? 2020 : o.year,
});
const cand = (raw: ReturnType<typeof tv>): TmdbCandidate => ({
  mediaType: 'tv',
  id: raw.id,
  name: raw.name,
  originalName: raw.original_name,
  originalLanguage: raw.original_language,
  genreIds: raw.genre_ids,
  year: Number(raw.first_air_date.slice(0, 4)),
  posterUrl: null,
});

const FRIEREN = anime({ id: 154587, romaji: 'Sousou no Frieren', english: "Frieren: Beyond Journey's End", native: '葬送のフリーレン', year: 2023 });
const HXH_2011 = anime({ id: 11061, romaji: 'HUNTER×HUNTER (2011)', english: 'Hunter x Hunter (2011)', native: 'HUNTER×HUNTER', year: 2011 });
const HXH_1999 = anime({ id: 136, romaji: 'HUNTER×HUNTER', english: 'Hunter x Hunter', native: 'HUNTER×HUNTER', year: 1999 });

describe('cliente de TMDB', () => {
  it('manda el token solo como Bearer a api.themoviedb.org, sin cookies ni referer', async () => {
    fetchMock.mockResolvedValueOnce(json(search(FRIEREN_TV)));
    await searchTmdb('tv', 'Frieren', 2023, TOKEN);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(new URL(url).origin).toBe('https://api.themoviedb.org');
    expect(new URL(url).pathname).toBe('/3/search/tv');
    expect(Object.fromEntries(new URL(url).searchParams)).toEqual({
      query: 'Frieren',
      language: 'es-AR',
      include_adult: 'false',
      page: '1',
      first_air_date_year: '2023',
    });
    expect(init.headers).toEqual({ Authorization: `Bearer ${TOKEN}`, Accept: 'application/json' });
    expect(init).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' });
    expect(url).not.toContain(TOKEN);
  });

  it('rechaza tokens raros (sin pedido) y rutas que no son de la API', async () => {
    expect(isValidTmdbToken('abc')).toBe(false);
    expect(isValidTmdbToken(`${TOKEN}\r\nX-Evil: 1`)).toBe(false);
    await expect(searchTmdb('tv', 'Frieren', null, `${TOKEN}\n`)).rejects.toMatchObject({ code: 'no-token' });
    const client = createTmdbClient({ fetch: fetchMock as unknown as typeof fetch });
    await expect(client.get('https://evil.example/x', {}, TOKEN)).rejects.toMatchObject({ code: 'bad-response' });
    await expect(client.get('/search/tv?x=1', {}, TOKEN)).rejects.toMatchObject({ code: 'bad-response' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('401 → auth; 404 → not-found; 500 → server; red caída → network', async () => {
    fetchMock.mockResolvedValueOnce(json({ status_message: 'Invalid' }, 401));
    await expect(searchTmdb('tv', 'Frieren', null, TOKEN)).rejects.toMatchObject({ code: 'auth' });
    fetchMock.mockResolvedValueOnce(json({}, 404));
    await expect(fetchTmdbProviders('tv', 1, TOKEN)).rejects.toMatchObject({ code: 'not-found' });
    fetchMock.mockResolvedValueOnce(json({}, 503));
    await expect(searchTmdb('tv', 'Frieren', null, TOKEN)).rejects.toMatchObject({ code: 'server' });
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(searchTmdb('tv', 'Frieren', null, TOKEN)).rejects.toMatchObject({ code: 'network' });
  });

  it('un 429 pausa los pedidos siguientes lo que diga Retry-After (sin reintentar solo)', async () => {
    let clock = 1_000_000;
    const waits: number[] = [];
    const client = createTmdbClient({
      fetch: fetchMock as unknown as typeof fetch,
      now: () => clock,
      sleep: async (ms) => {
        waits.push(ms);
        clock += ms;
      },
    });
    fetchMock.mockResolvedValueOnce(json({}, 429, { 'Retry-After': '7' })).mockResolvedValueOnce(json(search()));
    await expect(client.get('/search/tv', {}, TOKEN)).rejects.toMatchObject({ code: 'rate-limit' });
    expect(client.pausedUntil()).toBe(1_000_000 + 7000);
    await client.get('/search/tv', {}, TOKEN);
    expect(waits.at(-1)).toBe(7000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('los pedidos salen de a uno, con espera mínima entre ellos', async () => {
    let clock = 0;
    const started: number[] = [];
    const client = createTmdbClient({
      fetch: (async () => {
        started.push(clock);
        return json(search());
      }) as unknown as typeof fetch,
      minIntervalMs: 100,
      now: () => clock,
      sleep: async (ms) => {
        clock += ms;
      },
    });
    await Promise.all([client.get('/search/tv', {}, TOKEN), client.get('/search/tv', {}, TOKEN), client.get('/search/tv', {}, TOKEN)]);
    expect(started).toEqual([100, 200, 300]);
  });

  it('"Probar" en Ajustes: 200 válido, 401 inválido', async () => {
    fetchMock.mockResolvedValueOnce(json({ success: true })).mockResolvedValueOnce(json({}, 401));
    expect(await testTmdbToken(TOKEN)).toBe(true);
    expect(await testTmdbToken(TOKEN)).toBe(false);
    expect(urls()[0]!.pathname).toBe('/3/authentication');
  });

  it('aborta inmediatamente una espera por 429 cuando se cancela AbortSignal y no bloquea la cola', async () => {
    vi.useFakeTimers();
    try {
      const client = createTmdbClient({
        fetch: fetchMock as unknown as typeof fetch,
        minIntervalMs: 0,
      });
      fetchMock.mockResolvedValueOnce(json({}, 429, { 'Retry-After': '60' }));
      await expect(client.get('/search/tv', {}, TOKEN)).rejects.toMatchObject({ code: 'rate-limit' });

      const controller = new AbortController();
      const pending = client.get('/search/tv', {}, TOKEN, { signal: controller.signal });
      controller.abort();
      await expect(pending).rejects.toMatchObject({ code: 'aborted' });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('scoreTmdbMatch y pickTmdbMatch', () => {
  it('Frieren: el nombre en castellano es corto, pero el nativo coincide exacto', () => {
    const s = scoreTmdbMatch(FRIEREN, cand(FRIEREN_TV));
    expect(s).toMatchObject({ ok: true, nativeExact: true, yearDiff: 0 });
    expect(pickTmdbMatch(FRIEREN, [cand(FRIEREN_TV)])).toMatchObject({ kind: 'match', candidate: { id: 209867 } });
  });

  it('Hunter x Hunter 2011 y 1999: el año separa la nueva de la vieja', () => {
    const both = [cand(HXH_1999_TV), cand(HXH_2011_TV)];
    expect(pickTmdbMatch(HXH_2011, both)).toMatchObject({ kind: 'match', candidate: { id: 46298 } });
    expect(pickTmdbMatch(HXH_1999, both)).toMatchObject({ kind: 'match', candidate: { id: 45952 } });
    expect(scoreTmdbMatch(HXH_2011, cand(HXH_1999_TV)).failed).toEqual(['año']);
  });

  it('Fruits Basket 2019 y 2001: cada una con la suya', () => {
    const fb2019 = anime({ romaji: 'Fruits Basket (2019)', english: 'Fruits Basket (2019)', native: 'フルーツバスケット', year: 2019 });
    const fb2001 = anime({ romaji: 'Fruits Basket', english: 'Fruits Basket', native: 'フルーツバスケット', year: 2001 });
    const both = [cand(FRUITS_2001_TV), cand(FRUITS_2019_TV)];
    expect(pickTmdbMatch(fb2019, both)).toMatchObject({ kind: 'match', candidate: { id: 900001 } });
    expect(pickTmdbMatch(fb2001, both)).toMatchObject({ kind: 'match', candidate: { id: 900002 } });
  });

  it('descarta lo que no es japonés o no es Animación (Cowboy Bebop de acción real)', () => {
    const bebop = anime({ romaji: 'Cowboy Bebop', english: 'Cowboy Bebop', native: 'カウボーイビバップ', year: 1998 });
    expect(scoreTmdbMatch(bebop, cand(BEBOP_LIVE_TV)).failed).toEqual(expect.arrayContaining(['idioma', 'genero', 'año']));
    expect(pickTmdbMatch(bebop, [cand(BEBOP_LIVE_TV), cand(BEBOP_ANIME_TV)])).toMatchObject({ kind: 'match', candidate: { id: 900003 } });
  });

  it('título distinto (< 0,85) sin nativo igual: no pasa', () => {
    const other = anime({ romaji: 'Kimetsu no Yaiba', english: 'Demon Slayer', native: '鬼滅の刃', year: 2019 });
    expect(scoreTmdbMatch(other, cand(FRUITS_2019_TV))).toMatchObject({ ok: false, failed: ['titulo'] });
  });

  it('ambiguo: dos que pasan sin ventaja clara → no elige, ofrece hasta 3', () => {
    const twin = { ...cand(FRUITS_2019_TV), id: 900010 };
    const third = { ...cand(FRUITS_2019_TV), id: 900011, year: 2020 };
    const fb = anime({ romaji: 'Fruits Basket', english: 'Fruits Basket', native: 'フルーツバスケット', year: 2019 });
    const pick = pickTmdbMatch(fb, [cand(FRUITS_2019_TV), twin, third, { ...twin, id: 900012 }]);
    expect(pick.kind).toBe('ambiguous');
    expect(pick.kind === 'ambiguous' && pick.candidates).toHaveLength(3);
  });

  it('si la primera temporada no es segura, nunca elige solo', () => {
    expect(pickTmdbMatch(FRIEREN, [cand(FRIEREN_TV)], { certain: false })).toMatchObject({ kind: 'ambiguous' });
    expect(pickTmdbMatch(FRIEREN, [], { certain: false })).toEqual({ kind: 'none' });
  });

  it('tmdbRoot usa la primera de la cadena; sin cadena y con precuela no es segura', () => {
    const node = (id: number, year: number) => ({
      id,
      type: 'ANIME',
      format: 'TV',
      title: { romaji: `S${id}`, english: null, native: null, userPreferred: `S${id}` },
      season: null,
      seasonYear: year,
      status: 'FINISHED',
      episodes: 12,
      coverImage: null,
      siteUrl: null,
      mediaListEntry: null,
    });
    expect(tmdbRoot({ items: [node(1, 2019), node(2, 2021)], pendingIds: [] }, node(2, 2021))).toMatchObject({ anime: { id: 1, year: 2019 }, certain: true });
    expect(tmdbRoot({ items: [node(1, 2019), node(2, 2021)], pendingIds: [1] }, node(2, 2021)).certain).toBe(false);
    expect(tmdbRoot(null, { ...node(2, 2021), hasPrequel: true })).toMatchObject({ anime: { id: 2 }, certain: false });
  });
});

describe('findTmdbMatch (2 búsquedas como mucho)', () => {
  it('primero el inglés con año; si alcanza, no busca más', async () => {
    fetchMock.mockResolvedValueOnce(json(search(FRIEREN_TV)));
    expect(await findTmdbMatch(FRIEREN, TOKEN)).toMatchObject({ kind: 'match', candidate: { id: 209867 } });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(urls()[0]!.searchParams.get('query')).toBe("Frieren: Beyond Journey's End");
  });

  it('si no hay uno seguro, el romaji sin año; y nada más', async () => {
    fetchMock.mockResolvedValueOnce(json(search())).mockResolvedValueOnce(json(search(HXH_1999_TV, HXH_2011_TV)));
    expect(await findTmdbMatch(HXH_2011, TOKEN)).toMatchObject({ kind: 'match', candidate: { id: 46298 } });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(urls()[1]!.searchParams.get('query')).toBe('HUNTER×HUNTER (2011)');
    expect(urls()[1]!.searchParams.has('first_air_date_year')).toBe(false);
  });

  it('película: search/movie con primary_release_year', async () => {
    fetchMock.mockResolvedValueOnce(json(search(YOUR_NAME_MOVIE)));
    const yourName = anime({ romaji: 'Kimi no Na wa.', english: 'Your Name.', native: '君の名は。', format: 'MOVIE', year: 2016 });
    expect(await findTmdbMatch(yourName, TOKEN)).toMatchObject({ kind: 'match', candidate: { mediaType: 'movie', id: 900005 } });
    expect(urls()[0]!.pathname).toBe('/3/search/movie');
    expect(urls()[0]!.searchParams.get('primary_release_year')).toBe('2016');
  });

  it('un anime que TMDB no tiene: sin coincidencia, después de 2 búsquedas', async () => {
    fetchMock.mockImplementation(async () => json(search()));
    expect(await findTmdbMatch(anime({ romaji: 'Chiisana Anime', english: 'Tiny Anime', year: 2024 }), TOKEN)).toEqual({ kind: 'none' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('OVA, especiales y música no se buscan', async () => {
    expect(await findTmdbMatch(anime({ romaji: 'Algo', format: 'OVA' }), TOKEN)).toEqual({ kind: 'unsupported' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('fetchTmdbProviders', () => {
  it('toma solo Argentina, valida el link de TMDB y arma los logos', async () => {
    fetchMock.mockResolvedValueOnce(json(FRIEREN_PROVIDERS));
    const p = await fetchTmdbProviders('tv', 209867, TOKEN);
    expect(urls()[0]!.pathname).toBe('/3/tv/209867/watch/providers');
    expect(p?.link).toBe('https://www.themoviedb.org/tv/209867-sousou-no-frieren/watch?locale=AR');
    expect(p?.flatrate.map((x) => x.name)).toEqual(['Crunchyroll', 'Netflix']);
    expect(p?.flatrate[0]!.logoUrl).toBe('https://image.tmdb.org/t/p/w92/logo283.png');
    expect(p?.buy.map((x) => x.name)).toEqual(['Apple TV', 'Netflix']);
  });

  it('sin datos de Argentina → null; un link que no es de TMDB se descarta', async () => {
    fetchMock.mockResolvedValueOnce(json(NO_AR_PROVIDERS));
    expect(await fetchTmdbProviders('tv', 900003, TOKEN)).toBeNull();
    fetchMock.mockResolvedValueOnce(json({ results: { AR: { link: 'https://evil.example/x', flatrate: [{ provider_id: 8, provider_name: 'Netflix', logo_path: '/../x.png' }] } } }));
    const p = await fetchTmdbProviders('tv', 1, TOKEN);
    expect(p).toMatchObject({ link: null, flatrate: [{ name: 'Netflix', logoUrl: null }] });
  });
});

const link = (site: string, url: string, extra: Partial<ExternalLink> = {}): ExternalLink => ({
  site,
  url,
  type: 'STREAMING',
  language: null,
  notes: null,
  isDisabled: false,
  color: null,
  icon: null,
  ...extra,
});
const FRIEREN_LINKS = [
  link('Crunchyroll', 'https://www.crunchyroll.com/series/GG5H5XQX4/frieren'),
  link('Netflix', 'https://www.netflix.com/title/81726714'),
  link('Hulu', 'https://www.hulu.com/series/frieren'),
  link('Bilibili TV', 'https://www.bilibili.tv/play/2091318'),
  link('Official Site', 'https://frieren-anime.jp/', { type: 'INFO' }),
];

describe('mergeWatchSources', () => {
  it('TMDB con Argentina: incluidos, alquiler/compra sin repetir, links directos de AniList y JustWatch', async () => {
    fetchMock.mockResolvedValueOnce(json(FRIEREN_PROVIDERS));
    const providers = await fetchTmdbProviders('tv', 209867, TOKEN);
    const s = mergeWatchSources({ status: 'matched', mediaType: 'tv', providers, seasons: 1 }, FRIEREN_LINKS, false);
    expect(s.source).toBe('tmdb');
    expect(s.included.map((c) => [c.name, c.url])).toEqual([
      ['Crunchyroll', 'https://www.crunchyroll.com/series/GG5H5XQX4/frieren'],
      ['Netflix', 'https://www.netflix.com/title/81726714'],
    ]);
    expect(s.rentOrBuy.map((c) => [c.name, c.url])).toEqual([['Apple TV+', providers!.link]]);
    expect(s.attribution.text).toBe('Datos de disponibilidad: JustWatch');
    expect(s.notice).toBeNull();
    expect(s.wholeSeries).toBe(false);
  });

  it('TMDB sin Argentina: lo aclara y deja AniList en "Otras regiones"', () => {
    const s = mergeWatchSources({ status: 'matched', mediaType: 'tv', providers: null, seasons: 3 }, FRIEREN_LINKS, false);
    expect(s.notice).toBe(NOT_IN_AR_NOTICE);
    expect(s.included).toEqual([]);
    expect(s.otherRegions.map((c) => c.name)).toEqual(['Crunchyroll', 'Netflix', 'Hulu', 'Bilibili TV']);
    expect(s.wholeSeries).toBe(true);
  });

  it('sin TMDB: AniList filtrado con PLATAFORMAS_AR y la aclaración', () => {
    const s = mergeWatchSources({ status: 'unavailable' }, FRIEREN_LINKS, false);
    expect(s.source).toBe('anilist');
    expect(s.included.map((c) => c.name)).toEqual(['Crunchyroll', 'Netflix']);
    expect(s.otherRegions.map((c) => c.name)).toEqual(['Hulu', 'Bilibili TV']);
    expect(s.notice).toBe(ANILIST_NOTICE);
    expect(s.attribution).toEqual({ text: 'Según AniList', url: null });
  });

  it('la confirmación de Crunchyroll se suma y nunca se contradice', () => {
    const tmdbWithout = mergeWatchSources(
      { status: 'matched', mediaType: 'tv', providers: { link: null, flatrate: [{ id: 8, name: 'Netflix', logoUrl: null, priority: 1 }], free: [], ads: [], rent: [], buy: [] } },
      FRIEREN_LINKS,
      true,
    );
    expect(tmdbWithout.included.map((c) => [c.name, c.confirmedInAccount])).toEqual([
      ['Crunchyroll', true],
      ['Netflix', false],
    ]);
    const anilistOnly = mergeWatchSources(null, [], true);
    expect(anilistOnly.included).toMatchObject([{ key: 'crunchyroll', confirmedInAccount: true }]);
    expect(anilistOnly.notice).toBeNull();
  });

  it('ignora links deshabilitados, no https, con puerto/credenciales, íconos externos y repetidos', () => {
    const s = mergeWatchSources(null, [
      link('Netflix', 'http://www.netflix.com/title/1'),
      link('Netflix', 'https://user:pass@www.netflix.com/title/1'),
      link('Netflix', 'https://www.netflix.com:8443/title/1'),
      link('Netflix', 'https://www.netflix.com/title/2', { isDisabled: true }),
      link('Amazon Prime Video', 'https://www.primevideo.com/detail/x', { icon: 'https://evil.example/tracker.png' }),
      link('Prime Video', 'https://www.primevideo.com/detail/y'),
    ], false);
    expect(s.included.map((c) => [c.name, c.url, c.logoUrl])).toEqual([['Prime Video', 'https://www.primevideo.com/detail/x', null]]);
  });
});

describe('caché de TMDB', () => {
  const DAY = 86_400_000;
  const t0 = Date.parse('2026-12-05T12:00:00Z');
  const auto = { kind: 'auto', mediaType: 'tv', tmdbId: 209867, name: 'Frieren', year: 2023 } as const;

  it('vigencias: manual para siempre, automático 90 días, sin coincidencia y ambiguo 14, proveedores 24 h', () => {
    let c: TmdbCache = new Map();
    c = setTmdbMatch(c, 1, auto, t0);
    c = setTmdbMatch(c, 2, { kind: 'none' }, t0);
    c = setTmdbMatch(c, 3, { ...auto, kind: 'manual' }, t0);
    c = setTmdbProviders(c, 1, null, t0);
    expect(getCachedMatch(c, 1, t0 + 89 * DAY)).toMatchObject({ kind: 'auto' });
    expect(getCachedMatch(c, 1, t0 + 91 * DAY)).toBeNull();
    expect(getCachedMatch(c, 2, t0 + 13 * DAY)).toEqual({ kind: 'none' });
    expect(getCachedMatch(c, 2, t0 + 15 * DAY)).toBeNull();
    expect(getCachedMatch(c, 3, t0 + 3650 * DAY)).toMatchObject({ kind: 'manual' });
    expect(getCachedProviders(c, 1, t0 + 23 * 3600_000)).toEqual({ data: null, stale: false });
    expect(getCachedProviders(c, 1, t0 + 25 * 3600_000)).toEqual({ data: null, stale: true });
  });

  it('"No es este" borra; cambiar de serie descarta los proveedores viejos', () => {
    let c = setTmdbProviders(setTmdbMatch(new Map(), 1, auto, t0), 1, null, t0);
    c = setTmdbMatch(c, 1, { ...auto, tmdbId: 5 }, t0);
    expect(getCachedProviders(c, 1, t0)).toBeNull();
    expect(forgetTmdbMatch(c, 1).has(1)).toBe(false);
  });

  it('se guarda y se lee; lo raro se descarta; tope de entradas', () => {
    let c: TmdbCache = new Map();
    for (let i = 1; i <= TMDB_CACHE_LIMIT + 20; i++) c = setTmdbMatch(c, i, { kind: 'none' }, t0 + i);
    const back = parseTmdbCache(serializeTmdbCache(c));
    expect(back.size).toBe(TMDB_CACHE_LIMIT);
    expect(back.has(1)).toBe(false);
    expect(back.has(TMDB_CACHE_LIMIT + 20)).toBe(true);

    const junk = JSON.stringify({
      v: 1,
      entries: [
        ['__proto__', { match: { kind: 'none' }, matchedAt: 1, usedAt: 1 }],
        [7, { match: { kind: 'auto', mediaType: 'tv', tmdbId: -1 }, matchedAt: 1, usedAt: 1 }],
        [8, { match: { kind: 'manual', mediaType: 'tv', tmdbId: 9, name: 'X' }, matchedAt: 1, usedAt: 1, providers: { fetchedAt: 1, data: { link: 'https://evil.example', flatrate: [{ id: 1, name: 'N', logoUrl: 'javascript:x' }] } } }],
      ],
    });
    const parsed = parseTmdbCache(junk);
    expect([...parsed.keys()]).toEqual([8]);
    expect(parsed.get(8)!.providers!.data).toMatchObject({ link: null, flatrate: [{ name: 'N', logoUrl: null }] });
    expect(parseTmdbCache('no es json').size).toBe(0);
    expect(parseTmdbCache(null).size).toBe(0);
  });

  it('rechaza path traversal y queries en image.tmdb.org y acepta themoviedb.org con o sin www', () => {
    const raw = JSON.stringify({
      v: 1,
      entries: [
        [
          10,
          {
            match: { kind: 'auto', mediaType: 'tv', tmdbId: 100, name: 'Test', year: 2024 },
            matchedAt: 1,
            usedAt: 1,
            providers: {
              fetchedAt: 1,
              data: {
                link: 'https://themoviedb.org/tv/100/watch?locale=AR',
                flatrate: [
                  { id: 1, name: 'A', logoUrl: 'https://image.tmdb.org/t/p/../../evil?x=1', priority: 1 },
                  { id: 2, name: 'B', logoUrl: 'https://image.tmdb.org/t/p/w92/ok.png?track=1', priority: 2 },
                  { id: 3, name: 'C', logoUrl: 'https://image.tmdb.org/t/p/w92/ok_logo.png', priority: 3 },
                ],
                free: [],
                ads: [],
                rent: [],
                buy: [],
              },
            },
          },
        ],
        [
          11,
          {
            match: {
              kind: 'ambiguous',
              candidates: [
                {
                  mediaType: 'tv',
                  id: 11,
                  name: 'C',
                  originalName: 'C',
                  originalLanguage: 'ja',
                  genreIds: [16],
                  year: 2024,
                  posterUrl: 'https://image.tmdb.org/t/p/%2e%2e/evil.jpg',
                },
              ],
            },
            matchedAt: 1,
            usedAt: 1,
          },
        ],
      ],
    });
    const parsed = parseTmdbCache(raw);
    expect(parsed.get(10)?.providers?.data?.link).toBe('https://themoviedb.org/tv/100/watch?locale=AR');
    expect(parsed.get(10)?.providers?.data?.flatrate.map((p) => p.logoUrl)).toEqual([
      null,
      null,
      'https://image.tmdb.org/t/p/w92/ok_logo.png',
    ]);
    const amb = parsed.get(11)?.match;
    expect(amb?.kind === 'ambiguous' && amb.candidates[0]?.posterUrl).toBeNull();
  });
});

describe('loadWhereToWatch (la ficha de punta a punta)', () => {
  const base = { anime: FRIEREN, certain: true, anilistLinks: FRIEREN_LINKS, crunchyrollConfirmed: false, seasons: 1 };

  it('sin token: AniList, sin pedidos', async () => {
    const r = await loadWhereToWatch({ ...base, token: null, cache: new Map() });
    expect(r).toMatchObject({ requests: 0, match: null, sources: { source: 'anilist' } });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('primera vez: 1 búsqueda + proveedores; la segunda sale del caché sin pedidos', async () => {
    fetchMock.mockResolvedValueOnce(json(search(FRIEREN_TV))).mockResolvedValueOnce(json(FRIEREN_PROVIDERS));
    const first = await loadWhereToWatch({ ...base, token: TOKEN, cache: new Map(), now: Date.parse('2026-12-05T12:00:00Z') });
    expect(first.requests).toBe(2);
    expect(first.sources.source).toBe('tmdb');
    expect(first.match).toMatchObject({ kind: 'auto', tmdbId: 209867 });
    const again = await loadWhereToWatch({ ...base, token: TOKEN, cache: first.cache, now: Date.parse('2026-12-05T18:00:00Z') });
    expect(again.requests).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('como mucho 3 pedidos por ficha', async () => {
    fetchMock
      .mockResolvedValueOnce(json(search()))
      .mockResolvedValueOnce(json(search(HXH_1999_TV, HXH_2011_TV)))
      .mockResolvedValueOnce(json(NO_AR_PROVIDERS));
    const r = await loadWhereToWatch({ ...base, anime: HXH_2011, token: TOKEN, cache: new Map() });
    expect(r.requests).toBe(3);
    expect(r.sources.notice).toBe(NOT_IN_AR_NOTICE);
  });

  it('ambiguo: AniList y los candidatos; al elegir uno queda manual', async () => {
    const fb = anime({ id: 50, romaji: 'Fruits Basket', english: 'Fruits Basket', native: 'フルーツバスケット', year: 2019 });
    const twin = { ...FRUITS_2019_TV, id: 900010 };
    fetchMock.mockImplementation(async () => json(search(FRUITS_2019_TV, twin)));
    const r = await loadWhereToWatch({ ...base, anime: fb, token: TOKEN, cache: new Map() });
    expect(r.sources.source).toBe('anilist');
    expect(r.candidates.map((c) => c.id)).toEqual([900001, 900010]);
    const chosen = chooseTmdbCandidate(r.cache, 50, r.candidates[1]!);
    expect(getCachedMatch(chosen, 50)).toMatchObject({ kind: 'manual', tmdbId: 900010 });
  });

  it('token inválido (401): cae a AniList, avisa y no guarda "sin coincidencia"', async () => {
    fetchMock.mockResolvedValueOnce(json({}, 401));
    const r = await loadWhereToWatch({ ...base, token: TOKEN, cache: new Map() });
    expect(r).toMatchObject({ tokenInvalid: true, sources: { source: 'anilist' } });
    expect(r.cache.size).toBe(0);
  });

  it('si TMDB falla al renovar proveedores, muestra los anteriores', async () => {
    const t0 = Date.parse('2026-12-05T12:00:00Z');
    let cache = setTmdbMatch(new Map(), FRIEREN.id, { kind: 'auto', mediaType: 'tv', tmdbId: 209867, name: 'Frieren', year: 2023 }, t0);
    cache = setTmdbProviders(cache, FRIEREN.id, { link: null, flatrate: [{ id: 8, name: 'Netflix', logoUrl: null, priority: 1 }], free: [], ads: [], rent: [], buy: [] }, t0);
    fetchMock.mockResolvedValueOnce(json({}, 503));
    const r = await loadWhereToWatch({ ...base, token: TOKEN, cache, now: t0 + 2 * 86_400_000 });
    expect(r.sources.included.map((c) => c.name)).toEqual(['Netflix']);
    expect(r.requests).toBe(1);
  });

  it('abrir primero T2 (certain: false) no cachea T1 como ambiguous ni bloquea el auto-emparejamiento posterior', async () => {
    fetchMock
      .mockResolvedValueOnce(json(search(FRIEREN_TV)))
      .mockResolvedValueOnce(json(search(FRIEREN_TV)))
      .mockResolvedValueOnce(json(search(FRIEREN_TV)))
      .mockResolvedValueOnce(json(FRIEREN_PROVIDERS));

    // Primera apertura desde T2 sin certeza (certain: false)
    const fromT2 = await loadWhereToWatch({ ...base, certain: false, token: TOKEN, cache: new Map() });
    expect(fromT2.sources.source).toBe('anilist');
    expect(fromT2.candidates).toHaveLength(1);
    expect(fromT2.cache.has(FRIEREN.id)).toBe(false);

    // Al abrir T1 directamente (certain: true), auto-empareja sin quedar bloqueado
    const fromT1 = await loadWhereToWatch({ ...base, certain: true, token: TOKEN, cache: fromT2.cache });
    expect(fromT1.sources.source).toBe('tmdb');
    expect(fromT1.match).toMatchObject({ kind: 'auto', tmdbId: 209867 });

    // Incluso si existía un caché viejo con ambiguous de 1 candidato, certain: true lo recalcula
    const legacyCache = setTmdbMatch(new Map(), FRIEREN.id, { kind: 'ambiguous', candidates: [cand(FRIEREN_TV)] });
    fetchMock.mockResolvedValueOnce(json(search(FRIEREN_TV))).mockResolvedValueOnce(json(FRIEREN_PROVIDERS));
    const recovered = await loadWhereToWatch({ ...base, certain: true, token: TOKEN, cache: legacyCache });
    expect(recovered.sources.source).toBe('tmdb');
    expect(recovered.match).toMatchObject({ kind: 'auto', tmdbId: 209867 });
  });
});
