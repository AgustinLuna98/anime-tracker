# Mejoras (avisos, calendario, buscar y ficha, dónde verlo, estética): diseño

Fecha: 2026-12-03 · Pedido por Agustin (vía Líder Técnico) · Autor: Arquitecto · Estado: aprobado
con decisiones (ver §10)

## Para qué

Agustin quiere que la app, además de su lista, le **avise cuando sale un episodio** de lo que
sigue, le deje **buscar cualquier anime y ver su ficha**, le diga **dónde verlo** y se vea mejor.
Sigue siendo una app personal: un usuario, sin servidor propio, lista en AniList, PWA en GitHub
Pages + extensión MV3.

## Qué ya existe (no se toca salvo para reusar)

- Siguiendo, Completados, Recomendaciones, Importar (pestañas en `App.tsx` / `Header.tsx`).
- `media.nextAiringEpisode` en la consulta de la lista → "Ep N sale en X".
- `searchAnime()` en `packages/core/src/anilist/api.ts` (hoy solo para emparejar, 6 resultados).
- `externalLinks { site url }` en la consulta de recomendaciones (sin `type`).
- Cliente de AniList con cola (~28/min) y reintentos ante 429.
- Extensión con background (service worker), sesión de AniList recibida desde la app, token de
  Crunchyroll capturado, mensaje `dub-info` que ya sabe si un anime está en Crunchyroll.
- Tema oscuro con tokens en `apps/web/src/index.css` (`bg`, `surface`, `surface-2`, `line`,
  `muted`, `accent` rosa, `accent-2` violeta).

## Objetivos

1. Enterarse de un episodio nuevo de lo que sigue **sin abrir la app** (al menos en la compu).
2. Ver la semana de estrenos de un vistazo.
3. Buscar cualquier anime, ver su ficha (info, temporadas, relaciones) y agregarlo a la lista.
4. Saber en qué plataforma verlo, con la mejor precisión posible **para Argentina**.
5. Una estética más cuidada y consistente, mobile first, sin romper lo que funciona.

## No objetivos (por ahora)

- Servidor propio, base de datos propia o cuentas.
- Avisos de animes que no están en su lista.
- Reseñas, foros, actividad social de AniList.
- Modo claro.

## Anti-objetivos (fallaría aunque "funcione")

- Avisar dos veces el mismo episodio, o avisar en ráfaga 20 episodios viejos al volver de vacaciones.
- Gastar el límite de AniList (30/min) con sondeos: los avisos usan **1 consulta** por chequeo.
- Decir "está en Netflix" cuando en Argentina no está, sin aclararlo.
- Publicar datos de su lista en el sitio público (vale lo de los specs anteriores).
- Un rediseño que cambie de lugar acciones que ya usa todos los días ("Vi el ep N", "Ver").

## Restricciones

- AniList: 30 consultas/min, ráfagas; 429 a veces sin CORS.
- Sin servidor: todo en el navegador (app) o en la extensión.
- La extensión solo existe en la compu (Chrome/Edge/Brave). En el celu solo está la PWA.
- GitHub Pages: sin backend, sin secretos en el cliente que no sean públicos.

---

## 1. Avisos de episodios

### Opciones

| | A. PWA: Periodic Background Sync | B. Extensión: `chrome.alarms` + `chrome.notifications` | C. Notificaciones propias de AniList |
|---|---|---|---|
| Funciona en la compu | Solo Chrome/Edge con la PWA **instalada** | ✓ (con el navegador abierto o en segundo plano) | Solo dentro de anilist.co |
| Funciona en el celu | Solo Android+Chrome, PWA instalada; **iOS no lo soporta** | — | Solo con apps de terceros |
| Frecuencia | La decide el navegador según "engagement"; en la práctica **~1 vez cada 12–24 h o nunca** | Configurable (mínimo 30 s; usaremos 30 min) | Inmediata en AniList |
| Fiabilidad | Baja: el navegador puede no dispararlo | Alta mientras el navegador corre | Alta, pero no llega a esta app como push |
| Esfuerzo | Medio (service worker propio con `injectManifest`) | Bajo: el background ya existe y ya tiene el token | Bajo para **leerlas** desde la app |
| Notas | Web Push "de verdad" necesita un servidor que envíe el push | Sumar permisos `alarms` y `notifications` | `Page.notifications(type: AIRING)` existe en la API; depende de que el usuario tenga activados los avisos de emisión en AniList |

