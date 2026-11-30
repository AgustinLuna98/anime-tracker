# Marcar lo visto y filas sin barra: diseño corto

Fecha: 2026-11-30 · Pedido por Agustin · Estado: aprobado ("Dale, así")

## Para qué

Agustin vio varios animes en otras plataformas (p. ej. Frieren o Hunter x Hunter, que
le aparecen en Recomendaciones) y hoy la única forma de marcar que terminó algo es
tocar "Vi el ep N" episodio por episodio. Además, las filas de Recomendaciones se
recorren con una barra de scroll horizontal que no le gusta.

## Qué se construye

1. **Recomendaciones → "Ya lo vi"** al lado de "Quiero verlo" en las tarjetas de
   "Para vos" y de las filas por género. Guarda el anime en AniList como COMPLETED con
   progreso = episodios (si se conocen; si no, los que ya salieron). La tarjeta sale
   de todas las filas al instante y, al recalcular, suma a sus gustos.
2. **Siguiendo y Para retomar → "Vi hasta el ep [ __ ]"**: tocando "5 / 12 eps" se
   abre un editor con un número (de 0 al total o a los episodios ya emitidos) y
   **Guardar**. Si el número llega al total, queda COMPLETED.
3. **Siguiendo y Para retomar → "Ya la terminé"**: COMPLETED con progreso = total.
   Solo si se conoce el total (en emisión no aparece).
4. **Filas sin barra**: la barra horizontal se oculta. En la compu, flechas ‹ › a
   los costados que pasan de a una "página" de tarjetas (se ocultan en los extremos).
   En el celu se sigue deslizando con el dedo.

## Enfoques considerados

- Filas: **flechas** (elegido: mantiene las filas estilo Netflix ya aprobadas) vs.
  grilla con "Ver más" (más alta, pierde el formato de filas).
- "Ya lo vi": **solo esa temporada** (elegido; en AniList cada temporada es una
  entrada) vs. marcar toda la serie (varias consultas más a AniList por la cadena de
  secuelas; Agustin no lo eligió).

## Objetivos / no objetivos / anti-objetivos

- Objetivo: marcar lo visto en un toque, y el capítulo exacto en dos.
- No objetivos: buscar cualquier anime para agregarlo (no hay buscador general);
  marcar la serie entera; puntaje propio.
- Anti-objetivos: bajar sin querer un progreso guardado (el editor arranca en el
  valor actual y pide Guardar); gastar consultas extra a AniList (cada acción es 1
  pedido).

## Restricciones

- AniList: 30 consultas por minuto (cliente con cola ya existente).
- La caché de Recomendaciones (12 h o hasta que cambie la lista) se invalida sola
  cuando cambia una entrada que no es PLANNING; "Ya lo vi" tiene que sacar la
  tarjeta en el momento, sin esperar el recálculo.

## Queda al constructor

- Ubicación exacta del editor (dentro de la tarjeta, sin modal) y su estilo.
- Si "Vi hasta el ep" sobre algo en pausa lo pasa a "Viendo" (sí, como hace "Vi el ep N").
