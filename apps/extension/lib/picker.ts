import type { AnimeChoice, SearchResult, TrackResult } from './messages.ts';

/** Estilos del buscador (prefijo atp- para no chocar con la página ni con el panel). */
export const PICKER_CSS = `
.atp{display:grid;gap:8px;margin-top:8px}
.atp-form{display:flex;gap:6px}
.atp-input{flex:1;min-width:0;padding:7px 9px;border-radius:8px;border:1px solid #262a40;background:#0b0d17;color:#eef0ff;font:inherit;outline:none}
.atp-input:focus{border-color:#ff5c8a}
.atp-btn{padding:7px 10px;border-radius:8px;border:0;cursor:pointer;font:inherit;font-weight:500;color:#fff;background:#1c2035}
.atp-btn:hover{background:#262a40}
.atp-btn:disabled{opacity:.5;cursor:default}
.atp-status{margin:0;color:#8b90ad;font-size:12px}
.atp-status.err{color:#fca5a5}
.atp-results{list-style:none;margin:0;padding:0;display:grid;gap:4px;max-height:300px;overflow:auto}
.atp-item{display:flex;gap:8px;width:100%;align-items:center;text-align:left;padding:6px;border-radius:8px;border:1px solid transparent;
  background:#1c2035;color:#eef0ff;font:inherit;cursor:pointer}
.atp-item:hover,.atp-item:focus-visible{border-color:#ff5c8a;outline:none}
.atp-item:disabled{opacity:.5;cursor:default}
.atp-item img,.atp-item .atp-noimg{width:34px;height:48px;object-fit:cover;border-radius:4px;flex-shrink:0;background:#262a40}
.atp-item b{display:block;font-weight:600;font-size:13px;line-height:1.3}
.atp-item small{display:block;color:#8b90ad;font-size:11px;line-height:1.35}
`;

export interface PickerOptions {
  /** El nombre como lo mostró la plataforma (se busca apenas se abre). */
  query: string;
  search: (query: string) => Promise<SearchResult>;
  pick: (choice: AnimeChoice) => Promise<TrackResult>;
  /** Se eligió y se guardó bien. */
  onPicked: (result: TrackResult) => void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function details(choice: AnimeChoice): string {
  const parts = [
    choice.format?.replace('_', ' ') ?? null,
    choice.year !== null ? String(choice.year) : null,
    choice.episodes !== null ? `${choice.episodes} eps` : null,
  ];
  return parts.filter(Boolean).join(' · ');
}

/** Buscador de AniList para decir a qué anime corresponde una serie. Todo con textContent: nada de HTML ajeno. */
export function mountPicker(container: HTMLElement, opts: PickerOptions): { focus: () => void } {
  const root = el('div', 'atp');
  const form = el('form', 'atp-form');
  const input = el('input', 'atp-input');
  input.type = 'search';
  input.value = opts.query;
  input.setAttribute('aria-label', 'Buscar en AniList');
  input.placeholder = 'Nombre en inglés o japonés';
  const submit = el('button', 'atp-btn', 'Buscar');
  submit.type = 'submit';
  form.append(input, submit);
  const status = el('p', 'atp-status');
  status.setAttribute('role', 'status');
  const list = el('ul', 'atp-results');
  root.append(form, status, list);
  container.append(root);

  let busy = false;
  let run = 0;
  const setStatus = (text: string, error = false) => {
    status.textContent = text;
    status.classList.toggle('err', error);
  };
  const setBusy = (value: boolean) => {
    busy = value;
    submit.disabled = value;
    for (const b of list.querySelectorAll('button')) b.disabled = value;
  };

  const choose = async (choice: AnimeChoice) => {
    if (busy) return;
    setBusy(true);
    setStatus(`Guardando ${choice.title}…`);
    try {
      const result = await opts.pick(choice);
      if (result.ok) return opts.onPicked(result);
      setStatus(result.message, true);
    } catch (err) {
      setStatus(`No se pudo guardar: ${(err as Error).message}`, true);
    }
    setBusy(false);
  };

  const render = (results: AnimeChoice[]) => {
    list.replaceChildren(
      ...results.map((choice) => {
        const item = el('li');
        const button = el('button', 'atp-item');
        button.type = 'button';
        if (choice.cover) {
          const img = el('img');
          img.src = choice.cover;
          img.alt = '';
          button.append(img);
        } else button.append(el('span', 'atp-noimg'));
        const text = el('span');
        text.append(el('b', undefined, choice.title));
        if (choice.subtitle) text.append(el('small', undefined, choice.subtitle));
        const info = details(choice);
        if (info) text.append(el('small', undefined, info));
        button.append(text);
        button.addEventListener('click', () => void choose(choice));
        item.append(button);
        return item;
      }),
    );
  };

  const search = async () => {
    const query = input.value.trim();
    if (!query || busy) return;
    const id = ++run;
    submit.disabled = true;
    setStatus('Buscando…');
    try {
      const result = await opts.search(query);
      if (id !== run) return;
      if (!result.ok) {
        render([]);
        setStatus(`No pude buscar: ${result.error}`, true);
      } else {
        render(result.results);
        setStatus(result.results.length ? 'Tocá el que corresponde.' : 'No encontré nada. Probá con el nombre en inglés o en japonés.');
      }
    } catch (err) {
      if (id === run) setStatus(`No pude buscar: ${(err as Error).message}`, true);
    }
    if (id === run) submit.disabled = false;
  };

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    void search();
  });
  void search();
  return {
    focus: () => {
      input.focus();
      input.select();
    },
  };
}