### Recomendación: B (extensión) como avisador + bandeja "Novedades" en la app

- **B** es lo único confiable sin servidor y casi no cuesta: la extensión ya tiene background,
  sesión de AniList y cola de pedidos.
- **A se descarta**: con intervalos de 12–24 h decididos por el navegador, un aviso "salió el ep"
  llega tarde o no llega, y iOS no lo soporta. No compensa mantener un service worker propio.
- **C no se usa como fuente** (depende de una configuración de AniList y de los estados de su
  lista), pero se menciona a Agustin: si quiere avisos en el celu ya, una app de AniList de
  terceros con push los da gratis.
- **En la app (compu y celu):** una bandeja "Novedades" (campanita en el header con número) que
  muestra los episodios que salieron desde la última vez que la abrió. Usa la misma función de
  `core` que la extensión. No es push, pero en el celu es lo que hay sin servidor.

### Cómo funciona (B)

1. `chrome.alarms.create('airing', { periodInMinutes: 30 })` al instalar/arrancar.
2. Al dispararse: leer de `storage.local` los `mediaId` que sigue (**solo lista CURRENT**, decisión
   de Agustin; ni En pausa ni Pendientes; se refresca 1 vez
   cada 6 h con la consulta de la lista) y `lastCheckedAt`.
3. **Una** consulta: `Page(perPage: 50) { airingSchedules(mediaId_in: [...], airingAt_greater: lastCheckedAt, airingAt_lesser: now, sort: TIME) { id episode airingAt media { id title coverImage } } }`.
4. Por cada resultado que no esté en `notifiedIds` (se guardan los `airingSchedule.id` de los
   últimos 30 días): `chrome.notifications.create` con portada, "Salió el ep 7 de *Dandadan*".
   Clic → abre la app en la ficha de ese anime (`#/anime/{id}`).
5. **Tope anti-ráfaga:** si hay más de 3 nuevos en un chequeo (p. ej. la compu estuvo apagada),
   una sola notificación: "Salieron 8 episodios de 5 animes". Nunca avisar episodios de más de 3 días.
6. Guardar `lastCheckedAt = now`.

- **Hora:** `airingAt` es la emisión en Japón; Crunchyroll suele publicar un rato después. El texto
  dice "Salió en Japón" y, si hay link de Crunchyroll, "Ver en Crunchyroll" en la notificación.
- **Opciones en el popup:** activar/desactivar avisos.
- Sin sesión de AniList en la extensión → no avisa y el popup lo dice (como hoy).
- La campanita "Novedades" de la app usa el mismo criterio (solo CURRENT).

**Descartado por Agustin:** push en el celu (GitHub Actions + Web Push). En el celu alcanza con la
campanita.

## 2. Calendario de estrenos

Encaja como **la misma fuente de datos que los avisos**, con otra vista:

- Pestaña **Calendario**: semana actual (lunes a domingo, hora de Argentina), un bloque por día con
  los episodios ordenados por hora: portada chica, título, "Ep 7 · 13:30", marca **"Sigo"** si está
  en su lista, y "Ver" si hay link de streaming.
- Filtro: **Lo que sigo** (por defecto) / **Toda la temporada**. Flechas para semana anterior/siguiente.
- Consulta: `Page.airingSchedules(airingAt_greater, airingAt_lesser, sort: TIME)` paginando de a 50.
  "Lo que sigo" agrega `mediaId_in` (1 consulta). "Toda la temporada" son ~150–250 episodios por
  semana → 3–5 consultas: se guardan en caché 6 h y se filtran adultos (`isAdult`) y formatos
  música/especiales.
- En el celu, por defecto abre en el día de hoy con scroll horizontal de días arriba.
- `packages/core`: `groupScheduleByDay(schedules, timeZone)` (pura, con tests, incluye cambio de
  día por zona horaria).

## 3. Buscar, descubrir y ficha

### Buscar
- Barra de búsqueda arriba de la pestaña **Descubrir** (ver navegación en §6).
- Reusa `searchAnime` con `perPage: 20` y más campos (formato, año, puntaje, `mediaListEntry` del
  usuario). Búsqueda con **debounce de 400 ms y mínimo 2 letras** para cuidar el límite; resultados
  en caché de React Query 10 min.
