/*
 * Netflix y Crunchyroll usan el teclado para el reproductor (espacio pausa, flechas adelantan, F pantalla completa).
 * Mientras escribís en el buscador del aviso, esas teclas no les tienen que llegar.
 * Se instala al empezar a cargar la página (antes que el reproductor) y corta las teclas que vienen del aviso;
 * el texto igual se escribe porque no se cancela lo que hace la tecla por defecto.
 */

export const ESCAPE_EVENT = 'anime-tracker-escape';

/** Marca el elemento del aviso para que sus teclas no lleguen a la página. */
export function markOverlay(host: HTMLElement): void {
  host.dataset.animeTrackerOverlay = '1';
}

function overlayOf(event: Event): HTMLElement | null {
  for (const node of event.composedPath()) {
    if (node instanceof HTMLElement && node.dataset.animeTrackerOverlay === '1') return node;
  }
  return null;
}

let installed = false;

export function installKeyGuard(win: Window = window): void {
  if (installed) return;
  installed = true;
  for (const type of ['keydown', 'keyup', 'keypress'] as const) {
    win.addEventListener(
      type,
      (event) => {
        const overlay = overlayOf(event);
        if (!overlay) return;
        event.stopImmediatePropagation();
        if (type === 'keydown' && (event as KeyboardEvent).key === 'Escape') overlay.dispatchEvent(new Event(ESCAPE_EVENT));
      },
      true,
    );
  }
}
