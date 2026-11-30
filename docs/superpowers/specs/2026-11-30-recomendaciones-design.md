# Recomendaciones: diseño

Fecha: 2026-11-30 · Pedido por Agustin · Estado: para aprobar

## Para qué

Agustin quiere abrir la app y encontrar **qué ver después**: varias listas de
animes que **no vio** o que **dejó por la mitad**, armadas según los géneros
que más mira, con filtros por **puntaje** y por **doblaje en español**.

Es una app personal (un solo usuario). La lista vive en AniList; la app es una
PWA estática en GitHub Pages (repo público) más una extensión de Chrome.

## Qué ve (aprobado en la conversación)

Una pestaña nueva **Recomendaciones**, con filas horizontales al estilo del
inicio de Netflix:

```
Recomendaciones        [Puntaje: 70+ ▾]  [Doblaje: Todos ▾]

Para vos ─────────────────────────────────────────
[portada] [portada] [portada] [portada]  →
 Vinland Saga  ★ 88  "Te gusta Acción y Drama"

Para retomar ─────────────────────────────────────
[portada] [portada]  →   (los que dejaste por la mitad)

Acción  (tu género más visto) ────────────────────
Fantasía ─────────────────────────────────────────
Drama ────────────────────────────────────────────
```

- **Para vos** (fila principal): recomendaciones personalizadas según los
  géneros que más mira.
- **Para retomar**: lo que dejó por la mitad, en su propia fila (seguir algo y
  empezar algo son decisiones distintas).
- **Filas por género**: sus 4 o 5 géneros más vistos, no todos.
- Cada tarjeta dice **por qué** se la recomiendo.
- Los filtros de arriba aplican a todas las filas.

## Objetivos

1. Que la fila "Para vos" se sienta personal: lo que más mira domina.
2. Que nunca recomiende algo que ya terminó.
3. Que el filtro de doblaje sea lo más preciso posible, distinguiendo latino.
4. Que cargue rápido en la compu y en el celu y no choque con el límite de
   AniList.

## No objetivos (por ahora)

- Estadísticas, calendario de estrenos (otro paso del plan).
- Ocultar recomendaciones con "no me interesa".
- Recomendaciones fuera de AniList (MAL, Kitsu, etc.).
- Rediseño visual del resto de la app.

## Anti-objetivos (fallaría aunque "funcione")

- Recomendar la temporada 3 de algo cuya temporada 1 no vio.
- Que la pestaña dispare tantas consultas que AniList bloquee la app (ya pasó
  con la importación).
- Abrir pestañas de Crunchyroll solas cada vez que entra a la sección.
- Publicar datos de su lista en el sitio público.

## Restricciones

- **AniList: 30 consultas por minuto** (límite "degradado" actual) más un
  límite de ráfagas; si te pasás, 1 minuto de bloqueo. La respuesta 429 a veces
  llega sin CORS y el navegador la ve como error de red.
- Sin servidor: todo corre en el navegador (app) o en la extensión.
- Crunchyroll no tiene API pública; la extensión usa la API interna de su web
  con el token que captura de la sesión del usuario (ya lo hace para importar).
  No lo podemos probar contra Crunchyroll real desde el entorno de desarrollo.
- La extensión solo existe en la compu (Chrome/Edge/Brave). En el celu no hay.

## Enfoques considerados

1. **Calcular todo en el navegador con datos de AniList (elegido).** Coincide
   con el resto de la app, no necesita servidor. Requiere caché porque son
   varias consultas.
2. **Precalcular con GitHub Actions todos los días** y publicar un JSON.
   Descartado: dejaría datos de su lista en el sitio público y llegaría con un
   día de atraso.
3. **Solo las recomendaciones "si te gustó X" de AniList**, sin perfil de
   géneros. Descartado: no cumple "según los géneros que más veo" ni las filas
   por género.

Para el doblaje se consideraron:

- **A. Solo AniList** (actores de voz en español): anda en todos lados, pero
  falla en animes poco conocidos y no distingue latino de España.
- **B. AniList + catálogo de Crunchyroll vía la extensión.** **Agustin eligió
  B.** Más preciso y distingue latino; solo en la compu con la extensión; suma
  dependencia de la API interna de Crunchyroll. Sin extensión (celu) se cae a A.

## Diseño

### 0. Prerrequisito: respetar el límite de AniList

Terminar la rama `arreglo-limite-anilist` (hoy WIP, sin probar) y mergearla en
su propio PR **antes** de recomendaciones:

- Un pedido cada ~2,1 s (≈28/min), serializado (ya existe la cola).
- 429 o error de red → esperar `Retry-After` (o 61 s) y reintentar, hasta 4 veces.
- Aviso visible mientras se espera ("AniList pidió una pausa, sigo en 40 s").
- Importación: una búsqueda que falla queda marcada para **reintentar**, no
  como "no es anime"; guardados en lote (10 por pedido con alias).
- Esto también arregla la importación de Netflix que perdió datos.

### 1. Perfil de gustos

Se calcula en `packages/core` (función pura, con tests) a partir de toda su
lista de AniList (una consulta `MediaListCollection` con `genres`, `episodes`,
`status`, `progress`, `score`, `relations` mínimas).

- Cada entrada pesa según cuánto la vio: **completada = 1**; en curso o en
  pausa = `progreso / episodios` × 0,8 (si no se sabe el total, se asume 12);
  **abandonada (DROPPED) = 0** y no suma; pendiente (PLANNING) = 0.
- Si tiene puntaje propio en AniList, multiplica: `puntaje / 70` (hoy no tiene
  puntajes, pero si los pone, cuentan).
- Cada género de la entrada suma ese peso. Se normaliza para que el total sea 1.
- Los **géneros principales** son los 5 de mayor peso con al menos ~5 % del total.

### 2. Qué se puede recomendar

Un anime es candidato si:

- No está en su lista como COMPLETED, DROPPED ni REPEATING (REPEATING ya lo
  terminó). Tampoco CURRENT ni PAUSED: lo que dejó por la mitad aparece **solo**
  en "Para retomar", nunca en "Para vos" ni en las filas por género. Sí puede
  estar en PLANNING: se muestra con la marca "En tus pendientes".
- No es adulto (`isAdult: false`) y ya salió (`status` ≠ NOT_YET_RELEASED).
- No es una secuela de algo que no vio: si tiene una relación PREQUEL (formato
  TV/ONA/TV_SHORT/MOVIE) que el usuario no completó, en su lugar se muestra el
  primer anime de esa cadena que le falta (o se descarta si no se puede resolver
  sin más consultas).
- Formatos: TV, TV_SHORT, ONA, MOVIE (no especiales, OVA ni música).

### 3. Las filas

**Para vos** (hasta 20):

1. Tomar sus ~10 animes "favoritos" (mayor peso del perfil).
2. Pedir sus `recommendations` de AniList (las "si te gustó X") en **una**
   consulta con `id_in`.
3. Sumar candidatos de las filas por género (punto siguiente) para no depender
   solo de eso.
4. Ordenar por un puntaje donde **los géneros dominan** y el puntaje de AniList
   desempata, por ejemplo:
   `0,6 × afinidad de géneros + 0,3 × (averageScore / 100) + 0,1 × fuerza de la recomendación`
   (la afinidad es la suma del peso de sus géneros en el perfil; la fuerza, el
   `rating` de la recomendación normalizado). La fórmula exacta queda al
   constructor siempre que respete "géneros primero" y tenga tests.
5. Motivo en la tarjeta: "Porque te gustó *Frieren*" si vino de una
   recomendación directa; si no, "Te gusta Acción y Drama" (sus 2 géneros del
   perfil que más coinciden).