- Filtros simples: formato (TV / Película / Todos) y estado (En emisión / Terminado / Todos).
- Cada resultado: portada, título, año, formato, ★, y un chip con su estado si ya está en la lista
  ("Siguiendo", "Completado", "Pendiente").

### Descubrir (estado vacío de la búsqueda)
- Arriba, sin texto: filas **Temporada actual** (`season`, `seasonYear`, `sort: POPULARITY_DESC`) y
  **Tendencias** (`sort: TRENDING_DESC`), en una sola consulta con alias. Debajo, las filas de
  Recomendaciones que ya existen (mismo componente). Así "buscar y descubrir" viven juntos.

### Ficha
- Se abre como **hoja**: panel desde abajo en el celu, panel lateral/modal ancho en la compu.
- URL con hash `#/anime/{id}` (sin router: un hook chico `useHashRoute`) para que el botón Atrás
  del celu la cierre y los avisos puedan abrirla.
- Una consulta `Media(id)`: banner, portada, títulos, sinopsis (HTML de AniList **saneado**: solo
  `<br> <i> <b>`), géneros, estudio, formato, temporada/año, episodios, estado, ★, trailer
  (link a YouTube, sin incrustar), `nextAiringEpisode`, `relations`, `externalLinks`,
  `mediaListEntry` del usuario, 6 `recommendations`.
- **Acciones:** "Quiero verlo" / "Ya lo vi" (los mismos de Recomendaciones), "Empezar a verlo"
  (CURRENT, progreso 0) y, si está en la lista, el editor de progreso que ya existe.
- **Temporadas:** línea ordenada con la cadena PREQUEL → este → SEQUEL (solo TV/TV_SHORT/ONA/MOVIE),
  cada una con su estado en la lista. Para no gastar consultas, se arma con las `relations` de
  este anime y, al tocar "Ver toda la cadena", se resuelve hasta 2 niveles más con **una** consulta
  `Page.media(id_in: [...])`. Función pura `buildSeasonChain(relations)` en `core`.
- **Relaciones:** el resto (Side story, Spin-off, Película, Fuente/manga) en una fila aparte con la
  etiqueta traducida. Manga/novela se muestra sin acciones (la app es de anime).
- Caché de fichas: 24 h en React Query.

## 4. Dónde verlo

### Qué da AniList (verificado hoy contra la API)
- `externalLinks` tiene `site`, `url`, `type` (`STREAMING` / `INFO` / `SOCIAL`), `language`,
  `notes`, `isDisabled`, `color`, `icon`.
- **No dice en qué país está disponible.** Ejemplo real: *Frieren* lista como STREAMING
  Crunchyroll, Netflix, Hulu, Amazon Prime Video, Bilibili TV y YouTube (Muse Asia). Hulu no existe
  en Argentina y Muse Asia está bloqueado fuera de Asia. `language` vino vacío en todos los
  STREAMING consultados.
- Cobertura: buena para series populares y de los últimos años; pobre en animes viejos o chicos.

### Opciones

| | Precisión AR | Costo | Dónde funciona |
|---|---|---|---|
| **A. `externalLinks` STREAMING de AniList** + lista fija de plataformas que existen en AR | Media: "existe en esa plataforma", no "está en tu país" | Bajo: un campo más en las consultas | Compu y celu |
| **B. Confirmación de Crunchyroll por la extensión** (ya existe en `dub-info`, con su sesión argentina) | Alta para Crunchyroll | Muy bajo: se reusa | Solo compu |
| **C. TMDB `watch/providers` con `region=AR`** (datos de JustWatch) | Alta para Netflix, Prime, Disney+, Max, Crunchyroll | Medio: emparejar AniList→TMDB por título (TMDB junta temporadas en una serie), clave de API en el cliente, atribución a JustWatch | Compu y celu |

### Decisión de Agustin: C (TMDB, región AR) como fuente principal, con A y B de respaldo

Orden de fuentes en la ficha:

1. **TMDB `watch/providers`, región `AR`**, si hay token y el anime está emparejado.
2. **B:** "Confirmado en tu cuenta" en el chip de Crunchyroll si la extensión lo confirmó (se suma
   a TMDB o a A; nunca lo contradice: si TMDB no lista Crunchyroll pero la extensión sí, se muestra).
