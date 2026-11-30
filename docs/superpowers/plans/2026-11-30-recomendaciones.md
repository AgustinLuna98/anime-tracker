# Recomendaciones Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Respetar el límite de AniList (PR 1) y sumar la pestaña Recomendaciones con filas personalizadas, filtros por puntaje y doblaje (AniList + Crunchyroll por temporada vía la extensión) (PR 2).

**Architecture:** Toda la lógica de gustos, candidatos, ranking y doblaje vive en `packages/core` como funciones puras con tests. `apps/web` arma la pestaña, cachea en `localStorage` y le pide a la extensión los datos de Crunchyroll por el puente `postMessage` existente. `apps/extension` suma el mensaje `dub-info` con su cliente de Crunchyroll y caché de 7 días.

**Tech Stack:** pnpm monorepo, TypeScript 5.9, React 19, TanStack Query 5, Tailwind 4, Vite 8, WXT 0.21 (MV3), Vitest 5 (+ happy-dom y `wxt/testing` en la extensión), Playwright para la prueba de punta a punta.

**Spec:** `docs/superpowers/specs/2026-11-30-recomendaciones-design.md`

## Global Constraints

- AniList: un pedido cada **2100 ms** como mínimo; 429 o error de red → esperar `Retry-After` + 1 s (o **61 s**) y reintentar hasta **4** veces.
- Guardados en lote: **10** mutaciones por pedido.
- Peso de entrada: COMPLETED = **1**; CURRENT/PAUSED = `progreso / episodios × 0,8` (episodios desconocidos = **12**); DROPPED, PLANNING, REPEATING = **0** para el perfil; puntaje propio multiplica por `puntaje / 70`.
- Géneros principales: hasta **5**, cada uno con ≥ **5 %** del peso total.
- Candidatos: nunca COMPLETED, DROPPED, REPEATING, CURRENT, PAUSED; sí PLANNING (marca "En tus pendientes"); `isAdult: false`; status ≠ `NOT_YET_RELEASED`; formatos `TV`, `TV_SHORT`, `ONA`, `MOVIE`.
- Filas: "Para vos" hasta **20**; por género hasta **20** (pedir **30**); "Para retomar" = CURRENT/PAUSED con progreso < episodios.
- Filtro de puntaje: Todos / 60+ / 70+ / 80+, por defecto **70+**. Doblaje: Todos / Con doblaje en español / Solo latino, por defecto **Todos**. Ambos en `localStorage`.
- Caché de recomendaciones: **12 h** o hasta que cambie el `updatedAt` máximo de la lista. Caché de doblaje en la extensión: **7 días**.
- La extensión **nunca** abre pestañas de Crunchyroll desde Recomendaciones salvo al tocar "Consultar doblajes en Crunchyroll".
- Textos visibles en español rioplatense, como el resto de la app (voseo: "Mirá", "Tocá").
- Copias exactas: "Para vos", "Para retomar", "Nada con estos filtros", "Quiero verlo", "Ver en Crunchyroll", "Consultar doblajes en Crunchyroll", "Doblaje latino", "Doblaje España", "Doblaje en español", "En tus pendientes", "Necesita la extensión (en la compu)", "sin confirmar".

## Review Focus

1. **Lista casi vacía** (cuenta nueva, nada completado): el perfil queda vacío; "Para vos" cae a los mejor puntuados y no hay filas por género. Nada se rompe. → test en Task 4 y Task 5.
2. **AniList pide una pausa a mitad de la carga**: las filas que ya llegaron quedan; el resto muestra el aviso de pausa y termina solo. → test e2e en Task 8.
3. **Sin extensión o extensión vieja**: "Solo latino" deshabilitado con su explicación; la app no queda esperando (timeout corto). → test en Task 7 y e2e en Task 8.
4. **Anime sin `averageScore`** (null): pasa con "Todos", no pasa 60+/70+/80+. → test en Task 5.
5. **Respuesta de Crunchyroll con forma desconocida**: el doblaje queda "sin dato" (cae a AniList), nunca "sin doblaje", y no tira error. → test en Task 6.

---

## PR 1: límite de AniList (rama `arreglo-limite-anilist`)

### Task 1: Cliente de AniList que respeta el límite

