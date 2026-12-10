# Anexo: Radar de secuelas y Resumen del año — diseño

Fecha: 2026-12-09 · Pedido por Agustin (vía Líder Técnico) · Autor: Arquitecto · Estado: para aprobar
Anexo de [`2026-12-03-mejoras-design.md`](2026-12-03-mejoras-design.md) (se apoya en §1 campanita,
§3 ficha, §6 navegación y §8 fases).

## Restricciones (las mismas del spec base)

- Única fuente: AniList (GraphQL) por la cola de `core` (~28/min, reintentos ante 429). Nada de
  Jikan ni Kitsu, sin servidor.
- Títulos: se muestran en **inglés** (`title.english`, si falta `romaji`), como usa Agustin.
- Pestañas: Siguiendo · Calendario · Descubrir · Mi lista; menú del avatar: Importar, Ajustes, Salir.

Verificado hoy contra la API pública: `Media.relations.edges` trae `relationType` y del nodo `type`,
`format`, `status` y `startDate` (año/mes/día, cada uno puede faltar). `Page.activities(type:
ANIME_LIST)` devuelve `ListActivity` con `status` ("watched episode", "completed"…), `progress` como
texto (`"7"` o `"1 - 5"`), `createdAt` y `media { duration episodes }`.

---

## Función 1: Radar de secuelas

### 1.1 Qué cuenta

Se recorren las entradas **COMPLETED** (también REPEATING, que ya la terminó). Por cada relación del
anime terminado:

| Relación | Formatos que cuentan | Por qué |
|---|---|---|
| `SEQUEL` | TV, TV_SHORT, ONA, MOVIE, OVA | Es la continuación: temporada, película u OVA nueva |
| `SIDE_STORY`, `SPIN_OFF` | TV, TV_SHORT, ONA, MOVIE | Historias aparte con peso propio; sin OVA ni especiales para no llenar de extras (**decisión de Agustin**, ver final) |
| Resto (`PREQUEL`, `ALTERNATIVE`, `CHARACTER`, `OTHER`, `ADAPTATION`, `SOURCE`, `SUMMARY`, `PARENT`) | — | Ya lo vio, es otra versión, o no es anime |

Siempre: `type: ANIME`, sin `MUSIC`, `SPECIAL` ni `isAdult`. Y la secuela **no está en su lista en
ningún estado** (ni PLANNING ni DROPPED). Si la agrega, sale del radar.

Según `status` de la secuela:

- `NOT_YET_RELEASED` → **"Anunciada"**. Avisa.
- `RELEASING` → **"En emisión"**. Avisa.
- `FINISHED` → **"Te falta"**: salió y no la vio. Se muestra en la sección, **sin aviso en la
  campanita** (no es novedad). Incluirla es **decisión de Agustin**.
- `CANCELLED` / `HIATUS` → no se muestra.

Solo relaciones **directas** de lo que terminó. Si terminó T1, no vio T2 y anuncian T3, el radar
muestra T2 ("Te falta"), no T3: primero tiene que ponerse al día. Función pura en `core`:
`findSequelAlerts(listaCompleta, completadasConRelaciones) → RadarItem[]`.

### 1.2 Consultas y caché

- **Consulta A (1 pedido):** toda la lista, solo `mediaId` y `status`, para saber qué ya tiene. Se
  reusa la de Recomendaciones si está en caché y es más nueva que 12 h.
- **Consulta B:** `MediaListCollection(status_in: [COMPLETED, REPEATING], chunk, perChunk)` con
  `media { id title relations { edges { relationType node { id type format status isAdult
  startDate { year month day } nextAiringEpisode { episode airingAt } title { english romaji }
  coverImage { large color } } } } }`. Con `chunk`/`perChunk` se pagina; Backend ajusta `perChunk`
  a lo que acepte la complejidad de AniList (empezar en 100).
- **Presupuesto:** ≤ 6 pedidos por escaneo (para ~500 terminados). Si la lista crece y pasa el tope,
  se reparte en dos aperturas de la app.
- **Cuándo:** al abrir la app, si el último escaneo tiene más de **24 h**, en segundo plano y después
  de lo de Siguiendo (la cola de `core` da prioridad a lo visible). Botón "Revisar ahora" en la
  sección. Los anuncios de secuelas son de días o semanas: 24 h sobra.
- **Solo en la app.** La extensión no escanea el radar (las notificaciones del sistema quedan para
  episodios, §1 del spec base). Decisión mía: suma consultas sin un beneficio real.