3. **A (respaldo):** `externalLinks` STREAMING de AniList filtrados con `PLATAFORMAS_AR`, con el
   texto "Según AniList; puede no estar disponible en Argentina". Se usa si no hay token, si no hay
   emparejamiento seguro, si TMDB falla o si TMDB no tiene datos para `AR`.

### 4.1 Credenciales de TMDB (web estática, sin servidor)

- Agustin crea una cuenta gratuita en TMDB y copia el **API Read Access Token** (v4, se manda como
  `Authorization: Bearer …`; vale para la API v3). Uso personal y no comercial.
- En la app: menú del avatar → **Ajustes → "Conectar TMDB"**: un campo para pegar el token, botón
  **Probar** (`GET https://api.themoviedb.org/3/authentication`; 200 = válido) y **Quitar**.
- Se guarda en `localStorage` (`anime-tracker.tmdb-token`), **por dispositivo** (se pega una vez en
  la compu y una en el celu), igual que el Client ID de AniList.
- **Nunca** en el repo, en variables de GitHub Actions, en `VITE_*` ni en el build público: el
  bundle de GitHub Pages es público. Tampoco se pasa a la extensión (no lo necesita).
- Se manda **solo** a `api.themoviedb.org`. No se loguea ni se muestra después de guardado (el
  campo muestra "Conectado ✓").
- Riesgo aceptado: un XSS en la app podría leerlo, igual que el token de AniList que ya está en
  `localStorage`. Mitigación: saneo de la sinopsis (§3) y sin HTML de terceros sin sanear. Si el
  token se filtra, se revoca/regenera en TMDB; solo da lectura de datos públicos.
- TMDB responde con CORS, así que se llama directo desde el navegador. Si TMDB responde 401, se
  marca "Token de TMDB inválido" en Ajustes y la ficha cae a AniList sin romperse.

### 4.2 Emparejar AniList con TMDB

TMDB guarda una serie con todas sus temporadas; AniList separa cada temporada. Por eso se empareja
la **raíz** de la cadena (la primera temporada), no cada entrada.

1. **Raíz:** con `buildSeasonChain` (§3) se toma el primer anime de la cadena PREQUEL. Si la ficha
   no tiene la cadena completa, se usa el anime mismo y se marca "no seguro" si tiene PREQUEL.
2. **Tipo:** `MOVIE` → `GET /3/search/movie?query=&primary_release_year=`; TV/TV_SHORT/ONA →
   `GET /3/search/tv?query=&first_air_date_year=`. Siempre `language=es-AR`. OVA, especiales y
   música no se buscan (se usa A).
3. **Consultas:** primero con el título en inglés, si no hay buen candidato con el romaji. Máximo
   2 búsquedas por anime. Sin filtro de año en la segunda, para cubrir diferencias de fecha.
4. **Puntaje de cada candidato** (función pura `scoreTmdbMatch` en `core`, con tests):
   - Similitud del título normalizado (minúsculas, sin acentos ni signos) contra `name`,
     `original_name` y los títulos de AniList (romaji, inglés, nativo): obligatoria ≥ 0,85, o
     coincidencia exacta con el nativo (`original_name` en japonés).
   - Año de inicio igual a `startDate.year` (±1).
   - `original_language = "ja"` y género Animación (`16`); si falla cualquiera, se descarta.
5. **Resultado:**
   - **Seguro:** un solo candidato que pasa todo, o el mejor le saca ventaja clara al segundo →
     se guarda y se usa.
   - **Ambiguo** (dos o más pasan, p. ej. remakes como *Hunter x Hunter* 1999/2011, o *Fruits
     Basket*): **no se elige solo**. La ficha muestra A y un link chico "¿Es alguno de estos?" con
     hasta 3 candidatos (póster, nombre, año). Lo que elige Agustin se guarda como manual.
   - **Sin candidato:** se guarda "sin coincidencia" y se usa A.
   - Siempre hay un "No es este" en la ficha para borrar un emparejamiento y elegir de nuevo.
6. **Temporada:** se piden los proveedores de la **serie** (`/3/tv/{id}/watch/providers`). En
   Argentina las plataformas casi siempre tienen la serie entera; si la serie tiene varias
   temporadas, el texto dice "Disponible en (la serie)". No se piden proveedores por temporada en
   esta etapa (TMDB y AniList cortan las temporadas distinto, el mismo problema que Crunchyroll).