**Files:**
- Modify: `packages/core/src/anilist/client.ts` (ya en WIP)
- Modify: `packages/core/src/anilist/api.ts` (`saveEntries`, ya en WIP)
- Test: `packages/core/test/client.test.ts` (ya escrito, sin correr)

**Interfaces:**
- Produces: `MIN_INTERVAL_MS = 2100`; `onRateLimitPause(listener: (p: RateLimitPause | null) => void): () => void`; `interface RateLimitPause { until: number; reason: 'rate-limit' | 'network' }`; `saveEntries(token: string, inputs: SaveEntryInput[], onProgress?: (done: number, total: number) => void, batchSize = 10): Promise<SaveEntriesResult>`; `interface SaveEntriesResult { saved: SaveEntryInput[]; failed: { input: SaveEntryInput; error: string }[] }`.

- [ ] **Step 1:** Correr `pnpm --filter @anime-tracker/core exec vitest run test/client.test.ts` y anotar qué falla.
- [ ] **Step 2:** Ajustar `client.ts`/`api.ts` hasta que pasen los 6 tests (Retry-After, error de red, rendirse a los 5 intentos, ≥ 2000 ms entre pedidos, lote de 12 = 2 pedidos con `e9: SaveMediaListEntry`, aislar el que falla).
- [ ] **Step 3:** `pnpm --filter @anime-tracker/core test` y `typecheck` en verde (los tests viejos que dependían de 700 ms no deben tardar: si alguno hace pedidos reales al cliente, usar timers falsos).
- [ ] **Step 4:** Commit `Respetar el límite de 30 consultas por minuto de AniList`.

### Task 2: Importación que no pierde títulos

**Files:**
- Modify: `packages/core/src/importer.ts` (ya en WIP: `ImportCandidate.error?: string`)
- Modify: `apps/web/src/components/Import.tsx`
- Modify: `apps/web/src/components/Watching.tsx` (estado vacío)
- Create: `apps/web/src/components/RateLimitNotice.tsx`
- Test: `packages/core/test/importer.test.ts` (ya tiene el caso de error)

**Interfaces:**
- Consumes: Task 1.
- Produces: `<RateLimitNotice />` (se suscribe a `onRateLimitPause` y muestra "AniList pidió una pausa, sigo en N s" con cuenta regresiva; no renderiza nada si no hay pausa). La usa también Task 8.

- [ ] **Step 1:** Correr el test de importer con error y verlo pasar/fallar; dejarlo en verde.
- [ ] **Step 2:** `Import.tsx`: guardar los grupos en estado; en la revisión, si hay candidatos con `error`, una franja arriba "No pude buscar N títulos porque AniList pidió una pausa" con botón **Reintentar** que vuelve a correr `buildImportCandidates` solo para esos grupos y reemplaza por `key`.
- [ ] **Step 3:** `runImport` usa `saveEntries` (lotes de 10) en vez de `saveEntry` uno por uno; pantalla final con "Reintentar los que fallaron" si `failed` no está vacío.
- [ ] **Step 4:** `<RateLimitNotice />` en las pantallas de "Buscando…" y "Guardando…", y una estimación "≈ N min" (`grupos × 2,1 s`).
- [ ] **Step 5:** `Watching.tsx`, estado vacío: agregar "Si importaste series terminadas, están en Completados" con botón a esa pestaña (prop nueva `onCompleted: () => void` desde `App.tsx`).
- [ ] **Step 6:** `pnpm test && pnpm typecheck && pnpm build` en verde; prueba e2e rápida (script de scratchpad de PR 1) con un mock que devuelve 429 en el 3.er pedido: la importación termina y guarda todo.
- [ ] **Step 7:** Commit, push, PR "Respetar el límite de AniList y no perder títulos al importar". Mergeado este PR, rebasear `recomendaciones` sobre `main`.

## PR 2: recomendaciones (rama `recomendaciones`)

### Task 3: Consultas y tipos de AniList para recomendaciones

**Files:**
- Modify: `packages/core/src/anilist/types.ts`, `queries.ts`, `api.ts`
- Test: `packages/core/test/recommend-api.test.ts`