- **Caché** en `localStorage` `anime-tracker.radar.v1` por usuario:
  `{ escaneadoEn, items: RadarItem[], vistos: Record<mediaId, { etapa, avisadoEn }>, ocultos: number[] }`.

### 1.3 Avisos ya dados

Cada secuela tiene una **etapa**: `anunciada` → `con-fecha` (aparece día exacto en `startDate`) →
`en-emision`. La campanita avisa **una vez por etapa** (como mucho 3 veces por secuela), guardado en
`vistos`.

- **Primer escaneo:** marca todo como visto **sin avisar** (si no, la campanita se llena de 30
  anuncios viejos). Todo se ve en la sección "Vuelven".
- **"No me interesa"** → va a `ocultos`, no vuelve a aparecer ni avisar. Se puede deshacer desde
  "Ocultas (N)" al pie de la sección.
- **"Agregar a Pendientes"** → sale del radar en el momento.
- Si la secuela pasa a `FINISHED` sin que la agregue, baja a "Te falta" sin aviso.
- Pasa a `CANCELLED` → se borra del radar en silencio.

### 1.4 Dónde se muestra

- **Campanita (fase 8):** nuevo tipo de novedad `secuela`: portada, "Anunciaron *Frieren Season 3*",
  "Secuela de *Frieren*", fecha. Toque → ficha (`#/anime/{id}`). Va junto a los episodios, ordenado
  por fecha del aviso.
- **Descubrir → fila "Vuelven"**, la primera de la pestaña, encima de Temporada actual (decisión mía:
  es para descubrir qué ver; Siguiendo queda solo para lo que está viendo). Se oculta si está vacía.
  Dos grupos: **Anunciadas y en emisión** primero y **Te falta** después (si Agustin lo aprueba).
- Orden: en emisión → con fecha más cercana → sin fecha.

### 1.5 Qué muestra cada tarjeta

- Portada, título, **"Secuela de *X*"** (o "Historia paralela de *X*", "Spin-off de *X*").
- Chip de **formato**: Temporada (TV/TV_SHORT/ONA), Película, OVA.
- Chip de **estado**: Anunciada / En emisión / Te falta.
- **Fecha** con la precisión que haya: "16 ene 2027", "Abril 2027", "2027" o "Sin fecha". Si está en
  emisión: "Ep 3 sale en 2 días" (`nextAiringEpisode`).
- Botones: **Agregar a Pendientes** (PLANNING, 1 pedido) y **No me interesa**. Toque en la portada →
  ficha (§3 del spec base, con "Dónde verlo").

---

## Función 2: Resumen del año

### 2.1 Fuente de datos

`User.statistics` son totales de toda la vida: no sirven para un año. Y `completedAt`/`updatedAt` de
la lista solo dicen cuándo se terminó o cuándo se tocó por última vez cada anime, no **cuántos
episodios vio cada mes**. Por eso:

| Dato | Fuente |
|---|---|
| Episodios, horas y mes más activo | **Actividad de la lista** (`Page.activities(userId, type: ANIME_LIST, createdAt_greater, createdAt_lesser)`): cada "watched episode" con `progress` `"7"` (1 ep) o `"1 - 5"` (5 eps); las horas son episodios × `media.duration` |
| Terminados en el año | Entradas COMPLETED con `completedAt.year = año`; si falta `completedAt`, la actividad "completed" de ese año |
| Géneros y estudios favoritos | Minutos del año por anime × sus `genres` y `studios(isMain: true)` (1 pedido cada 50 animes con `Page.media(id_in)`) |
| Mejores notas | `score` de las entradas terminadas en el año |
| Recuadro "Desde siempre" | `User.statistics.anime` (`minutesWatched`, `episodesWatched`, `count`): 1 pedido |

Funciones puras en `core` con tests: `parseActivityProgress("1 - 5") → 5`,
`buildYearSummary(actividades, entradas, medias, año, zonaHoraria) → ResumenAnio`.

**Actividad "completed" / "rewatched"** (no trae `progress`): suma los episodios que faltaban desde
el último episodio marcado **en ese año** (`episodes − último`). Si no hay ningún episodio marcado
antes en el año (la empezó el año anterior, o es un "Ya lo vi" o una importación desde cero), no se
sabe cuántos vio en este año: se cuenta la serie entera pero **siempre como ráfaga**, aunque sea de
menos de 13 episodios. Así queda fuera por defecto y se suma solo con "Incluirlos". Ejemplo: vio
1–11 en diciembre y terminó el 12 en enero → en enero sale como ráfaga de 12, no como 12 episodios
del mes (se pierde 1 episodio por defecto, a cambio de no inflar).