**Para retomar**: entradas CURRENT o PAUSED con
`progreso < episodios`, ordenadas por afinidad de géneros y por cuánto le falta
(menos primero). Tarjeta: "Vas por el ep 5 de 12". Esta fila sale de la consulta
del perfil; no cuesta consultas extra.

**Por género** (una fila por cada género principal, hasta 20 c/u): animes del
género, ordenados por puntaje de AniList, sin los que ya terminó. Las filas se
piden en **una sola consulta con alias** (`g0: Page(...) { media(genre: ...) }`)
si la complejidad de AniList lo permite; si no, una por género. Motivo:
"★ 86 en AniList".

Se pide un poco más de lo que se muestra (p. ej. 30 por fila) para que los
filtros no dejen filas vacías.

### 4. Filtros

- **Puntaje**: Todos / 60+ / 70+ / 80+ (puntaje promedio de AniList). Por
  defecto 70+.
- **Doblaje**: Todos / Con doblaje en español / Solo latino. Por defecto Todos.
- Filtran del lado del navegador sobre lo ya cargado (no disparan consultas a
  AniList). Se recuerdan en `localStorage`.
- Si un filtro deja una fila vacía, la fila muestra "Nada con estos filtros" en
  vez de desaparecer.

### 5. Doblaje (enfoque B)

Cada tarjeta muestra una de estas marcas:

| Marca | Fuente |
|---|---|
| "Doblaje latino" | Crunchyroll tiene audio `es-419` |
| "Doblaje España" | Crunchyroll tiene `es-ES` (y no `es-419`) |
| "Doblaje en español" | AniList tiene actores de voz en español y Crunchyroll no confirma `es-419`/`es-ES` (no está en Crunchyroll, no hay dato, o está sin audio en español: el doblaje puede estar en otra plataforma, p. ej. Netflix) |
| (sin marca) | Ninguna fuente lo confirma |

Los resultados de Crunchyroll y de AniList se guardan por separado y la marca
se decide al mostrar (decisión mía).

Filtro "Con doblaje en español" = cualquiera de las tres marcas. "Solo latino"
= solo la primera. Si no hay extensión, "Solo latino" se muestra deshabilitado
con la explicación "Necesita la extensión (en la compu)".

**AniList (fallback, en todos lados):** pedir en la misma consulta de los
candidatos algo como `characters(perPage: 4, sort: ROLE) { edges { voiceActors(language: SPANISH) { id } } }`.
Si la complejidad no da, hacerlo en una consulta aparte solo para los
candidatos que se muestran.

**Crunchyroll (vía extensión):**

- La app le pasa a la extensión, por el puente que ya existe (`postMessage`),
  la lista de candidatos: `{ anilistId, title, crunchyrollUrl? }`. El
  `crunchyrollUrl` sale de `externalLinks` de AniList (site "Crunchyroll").
- La extensión resuelve cada uno:
  1. Si hay `crunchyrollUrl`, saca el id de serie (`/series/GXXXX/...`) y pide
     la serie a la API interna (p. ej. `/content/v2/cms/series/{id}`) para leer
     `audio_locales`.
  2. Si no hay link, busca por título (p. ej. `/content/v2/discover/search`) y
     solo acepta coincidencias seguras (mismo umbral que la importación).
  3. Si no está en Crunchyroll: "no está" (no es lo mismo que "sin doblaje").
  4. **Por temporada** (Agustin eligió esto):
     Crunchyroll guarda los idiomas por serie, y AniList separa temporadas.
     Pedir las temporadas de la serie (p. ej. `/content/v2/cms/series/{id}/seasons`,
     cada una con su `audio_locales` y `season_number`) y elegir la que
     corresponde al anime de AniList según su posición en la cadena de secuelas
     (temporada 1, 2, 3…). Las variantes de doblaje que Crunchyroll lista como
     "temporadas" aparte se juntan por número. Si no se puede emparejar con
     seguridad, se usa el dato de la serie y la marca dice "(serie)".