**Interfaces:**
- Produces:
  - `interface RecMedia extends Media { genres: string[]; averageScore: number | null; isAdult: boolean; externalLinks: { site: string; url: string }[] | null; hasSpanishVoices: boolean }` (`hasSpanishVoices` se calcula al parsear `characters.edges[].voiceActors`).
  - `interface ProfileEntry { mediaId: number; status: MediaListStatus; progress: number; score: number; updatedAt: number; media: RecMedia }` (el `media.relations` trae solo edges PREQUEL/SEQUEL con `node { id format type }`).
  - `fetchProfile(token: string, userId: number): Promise<ProfileEntry[]>` — una consulta `MediaListCollection` sin filtro de estado, con `scoreFormat: POINT_100`.
  - `fetchRecommendationsFor(token: string, ids: number[]): Promise<{ sourceId: number; rating: number; media: RecMedia }[]>` — una consulta `Page { media(id_in: $ids) { id recommendations(perPage: 10, sort: RATING_DESC) { nodes { rating mediaRecommendation { ...RecFields } } } } }`.
  - `fetchGenreRows(token: string, genres: string[], perGenre = 30): Promise<Record<string, RecMedia[]>>` — una consulta con alias `g0..gN: Page(perPage: 30) { media(genre: $gN, type: ANIME, sort: [SCORE_DESC], isAdult: false, format_in: [TV, TV_SHORT, ONA, MOVIE]) }`; si AniList responde error de complejidad (`status` 400/413 con "complexity" en el mensaje), reintentar de a un género por pedido.
  - `addToPlanning(token: string, mediaId: number): Promise<ListProgress>` (= `saveEntry` con `status: 'PLANNING', progress: 0`).
  - Fragmento `REC_FIELDS` = `MediaFields` + `genres averageScore isAdult externalLinks { site url } relations { edges { relationType node { id format type } } } characters(perPage: 4, sort: [ROLE]) { edges { voiceActors(language: SPANISH) { id } } }`.

- [ ] **Step 1:** Test `parseRecMedia marca hasSpanishVoices`: un nodo con `characters.edges[0].voiceActors = [{ id: 1 }]` → `true`; con listas vacías → `false`.
- [ ] **Step 2:** Test `fetchGenreRows arma un pedido con alias por género` (fetch simulado): `['Action','Drama']` → un solo pedido cuyo `query` contiene `g0:` y `g1:` y devuelve `{ Action: [...], Drama: [...] }`; si la respuesta es `{ errors: [{ message: 'Max query complexity', status: 400 }] }`, hace 2 pedidos.
- [ ] **Step 3:** Correr, ver fallar, implementar, ver pasar (`vitest run test/recommend-api.test.ts`).
- [ ] **Step 4:** Commit.

### Task 4: Perfil de gustos

**Files:**
- Create: `packages/core/src/recommend/profile.ts`
- Test: `packages/core/test/profile.test.ts`

**Interfaces:**
- Consumes: `ProfileEntry` (Task 3).
- Produces: `interface TasteProfile { weights: Record<string, number>; topGenres: string[]; favorites: number[] }` y `buildTasteProfile(entries: ProfileEntry[]): TasteProfile`. `weights` suma 1 (o `{}` si no hay peso). `favorites` = hasta 10 `mediaId` con mayor peso de entrada (> 0).

- [ ] **Step 1:** Tests con los valores del spec:
  - completado de 12 eps con géneros `['Action','Drama']` y en curso 6/12 `['Action']` → peso Action = (1 + 0,4) / (1 + 1 + 0,4) ≈ 0,583; Drama ≈ 0,417.
  - en curso con `episodes: null` y progreso 6 → peso de entrada 0,4.
  - DROPPED, PLANNING y REPEATING no suman.
  - puntaje 35 sobre 100 en un completado → peso de entrada 0,5.
  - `topGenres` excluye géneros con < 5 % y corta en 5.
  - lista vacía → `{ weights: {}, topGenres: [], favorites: [] }` (Review Focus 1).
- [ ] **Step 2:** Ver fallar, implementar, ver pasar, commit.

### Task 5: Candidatos, ranking y filas

**Files:**
- Create: `packages/core/src/recommend/rows.ts`
- Test: `packages/core/test/rows.test.ts`