### 4.3 Qué se muestra

- De `results.AR`: `flatrate` → **"Incluido en"**, `free`/`ads` → **"Gratis"**, `rent`/`buy` →
  **"Alquiler o compra"** (colapsado). Logo de cada plataforma (`logo_path` de TMDB) y nombre.
- El chip lleva al link de la plataforma si AniList lo tiene para ese `site` (link directo a la
  serie); si no, al `results.AR.link` de TMDB (página de TMDB con los proveedores). TMDB no da
  links directos a las plataformas.
- Si TMDB emparejó pero `results.AR` no existe → "No figura en plataformas de Argentina según
  JustWatch" + lo de AniList en "Otras regiones", colapsado.
- Solo en la **ficha** (carga diferida). Las tarjetas de listas y filas no consultan TMDB, para no
  disparar decenas de pedidos.

### 4.4 Caché

En `localStorage`, por anime de AniList (`anime-tracker.tmdb.v1`):

| Dato | Vigencia |
|---|---|
| Emparejamiento manual | Para siempre (hasta "No es este") |
| Emparejamiento automático seguro | 90 días |
| "Sin coincidencia" / ambiguo | 14 días (los animes nuevos aparecen en TMDB con atraso) |
| Proveedores de `AR` | 24 h; mientras se renueva se muestra lo anterior |

Tope de ~500 entradas (se borran las más viejas). Cambiar o quitar el token no borra los
emparejamientos. Rendimiento: TMDB permite muchos más pedidos que AniList; igual se hacen de a uno
y como mucho 3 por ficha (2 búsquedas + proveedores).

### 4.5 Atribución obligatoria

- En la sección "Dónde verlo", debajo de los chips cuando la fuente es TMDB: **"Datos de
  disponibilidad: JustWatch"** con link a justwatch.com (condición de TMDB para usar
  `watch/providers`).
- En Ajustes → Acerca de: logo de TMDB y el texto **"This product uses the TMDB API but is not
  endorsed or certified by TMDB."** (requisito de los términos de la API de TMDB).
- Si la fuente es AniList, la leyenda dice "Según AniList".

### 4.6 Sin token

Todo funciona como antes con A + B. En la ficha, una línea discreta: "Conectá TMDB en Ajustes para
ver qué hay en Argentina". Nunca bloquea la ficha ni muestra errores.

### 4.7 Dónde va el código

- `packages/core` (Backend): `tmdb/client.ts` (fetch con Bearer recibido por parámetro, nunca
  leído del entorno), `searchTmdb`, `fetchProviders`, `scoreTmdbMatch`, `pickTmdbMatch`
  (seguro/ambiguo/sin coincidencia), `mergeWatchSources(tmdb, anilistLinks, crunchyrollConfirmado)`,
  `PLATAFORMAS_AR`. Tests con respuestas guardadas de TMDB.
- `apps/web` (Frontend): Ajustes "Conectar TMDB", sección "Dónde verlo", selector de candidatos,
  caché en `localStorage`, atribuciones.

## 5. Estética: dirección visual

Idea: **"noche de estreno"**: fondo azul-negro profundo, las portadas son las protagonistas, el
color lo pone cada anime (`coverImage.color`) y el rosa/violeta queda para la acción principal.
Se mantiene todo lo que ya es la identidad de la app.

### Paleta (tokens en `@theme`)

| Token | Valor | Uso |
|---|---|---|
| `bg` | `#0b0d17` (igual) | Fondo |
| `surface` | `#131626` | Tarjetas |
| `surface-2` | `#1b1f34` | Botones secundarios, inputs |
| `surface-3` | `#252a45` (nuevo) | Hover, chips activos |
| `line` | `#262a40` (igual) | Bordes |
| `text` | `#eef0ff` (sale de `body`) | Texto principal |
| `muted` | `#8b90ad` (igual, contraste ~6:1) | Texto secundario |
| `accent` | `#ff5c8a` (igual) | Íconos, bordes activos, texto grande, la barra de progreso |
| `accent-strong` | `#d42a63` (nuevo) | **Fondos con texto blanco** (contraste ~4,9:1) |
| `accent-2` | `#7c5cff` (igual) | Segundo color del degradé |
| `success` | `#34d399` | "Al día", "Completado" |
| `warning` | `#fbbf24` | "En pausa", avisos de límite |