- Resultado por anime: `{ onCrunchyroll, latam, spain }`. Se guarda en
  `storage.local` de la extensión **7 días**.
- Los endpoints exactos y la forma de la respuesta hay que verificarlos contra
  la web real (no podemos desde el entorno de desarrollo); el parser tiene que
  aceptar variantes como ya hace el del historial.
- **Token (decisión mía):** la extensión **nunca** abre pestañas sola desde
  esta sección, tampoco al restaurar un filtro guardado. Usa el token de
  Crunchyroll si tiene uno reciente (p. ej. porque Crunchyroll está abierto en
  otra pestaña) y la caché de 7 días. Para los candidatos sin dato, la sección
  muestra un botón **"Consultar doblajes en Crunchyroll"** que, al tocarlo, hace
  lo mismo que la importación (abre Crunchyroll un momento en segundo plano si
  hace falta) y completa las marcas. Mientras tanto, esos candidatos usan el
  dato de AniList; con "Solo latino" se muestran como "sin confirmar" en vez de
  desaparecer en silencio.
- Versiones viejas de la extensión que no entienden el pedido → la app cae a
  AniList sin romperse (la extensión ya anuncia su versión).

### 6. Acciones en la tarjeta

(Decisión mía; Agustin no respondió qué hace después de ver una recomendación.)

- **Quiero verlo** → la agrega a su lista de AniList como PLANNING (pendiente).
  Si ya está en curso, el botón no aparece.
- **Ver en Crunchyroll** → link a la serie si hay `crunchyrollUrl`.
- Tocar la portada → página del anime en AniList.

### 7. Caché y consultas

- Todo lo calculado (perfil, filas, datos de doblaje de AniList) se guarda en
  `localStorage` por usuario con fecha. Se reutiliza **12 horas** o hasta que
  cambie su lista (comparar el `updatedAt` más reciente de sus entradas, que
  viene en la consulta del perfil).
- Botón "Actualizar" para forzar el recálculo.
- Presupuesto por recálculo: ~4 a 8 consultas a AniList (perfil, recomendaciones
  de favoritos, filas por género, doblaje si va aparte). Con 2,1 s entre cada
  una, ~15 s la primera vez; mientras tanto se muestra lo que ya hay en caché
  o esqueletos.
- La pestaña muestra las filas a medida que llegan (no espera a todas).

### 8. Dónde va el código

- `packages/core`: perfil de gustos, filtro de candidatos, ranking, armado de
  filas, parser de `audio_locales` y de la búsqueda de Crunchyroll. Todo puro y
  con tests.
- `packages/core/src/anilist`: las consultas nuevas.
- `apps/web`: pestaña Recomendaciones (en el menú de arriba y en la barra de
  abajo del celu), filas con scroll horizontal que anden con el dedo, filtros,
  caché, puente con la extensión.
- `apps/extension`: mensaje nuevo `dub-info`, cliente de Crunchyroll para
  series/búsqueda, caché de 7 días.

## Lo que queda al constructor

- Fórmula exacta del ranking y umbrales (respetando "géneros primero").
- Cómo agrupar las consultas según la complejidad que acepte AniList.
- Detalles visuales de las filas y tarjetas, siguiendo el estilo actual
  (oscuro, acentos rosa/violeta, tarjetas redondeadas).
- Cómo resolver la cadena de precuelas con pocas consultas.

## Cómo se prueba

- Tests de `core` para perfil, candidatos, ranking, secuelas y parser de
  Crunchyroll.
- Prueba en Chromium con la extensión cargada y AniList/Crunchyroll simulados
  (como en el paso 2): carga de filas, filtros, "Quiero verlo", marcas de
  doblaje, caída a AniList sin extensión.
- Lo que no se puede probar desde acá: la API real de Crunchyroll para series y
  búsqueda. Agustin lo prueba y, si falla, manda el error.