**Interfaces:**
- Consumes: Tasks 3 y 4.
- Produces:
  - `interface RecItem { media: RecMedia; score: number; reason: string; planned: boolean; seasonIndex: number | null; progress?: number }` (`seasonIndex`: 1 si no tiene PREQUEL; `n+1` si la precuela está en su lista con índice conocido; `null` si no se sabe).
  - `isRecommendable(media: RecMedia, list: Map<number, ProfileEntry>): boolean` (reglas de Global Constraints + descartar si tiene un PREQUEL de formato TV/TV_SHORT/ONA/MOVIE que no está COMPLETED en su lista).
  - `buildRows(input: { profile: TasteProfile; list: ProfileEntry[]; recommendations: { sourceId: number; rating: number; media: RecMedia }[]; genreRows: Record<string, RecMedia[]> }): { forYou: RecItem[]; resume: RecItem[]; byGenre: { genre: string; items: RecItem[] }[] }`.
  - `passesScore(media: RecMedia, min: 0 | 60 | 70 | 80): boolean`.
  - Puntaje "Para vos": `0,6 × afinidad + 0,3 × averageScore/100 + 0,1 × min(rating/50, 1)` (afinidad = suma de `weights` de sus géneros, tope 1).
  - Motivos: `Porque te gustó ${título}` (si vino de `recommendations`, título de la fuente con mayor `rating`), si no `Te gusta ${g1} y ${g2}` (sus 2 géneros con más peso en el perfil; uno solo → `Te gusta ${g1}`); por género: `★ ${averageScore} en AniList`; retomar: `Vas por el ep ${progress} de ${episodes ?? '?'}`.
  - Géneros traducidos para mostrar con `genreLabel(genre: string): string` (Action→Acción, Adventure→Aventura, Comedy→Comedia, Drama, Fantasy→Fantasía, Horror→Terror, Mystery→Misterio, Psychological→Psicológico, Romance, Sci-Fi→Ciencia ficción, Slice of Life→Recuentos de la vida, Sports→Deportes, Supernatural→Sobrenatural, Thriller, Mecha, Music→Música, Mahou Shoujo; otros sin traducir).

- [ ] **Step 1:** Tests:
  - `isRecommendable`: false para COMPLETED/DROPPED/REPEATING/CURRENT/PAUSED, adulto, `NOT_YET_RELEASED`, `SPECIAL`, secuela con precuela TV no completada; true para PLANNING y para secuela con precuela COMPLETED.
  - `buildRows`: "Para vos" ordena primero el de más afinidad aunque tenga menos puntaje (Action 0,9 / score 70 gana a Romance 0,1 / score 90), no repite ids, máx 20, `planned: true` para PLANNING.
  - `resume`: solo CURRENT/PAUSED con `progress < episodes`, menos episodios restantes primero a igual afinidad.
  - `byGenre`: una fila por `topGenres`, sin no recomendables, máx 20.
  - perfil vacío → `forYou` = candidatos ordenados por `averageScore`, `byGenre` vacío (Review Focus 1).
  - `passesScore`: `averageScore: null` pasa con 0, no con 60 (Review Focus 4).
  - `seasonIndex`: 1 sin precuela; 2 con precuela completada que no tiene precuela.
- [ ] **Step 2:** Ver fallar, implementar, ver pasar, commit.

### Task 6: Doblaje: marcas y parsers de Crunchyroll

**Files:**
- Create: `packages/core/src/recommend/dub.ts`
- Test: `packages/core/test/dub.test.ts`