- `bg-accent-gradient` pasa a `#d42a63 → #6a45f5`: hoy `#ff5c8a` con texto blanco da ~2,9:1 y no
  cumple contraste mínimo (4,5:1).
- Color por anime: se usa solo en el chip de estado y en un brillo suave detrás de la portada en
  la ficha; si el color es muy claro, texto oscuro.

### Tipografía
- Hoy se declara Inter pero **no se carga** (cae a la fuente del sistema).
- **Inter Variable** para texto y **Outfit Variable** para títulos y números grandes, ambas con
  `@fontsource-variable/*` (archivos dentro del build: sin CDN, funciona offline en la PWA).
- Escala: 12 / 14 / 16 (base) / 18 / 22 / 28. Números con `tabular-nums` (progreso, horarios).

### Forma y movimiento
- Radios: 8 (chips), 12 (botones, inputs), 16 (tarjetas), 24 (hojas).
- Sin sombras pesadas: borde `line` + leve brillo en hover. Portadas con `aspect-[2/3]`.
- Animaciones de 150–200 ms; todo respeta `prefers-reduced-motion`.

### Componentes (en `apps/web/src/components/ui/`)
`Button` (primary con degradé, secondary, ghost), `Chip`, `Badge` de estado, `Sheet` (hoja de la
ficha), `PosterCard`, `Row` (filas con flechas, ya existe la lógica), `Skeleton`, `EmptyState`,
`Tabs`/`Segmented` (filtros), `SearchInput`, `Toast`. Primero se extraen de lo existente y luego se
aplican pantalla por pantalla.

### Mobile first
- Diseñar en 360 px; luego `sm` (640) y `lg` (1024). Áreas táctiles de 44 px.
- Barra inferior con **4 pestañas** y `safe-area` (ya está); header con búsqueda y campanita.
- Hojas desde abajo con arrastre para cerrar; en la compu, panel a la derecha de 480 px.
- Respetar: "Vi el ep N" y "Ver" quedan en el mismo lugar de la tarjeta de Siguiendo.

## 6. Navegación nueva

Hoy hay 4 pestañas; sumar Calendario y Buscar daría 6, demasiadas para la barra del celu.
**Aprobado por Agustin:**

| Pestaña | Contiene |
|---|---|
| **Siguiendo** | Igual que hoy |
| **Calendario** | Nuevo |
| **Descubrir** | Buscar + Temporada actual + Tendencias + las filas de Recomendaciones |
| **Mi lista** | Completados + Pendientes + En pausa + Abandonados (segmentado) |

El menú del avatar tiene: **Importar**, **Ajustes** (Conectar TMDB, Acerca de con la atribución de
TMDB) y **Salir**. La pestaña guardada `recs`/`completed` se
traduce a `discover`/`list` para no perder la preferencia.

## 7. Dónde va el código

- `packages/core` (Backend): consultas nuevas (búsqueda ampliada, ficha, temporada/tendencias,
  `airingSchedules`), `externalLinks` con `type`, funciones puras `newAiredEpisodes`,
  `groupScheduleByDay`, `buildSeasonChain`, `streamingPlatforms(links, PLATAFORMAS_AR)`, saneo de
  sinopsis. Todo con tests.
- `apps/extension` (**Backend**, porque es lógica de AniList y alarmas con una UI mínima en el
  popup): alarmas, notificaciones, `storage.local` con `lastCheckedAt`/`notifiedIds`, opciones.
- `apps/web` (Frontend): sistema visual, navegación, Calendario, Descubrir, ficha, Novedades.

## 8. Fases

| # | Fase | Responsable | Depende de |
|---|---|---|---|
| 0 | Esperar resultado de QA y Revisor; arreglar lo bloqueante | Backend/Frontend según hallazgo | — |
| 1 | **Base visual:** tokens, fuentes, componentes `ui/`, aplicarlos a Siguiendo y Header, navegación de 4 pestañas, menú del avatar (Importar, Ajustes, Salir) | Frontend | 0 |
| 2 | **Core de datos AniList:** consultas y funciones puras de §7 con tests | Backend | 0 (paralelo a 1) |
| 3 | **Core TMDB:** cliente, búsqueda, `scoreTmdbMatch`/`pickTmdbMatch`, proveedores, `mergeWatchSources` (§4.7) con tests | Backend | 2 (`buildSeasonChain`) |
| 4 | **Ficha + Descubrir + Dónde verlo con respaldo AniList/Crunchyroll** | Frontend | 1, 2 |
| 5 | **TMDB en la web:** Ajustes "Conectar TMDB", sección AR en la ficha, selector de candidatos, caché, atribuciones | Frontend | 3, 4 |
| 6 | **Calendario** | Frontend | 1, 2 |
| 7 | **Avisos en la extensión** (alarms + notifications, solo CURRENT), extensión 0.5.0 | Backend | 2 |
| 8 | **Novedades en la app** (campanita, solo CURRENT) | Frontend | 2, 6 |
| 9 | Aplicar estética al resto (Mi lista, Importar, popup de la extensión) | Frontend | 1 |

