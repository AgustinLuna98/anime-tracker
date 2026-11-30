# Marcar lo visto y filas sin barra Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Marcar en un toque que ya viste un anime/temporada o hasta qué capítulo, y recorrer las filas de Recomendaciones con flechas en vez de la barra de scroll.

**Architecture:** La regla de qué se guarda (estado y progreso) es una función pura en `packages/core` con tests. `apps/web` suma un editor de progreso compartido (Siguiendo y Para retomar), el botón "Ya lo vi" en las tarjetas de recomendaciones y flechas en `RecRow`. Cada acción es un solo `saveEntry` a AniList.

**Tech Stack:** pnpm monorepo, TypeScript 5.9, React 19, TanStack Query 5, Tailwind 4, Vitest, Playwright (e2e en scratchpad).

**Spec:** `docs/superpowers/specs/2026-11-30-marcar-visto-design.md`

## Global Constraints

- Una acción = un pedido a AniList (`saveEntry`), por la cola existente (30/min).
- Textos exactos: "Ya lo vi", "Vi hasta el ep", "Guardar", "Ya la terminé".
- Con total conocido y progreso ≥ total → `COMPLETED`; si no → `CURRENT`.
- Nunca guardar progreso negativo ni mayor que el total (o que lo ya emitido si está en emisión).
- Las filas no muestran barra horizontal; en el celu se deslizan con el dedo; en la compu (`sm:` en adelante) hay flechas ‹ › que se ocultan en los extremos.

## Review Focus

1. **Anime en emisión** (con o sin total): "Ya la terminé" no aparece; "Ya lo vi" lo deja `CURRENT` al día (progreso = emitidos), no `COMPLETED`. → tests en Task 1.
2. **Número fuera de rango o vacío** en "Vi hasta el ep": se ajusta al rango o Guardar queda deshabilitado; nunca se manda NaN. → tests en Task 1 y e2e en Task 4.
3. **Falla al guardar** (pausa de AniList o error): la tarjeta vuelve a como estaba y se ve el error. → e2e en Task 4.
4. **"Ya lo vi" en un anime que está en dos filas** (Para vos y una de género): sale de todas, y no reaparece al recargar. → e2e en Task 4.
5. **Fila más angosta que la pantalla**: no se muestran flechas. → e2e en Task 4.

---

### Task 1: Regla de guardado

**Files:**
- Create: `packages/core/src/marking.ts`
- Test: `packages/core/test/marking.test.ts`

**Interfaces:**
- Produces:
  - `maxProgress(media: Pick<Media, 'episodes' | 'nextAiringEpisode'>): number | null` — igual a `releasedEpisodes`: si está en emisión, los emitidos (`nextAiringEpisode.episode - 1`, aunque se sepa el total); si no, el total; si no hay dato, `null` (sin tope).
  - `progressUpdate(media: Media, value: number): { status: MediaListStatus; progress: number } | null` — `null` si `value` no es un entero finito; ajusta a `[0, maxProgress]`; `COMPLETED` si hay total y el valor ajustado llega a él, si no `CURRENT`.
  - `watchedUpdate(media: Media): { status: MediaListStatus; progress: number }` — "Ya lo vi" / "Ya la terminé": en emisión → `CURRENT` + emitidos (al día); si no, con total → `COMPLETED` + total; sin dato → `COMPLETED` + 0.
  - `canFinish(media: Media): boolean` — hay total y no está en emisión.

- [ ] **Step 1:** Tests: `progressUpdate` con total 12: 5 → CURRENT 5; 12 → COMPLETED 12; 40 → COMPLETED 12; -3 → CURRENT 0; NaN → null; 4.5 → null. En emisión (null, próximo ep 8): 9 → CURRENT 7; en emisión con total 12 y próximo 8: 12 → CURRENT 7. Sin total ni emisión: 30 → CURRENT 30. `watchedUpdate`: total 24 → COMPLETED 24; en emisión próximo 8 → CURRENT 7; sin nada → COMPLETED 0. `canFinish` false con `episodes: null` y con total pero en emisión; true con total 12 terminado.
- [ ] **Step 2:** Ver fallar, implementar, ver pasar (`pnpm --filter @anime-tracker/core exec vitest run test/marking.test.ts`), exportar desde `src/index.ts`, commit.