**Interfaces:**
- Produces:
  - `interface CrDubInfo { onCrunchyroll: boolean; latam: boolean; spain: boolean; level: 'season' | 'series' }` y `type CrDubResult = CrDubInfo | 'unknown'`.
  - `type DubBadge = 'latam' | 'spain' | 'spanish' | null` y `dubBadge(hasSpanishVoices: boolean, cr: CrDubResult | undefined): DubBadge` (tabla del spec).
  - `dubLabel(badge: DubBadge, level?: 'season' | 'series'): string | null` → "Doblaje latino" / "Doblaje España" / "Doblaje en español", con " (serie)" si `level === 'series'`.
  - `passesDub(badge: DubBadge, filter: 'all' | 'spanish' | 'latam'): boolean`.
  - `crunchyrollSeriesId(url: string): string | null` (`/series/([A-Z0-9]+)`).
  - `parseCrAudioLocales(body: unknown): string[] | null` — acepta `{ data: [{ audio_locales }] }`, `{ audio_locales }`, y `series_metadata.audio_locales`; null si no encuentra.
  - `parseCrSeasons(body: unknown): { seasonNumber: number; audioLocales: string[] }[]` — junta por `season_number` las variantes de doblaje (unión de locales).
  - `parseCrSearch(body: unknown): { id: string; title: string; audioLocales: string[] }[]` — acepta `{ data: [{ items: [...] }] }` y `{ items: [...] }`.
  - `crDubFrom(locales: string[], level: 'season' | 'series'): CrDubInfo`.

- [ ] **Step 1:** Tests: tabla de marcas (cr latam → 'latam'; cr spain solo → 'spain'; cr sin español + AniList sí → 'spanish'; 'unknown' + AniList sí → 'spanish'; nada → null); `passesDub`; los tres formatos de `parseCrAudioLocales`; `parseCrSeasons` junta dos entradas `season_number: 2` (`ja-JP` y `es-419`) en una; cuerpo raro (`{ foo: 1 }`, `null`) → null / `[]` sin tirar (Review Focus 5).
- [ ] **Step 2:** Ver fallar, implementar, ver pasar, commit.

### Task 7: Extensión: mensaje `dub-info`

**Files:**
- Create: `apps/extension/lib/crunchyroll-catalog.ts`
- Modify: `apps/extension/lib/crunchyroll-api.ts` (exportar `crGet(url: string, opts: { allowOpenTab: boolean }): Promise<{ status: number; body: unknown } | null>`: usa el token reciente; sin token devuelve `null` si `allowOpenTab` es false, y si es true hace lo mismo que la importación; reintenta una vez ante 401)
- Modify: `apps/extension/lib/messages.ts`, `entrypoints/background.ts`, `entrypoints/app-bridge.content.ts`
- Modify: `apps/extension/package.json` y `wxt.config.ts` (versión **0.2.0**)
- Test: `apps/extension/test/catalog.test.ts`

**Interfaces:**
- Consumes: Task 6.
- Produces:
  - Mensaje `{ type: 'dub-info'; items: DubRequestItem[]; allowOpenTab: boolean }` con `interface DubRequestItem { anilistId: number; title: string; crunchyrollUrl: string | null; seasonIndex: number | null }`; respuesta `{ ok: true; results: Record<number, CrDubResult> }` o `{ ok: false; error: string }`.
  - Puente: la app manda `{ source: 'anime-tracker-app', type: 'dub-info', requestId, items, allowOpenTab }`, la extensión responde `{ source: 'anime-tracker-ext', type: 'dub-info-result', requestId, ...respuesta }`.
  - `resolveDubInfo(items: DubRequestItem[], opts: { allowOpenTab: boolean }): Promise<Record<number, CrDubResult>>`: caché `storage.local` clave `dub:${anilistId}` con `{ at, result }` válida 7 días; sin token reciente y `allowOpenTab: false` → devuelve solo lo cacheado y el resto queda fuera del objeto; con link → serie + temporadas (`/content/v2/cms/series/{id}/seasons?locale=en-US`), elige `seasonIndex` y cae a nivel serie (`/content/v2/cms/series/{id}?locale=en-US`) si no hay índice o no matchea; sin link → `/content/v2/discover/search?q=…&type=series&n=5&locale=en-US` y acepta el mejor con `similarity ≥ 0.85`; sin match → `{ onCrunchyroll: false, latam: false, spain: false, level: 'series' }`; respuesta ilegible → `'unknown'` (no se cachea).

- [ ] **Step 1:** Tests con `fakeBrowser` y `fetch`/`crGet` simulados: usa caché sin pedir; sin token y `allowOpenTab: false` no llama a `crGet`; temporada 2 con `es-419` solo en la 1 → `latam: false, level: 'season'`; sin `seasonIndex` → `level: 'series'`; búsqueda con título parecido < 0,85 → no está; respuesta rara → `'unknown'`.
- [ ] **Step 2:** Ver fallar, implementar, ver pasar (`pnpm --filter extension test`), `wxt build` OK, commit.