**Excepción, obras de 1 episodio** (decisión del Líder Técnico tras SUM-1 de QA): si la obra tiene
`episodes = 1`, o `episodes` es null y el formato es `MOVIE`, ese "completed"/"rewatched" sin
episodio previo **cuenta como visto normal**: 1 episodio, minutos = `duration` de la obra, sin
ráfaga. Ver una película u OVA de una sentada no es inflar. La regla de ráfaga solo aplica a obras de
2 o más episodios (o de total desconocido que no son película). Si a una película le falta
`duration`, los 24 min por defecto la subestiman: se marca "aprox." como cualquier duración faltante.

**`progress` "0"** (o un rango que termina en 0) no es un episodio visto: cuenta 0 y se descarta.

### 2.2 Límites (qué no se puede saber y cómo se muestra)

- **Lo que se marcó, no lo que se vio:** la actividad registra cuándo se marcó el episodio en
  AniList. Si marcó 10 episodios juntos, cuentan el día que los marcó.
- **Importaciones:** la importación de Netflix/Crunchyroll y "Ya lo vi" crean actividades masivas
  con la fecha del día que se hicieron, no la de cuando los vio. Se detectan como **ráfaga** (una
  actividad de ≥ 13 episodios, o un día con > 40 episodios) y **por defecto no cuentan** en horas,
  episodios ni mes más activo. Aparecen aparte: "Además marcaste 312 episodios de golpe
  (importaciones)", con un interruptor "Incluirlos" (**decisión de Agustin**).
- **Duración desconocida:** si `media.duration` falta, se asumen 24 min y las horas dicen
  "aprox.".
- **Actividad borrada o desactivada:** si Agustin borró actividades o tiene desactivada la
  actividad de lista en AniList, faltan datos; no se completa ni se estima. Si un año no tiene
  actividad: "AniList no tiene actividad de este año".
- **Sin notas propias:** hoy no puntúa. Si no hay `score`, la sección "Mejores notas" se reemplaza
  por "Ponele nota en Mi lista para ver tus favoritos"; **no** se usa el puntaje de AniList como si
  fuera suyo.
- **Repeticiones:** un episodio visto dos veces cuenta dos veces (hay dos actividades). Es correcto.
- Fechas en **hora de Argentina** para decidir mes y año.

### 2.3 Consultas y caché

- La actividad se lee de a 50 con un **cursor** (`createdAt` + `id_not_in` con los ids ya leídos de
  ese mismo segundo), no con `page`: la paginación por número de AniList corta antes de tiempo. Un
  año con mucho uso son ~1.000–2.000 actividades → 20–40 pedidos ≈ 1 a 1,5 min la primera vez, con
  barra de progreso ("Leyendo tu año… 18/40") y resultado parcial si se corta (se reanuda desde el
  cursor).
- **Caché** en `localStorage` `anime-tracker.resumen.v1.{userId}.{año}`:
  - Años **pasados** (leídos enteros): **totales por anime y por mes**, separando ráfagas, más
    `completedAt` por anime. Se guardan **para siempre**; el interruptor "Incluirlos" funciona sin
    releer. Botón "Recalcular".
  - Año **en curso** (o lectura cortada): las **actividades compactas** (~40 bytes cada una, hasta
    ~80 KB por año) más el cursor, porque las ráfagas por día y los "completed" dependen de lo
    anterior. Vigencia 12 h. Al refrescar se **relee el último día** (AniList junta actividades
    seguidas en una sola y la de ayer puede haber cambiado) y se reemplaza por id.
  - Al cerrar el año (primer cálculo después del 31/12), el año en curso se compacta a totales.
- Medias (géneros, estudios, duración) en caché 30 días.

### 2.4 Dónde vive y cómo se ve