### Task 2: Editor de progreso en Siguiendo

**Files:**
- Create: `apps/web/src/components/ProgressEditor.tsx`
- Modify: `apps/web/src/components/AnimeCard.tsx`, `apps/web/src/components/Watching.tsx`

**Interfaces:**
- Consumes: Task 1.
- Produces: `<ProgressEditor media={Media} progress={number} onSave={(u: {status, progress}) => Promise<void>} onClose={() => void} />` — input numérico (arranca en el progreso actual, `min=0`, `max=maxProgress`), botones **Guardar** (deshabilitado si `progressUpdate` da null o no cambia nada) y, si `canFinish`, **Ya la terminé** (usa `watchedUpdate`). Muestra "Guardando…" y el error si falla.
- `AnimeCard`: el texto "5 / 12 eps" pasa a ser un botón que abre/cierra el editor (con `aria-expanded`).
- `Watching`: una mutación `update(entry, {status, progress})` con actualización optimista igual que `increment` (y vuelta atrás si falla); al quedar `COMPLETED` invalida `['completed']` y el anime sale de Siguiendo.

- [ ] **Step 1:** Implementar; `pnpm --filter web typecheck && pnpm --filter web build` en verde.
- [ ] **Step 2:** Commit.

### Task 3: "Ya lo vi" y editor en Recomendaciones

**Files:**
- Modify: `apps/web/src/recommendations.ts`, `apps/web/src/components/RecCard.tsx`, `apps/web/src/components/Recommendations.tsx`

**Interfaces:**
- Consumes: Tasks 1 y 2.
- Produces en `useRecommendations`:
  - `markWatched(mediaId: number): Promise<void>` — `saveEntry(watchedUpdate(media))` y saca el anime de `forYou`, `byGenre` y `resume` (estado y caché).
  - `updateProgress(mediaId: number, u: {status, progress}): Promise<void>` — para "Para retomar": si queda `COMPLETED` lo saca de `resume`; si no, actualiza `progress` y el motivo `Vas por el ep N de M`.
- `RecCard`: botón **Ya lo vi** junto a "Quiero verlo" (en filas que no son "Para retomar"); en "Para retomar", el motivo "Vas por el ep…" abre el `ProgressEditor`.

- [ ] **Step 1:** Implementar; typecheck y build en verde.
- [ ] **Step 2:** Commit.

### Task 4: Filas con flechas y prueba completa

**Files:**
- Modify: `apps/web/src/components/RecRow.tsx`
- Test: e2e en scratchpad (`mark-e2e.cjs`, AniList simulado con `route` como en `recs-e2e.cjs`)

**Interfaces:**
- `RecRow`: oculta la barra (`[scrollbar-width:none]` y `::-webkit-scrollbar` oculto); botones ‹ › (`aria-label` "Anteriores"/"Siguientes") solo `sm:` en adelante, que hacen `scrollBy({ left: ±(clientWidth − 80), behavior: 'smooth' })`; se ocultan cuando no hay más para ese lado (escuchar `scroll` y `resize`).

- [ ] **Step 1:** Implementar las flechas.
- [ ] **Step 2:** e2e que verifique: "Ya lo vi" en "Para vos" manda `SaveMediaListEntry` COMPLETED con el total y el anime desaparece de "Para vos" y de su fila de género, también tras recargar; en Siguiendo, "Vi hasta el ep" con 7 manda progreso 7, con 99 sobre 12 manda COMPLETED 12, vacío deja Guardar deshabilitado; "Ya la terminé" no aparece en un anime en emisión; un error de AniList al guardar deja la tarjeta como estaba y muestra el error; en compu la fila larga tiene flecha "Siguientes" y no "Anteriores" al inicio, tras tocarla aparece "Anteriores"; una fila corta no tiene flechas; sin barra visible (`scrollHeight` del contenedor == `clientHeight`); en celu no hay flechas y deslizar funciona.
- [ ] **Step 3:** Capturas en compu y celu revisadas a ojo.
- [ ] **Step 4:** `pnpm test && pnpm typecheck && pnpm build` en verde; commit; push; PR "Marcar lo visto y filas con flechas" (atribución del proyecto, asignar a AgustinLuna98); suscribirse.