### Task 8: Pestaña Recomendaciones en la app

**Files:**
- Create: `apps/web/src/components/Recommendations.tsx`, `apps/web/src/components/RecRow.tsx`, `apps/web/src/components/RecCard.tsx`, `apps/web/src/recommendations.ts` (carga + caché)
- Modify: `apps/web/src/extension.ts` (`requestDubInfo`), `apps/web/src/components/Header.tsx` (pestaña nueva `'recs'`, ícono), `apps/web/src/App.tsx`

**Interfaces:**
- Consumes: Tasks 2–7.
- Produces:
  - `useRecommendations(token, userId): { rows: { forYou; resume; byGenre } | null; loading: boolean; refresh(): void; updatedAt: number | null }` — lee caché `anime-tracker.recs.${userId}` (`{ at, listUpdatedAt, rows }`), la usa si `< 12 h` y el `updatedAt` máximo de `fetchProfile` no cambió; si no, recalcula: `fetchProfile` → `buildTasteProfile` → `fetchRecommendationsFor(favorites)` y `fetchGenreRows(topGenres)` → `buildRows`. Muestra "Para retomar" apenas llega el perfil.
  - `requestDubInfo(items: DubRequestItem[], allowOpenTab: boolean): Promise<Record<number, CrDubResult>>` (espera hasta 8 s sin abrir pestañas y 180 s con `allowOpenTab`); si la extensión es < 0.2.0 o no responde → `{}`.
  - Filtros en `localStorage` `anime-tracker.recs.filters` = `{ minScore: 0|60|70|80, dub: 'all'|'spanish'|'latam' }`.
  - Tarjeta: portada 2:3, título, ★ puntaje, 2 géneros (`genreLabel`), marca de doblaje (`dubLabel`), motivo, "En tus pendientes" si `planned`, botón **Quiero verlo** (oculto si `planned`; al tocar → `addToPlanning` y pasa a "En tus pendientes"), link **Ver en Crunchyroll** si hay link en `externalLinks`; tocar portada abre `siteUrl`.
  - Filas: scroll horizontal con `snap-x`, tarjetas ~150 px en celu y ~180 px en compu; fila vacía tras filtros → "Nada con estos filtros".
  - "Solo latino" deshabilitado con "Necesita la extensión (en la compu)" si no hay extensión ≥ 0.2.0; con extensión y candidatos sin dato de Crunchyroll → botón "Consultar doblajes en Crunchyroll" (llama `requestDubInfo(…, true)`); bajo "Solo latino", los que no tienen dato muestran "sin confirmar" en vez de ocultarse.
  - Botón "Actualizar" (fuerza recálculo) y `<RateLimitNotice />` arriba.

- [ ] **Step 1:** Implementar y `pnpm typecheck && pnpm build` en verde.
- [ ] **Step 2:** Prueba e2e (Playwright, scratchpad, como en el paso 2: AniList con `route`, Crunchyroll con servidor HTTPS local) que verifique: las tres clases de filas aparecen; cambiar a 80+ oculta un anime de 75 y deja "Nada con estos filtros" donde corresponde; "Quiero verlo" manda `SaveMediaListEntry` con `PLANNING`; marcas "Doblaje latino" (CR) y "Doblaje en español" (AniList); sin extensión "Solo latino" está deshabilitado (Review Focus 3); un 429 en el 2.º pedido muestra el aviso de pausa y las filas terminan de cargar (Review Focus 2); segunda visita usa la caché (0 pedidos de filas).
- [ ] **Step 3:** Capturas en compu y celu revisadas a ojo (scroll con el dedo, nada desbordado).
- [ ] **Step 4:** Commit.

### Task 9: Cierre

- [ ] **Step 1:** `pnpm test && pnpm typecheck && pnpm build && pnpm build:extension` en verde.
- [ ] **Step 2:** README: sección Recomendaciones (cómo se arma, caché, doblaje y sus límites).
- [ ] **Step 3:** Push, PR "Recomendaciones" (atribución del proyecto, asignar a AgustinLuna98), suscribirse al PR.