Paralelismo: Backend hace 2 → 3 → 7 mientras Frontend hace 1 → 4 → 6; se juntan en 5 y 8.

Cada fase en su rama y PR, como hasta ahora.

## 9. Riesgos

| Riesgo | Mitigación |
|---|---|
| Límite de AniList con búsqueda, calendario y avisos sumados | Debounce, caché, 1 consulta por chequeo de avisos, calendario "toda la temporada" en caché 6 h; todo pasa por la cola existente |
| Avisos solo con el navegador abierto | Se dice en el popup; Novedades en la app cubre el resto |
| Hora de Japón ≠ hora en Crunchyroll | Texto "Salió en Japón"; el link a Crunchyroll puede tardar en tener el episodio |
| `externalLinks` incompletos o de otras regiones | TMDB región AR como fuente principal; AniList solo de respaldo, filtrado y aclarado |
| Emparejamiento AniList→TMDB equivocado (remakes, títulos genéricos) | Ambiguo nunca se elige solo; filtros de idioma japonés + Animación + año; "No es este" en la ficha |
| TMDB/JustWatch desactualizado o sin datos para AR | Caché 24 h, leyenda con la fuente, respaldo AniList |
| Token de TMDB expuesto en el navegador | Solo en `localStorage` del dispositivo, nunca en el build; solo lectura; se revoca en TMDB |
| Proveedores por serie, no por temporada | Texto "(la serie)"; por temporada queda fuera de esta etapa |
| Sinopsis con HTML de AniList | Saneo con lista blanca; nunca `dangerouslySetInnerHTML` sin sanear |
| Rediseño que rompa flujos | Fase 1 extrae componentes sin cambiar comportamiento; QA compara antes/después |
| Nuevos permisos en la extensión (`alarms`, `notifications`) | Como se instala a mano, al actualizar se acepta una vez; se avisa en Importar |
| Cambio de navegación confunde | Pestaña guardada se migra; Importar sigue a un toque desde el avatar |

## 10. Decisiones de Agustin (2026-12-03)

1. **Sin push en el celu.** Alcanza con la campanita "Novedades" en la app y las notificaciones de
   la extensión en la compu.
2. **Sumar TMDB** (`watch/providers`, región AR) para "Dónde verlo" (§4.1–4.7). Él crea la cuenta y
   pega su token en Ajustes de cada dispositivo.
3. **Navegación aprobada:** Siguiendo · Calendario · Descubrir · Mi lista; Importar en el menú del
   avatar.
4. **Avisos solo de "Viendo"** (CURRENT), en la extensión y en la campanita.

Pendiente menor: validar la lista `PLATAFORMAS_AR` del respaldo AniList (la propone Backend en la
fase 3 con lo que devuelva TMDB para AR).

## Cómo se prueba

- Tests de `core` para todas las funciones puras (incluido cambio de día por zona horaria y
  anti-ráfaga de avisos).
- Extensión: tests con `chrome.alarms`/`notifications` simulados (como los tests actuales).
- TMDB: tests de emparejamiento con casos reales guardados (Frieren, Hunter x Hunter 1999/2011,
  Fruits Basket 2001/2019, una película, un anime sin datos en TMDB) y de mezcla de fuentes; prueba
  en Chromium sin token (cae a AniList), con token inválido (401) y con token válido simulado.
- Web: prueba en Chromium a 360 px y 1280 px con AniList simulado; QA revisa contraste y
  navegación con teclado.
- No se puede probar desde acá: notificaciones reales del sistema operativo y disponibilidad real
  en Argentina. Agustin lo prueba en su compu.