- **Menú del avatar → "Tu año en anime"** y una tarjeta chica arriba de **Mi lista** ("Tu 2026:
  420 episodios · Ver resumen") que se muestra en diciembre y enero. Ruta `#/resumen/{año}`, pantalla
  completa con Atrás. Decisión mía: Mi lista es la lista por estado y meterle un segmento de
  estadísticas la mezcla.
- **Selector de año:** chips con los años desde el de la primera actividad hasta el actual. Por
  defecto: el año en curso, salvo **del 1 al 15 de enero**, que abre el año anterior. El año en curso
  dice "hasta hoy".
- Bloques, en este orden (mobile first, uno debajo del otro):
  1. Números grandes: **horas**, **episodios**, **animes terminados**.
  2. **Episodios por mes**: barras de 12 meses, con el mes más activo resaltado.
  3. **Géneros** (top 5) y **estudios** (top 5): barras horizontales con el % de minutos.
  4. **Terminados en el año**: grilla de portadas por fecha.
  5. **Mejores notas** (top 5) o el aviso de 2.2.
  6. "Desde siempre" (`User.statistics`) y la línea de importaciones.

### 2.5 Gráficos

**SVG propio**, sin librería. Solo hacen falta barras verticales (meses) y horizontales (géneros y
estudios): ~150 líneas en `apps/web/src/components/ui/charts/` (`BarChart`, `HBarChart`), con los
colores del tema (§5 del spec base), `aria-label` con los valores y una tabla oculta para lectores
de pantalla. Una librería como Recharts sumaría ~100 KB al bundle de la PWA para dos gráficos
simples.

---

## Fases nuevas

| # | Fase | Responsable | Depende de |
|---|---|---|---|
| 10 | **Core del radar:** consultas A/B con `chunk`, `findSequelAlerts`, etapas y vistos (funciones puras), tests con relaciones reales guardadas (Frieren: SEQUEL, SIDE_STORY ONA, MUSIC descartado) | Backend | 2 |
| 11 | **Radar en la web:** fila "Vuelven" en Descubrir, tipo `secuela` en la campanita, escaneo cada 24 h, "No me interesa", "Ocultas" | Frontend | 8, 10 |
| 12 | **Core del resumen:** paginado de actividades con reanudación, `parseActivityProgress`, detección de ráfagas, `buildYearSummary`, caché incremental del año en curso, tests | Backend | 2 (paralelo a 11) |
| 13 | **Resumen en la web:** pantalla `#/resumen/{año}`, selector de año, `BarChart`/`HBarChart` SVG, entrada en el menú del avatar y tarjeta en Mi lista | Frontend | 1, 12 |

Backend hace 10 → 12; Frontend hace 11 → 13. Cada fase en su rama y PR.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Complejidad de AniList en la consulta B (relaciones dentro de la colección) | `chunk`/`perChunk` ajustable; tope de 6 pedidos por escaneo |
| Campanita inundada en el primer escaneo | Primer escaneo silencioso; un aviso por etapa |
| Relaciones mal cargadas en AniList (falta la SEQUEL) | Se acepta; el radar no inventa secuelas |
| Importaciones inflan el resumen | Detección de ráfagas, excluidas por defecto y mostradas aparte |
| Primera carga del resumen lenta (20–40 pedidos) | Barra de progreso, caché permanente de años pasados, incremental en el año en curso |
| Actividad privada o desactivada | Se pide con el token del usuario; si no hay actividad, mensaje claro y sin estimar |

## Decisiones de Agustin (con recomendación)

**Resueltas el 2026-12-09: aceptó las tres recomendaciones** (1 sí, solo TV/ONA/películas; 2 sí;
3 no por defecto, con interruptor).

1. **Radar: ¿cuentan historias paralelas y spin-offs?** Recomiendo **sí, solo TV, ONA y películas**
   (sin OVA ni especiales de esas). Las secuelas directas cuentan en cualquier formato, OVA incluida.
2. **Radar: ¿mostrar "Te falta"** (secuelas que ya salieron y no tiene en la lista) en la fila
   "Vuelven", sin aviso? Recomiendo **sí**.
3. **Resumen: ¿las importaciones y los "Ya lo vi" masivos cuentan?** Recomiendo **no por defecto**,
   mostrados aparte con un interruptor para incluirlos.

## Cómo se prueba

- `core`: tests de `findSequelAlerts` (secuela en la lista, PLANNING, DROPPED, FINISHED → Te falta,
  MUSIC descartado, cadena T1→T2→T3), etapas y primer escaneo silencioso; `parseActivityProgress`
  (`"7"`, `"1 - 5"`, vacío), ráfagas, cambio de mes en hora de Argentina, duración faltante.
- Web: Chromium a 360 px y 1280 px con AniList simulado: fila "Vuelven", aviso en la campanita una
  sola vez por etapa, resumen con y sin notas, año sin actividad, selector de año.
- No se puede probar desde acá: la complejidad real de la consulta B con la lista de Agustin y su
  historial real de actividad. Agustin lo abre y, si falla, manda el error.
