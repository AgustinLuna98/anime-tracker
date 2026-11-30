import type { AnimeChoice, SearchResult, TrackResult } from './messages.ts';
import { ESCAPE_EVENT, markOverlay } from './overlay-guard.ts';
import { mountPicker, PICKER_CSS } from './picker.ts';

const ACCENT = { ok: '#ff5c8a', warn: '#f59e0b' };

const BASE_CSS = `
.t{font:500 14px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#eef0ff;background:rgba(20,23,38,.96);
   border:1px solid #262a40;border-left:4px solid var(--c);border-radius:12px;padding:10px 14px;max-width:320px;
   box-shadow:0 8px 24px rgba(0,0,0,.4);opacity:0;transform:translateY(-8px);transition:all .25s ease}
.t.show{opacity:1;transform:none}
.t.wide{width:340px;max-width:calc(100vw - 48px)}
.top{display:flex;align-items:flex-start;gap:8px}
.top b{color:var(--c)}
.x{margin-left:auto;border:0;background:none;color:#8b90ad;font-size:18px;line-height:1;cursor:pointer;padding:0 2px}
.x:hover{color:#fff}
.actions{display:flex;gap:6px;margin-top:8px}
.actions button{flex:1;padding:7px 10px;border-radius:8px;border:0;cursor:pointer;font:inherit;font-size:13px;font-weight:500;color:#fff;background:#1c2035}
.actions button:hover{background:#262a40}
.actions .primary{background:linear-gradient(90deg,#ff5c8a,#7c5cff)}
`;

/** Un aviso arriba a la derecha, visible también en pantalla completa. */
function createToast(kind: 'ok' | 'warn') {
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;top:24px;right:24px;z-index:2147483647;';
  markOverlay(host);
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = `<style>${BASE_CSS}${PICKER_CSS}</style><div class="t" style="--c:${ACCENT[kind]}"><div class="top"><span><b>Anime Tracker</b><br><span class="msg"></span></span></div></div>`;
  const box = root.querySelector<HTMLElement>('.t')!;
  const message = root.querySelector<HTMLElement>('.msg')!;

  // Los clics del aviso no le llegan al reproductor (no pausan ni muestran controles).
  for (const type of ['click', 'dblclick', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'wheel'] as const) {
    host.addEventListener(type, (e) => e.stopPropagation());
  }
  // Si entrás o salís de pantalla completa, el aviso se muda para seguir viéndose.
  const place = () => (document.fullscreenElement ?? document.body).append(host);
  document.addEventListener('fullscreenchange', place);
  place();
  requestAnimationFrame(() => box.classList.add('show'));

  let timer: ReturnType<typeof setTimeout> | undefined;
  const close = () => {
    clearTimeout(timer);
    document.removeEventListener('fullscreenchange', place);
    box.classList.remove('show');
    setTimeout(() => host.remove(), 300);
  };
  const closeIn = (ms: number | null) => {
    clearTimeout(timer);
    if (ms !== null) timer = setTimeout(close, ms);
  };
  return { host, root, box, message, close, closeIn };
}

export function showToast(text: string, kind: 'ok' | 'warn' = 'ok'): void {
  const toast = createToast(kind);
  toast.message.textContent = text;
  toast.closeIn(6000);
}

export interface UnmatchedActions {
  search: (query: string) => Promise<SearchResult>;
  pick: (choice: AnimeChoice) => Promise<TrackResult>;
  dismiss: () => Promise<void>;
}

/** "No encontré X": ofrece buscarlo en AniList y elegir cuál es, o decir que no es anime. */
export function showUnmatchedToast(text: string, show: string, actions: UnmatchedActions): void {
  const toast = createToast('warn');
  toast.message.textContent = text;
  toast.host.addEventListener(ESCAPE_EVENT, toast.close);

  const closeButton = document.createElement('button');
  closeButton.className = 'x';
  closeButton.textContent = '×';
  closeButton.setAttribute('aria-label', 'Cerrar');
  closeButton.addEventListener('click', toast.close);
  toast.root.querySelector('.top')!.append(closeButton);

  const row = document.createElement('div');
  row.className = 'actions';
  const searchButton = document.createElement('button');
  searchButton.className = 'primary';
  searchButton.textContent = 'Buscar en AniList';
  const notAnime = document.createElement('button');
  notAnime.textContent = 'No es anime';
  row.append(searchButton, notAnime);
  toast.box.append(row);

  // Se va solo si no lo tocás; mientras tenés el mouse encima o lo estás usando, se queda.
  let engaged = false;
  toast.closeIn(20000);
  toast.box.addEventListener('pointerenter', () => toast.closeIn(null));
  toast.box.addEventListener('pointerleave', () => !engaged && toast.closeIn(20000));

  const finish = (message: string) => {
    toast.box.style.setProperty('--c', ACCENT.ok);
    toast.message.textContent = message;
    row.remove();
    toast.root.querySelector('.atp')?.remove();
    toast.box.classList.remove('wide');
    toast.closeIn(5000);
  };

  searchButton.addEventListener('click', () => {
    engaged = true;
    toast.closeIn(null);
    row.remove();
    toast.box.classList.add('wide');
    toast.message.textContent = `¿Qué anime es "${show}"?`;
    const picker = mountPicker(toast.box, {
      query: show,
      search: actions.search,
      pick: actions.pick,
      onPicked: (result) => finish(result.message),
    });
    picker.focus();
  });
  notAnime.addEventListener('click', async () => {
    engaged = true;
    await actions.dismiss();
    finish('Listo, no te pregunto más por esta serie.');
  });
}
