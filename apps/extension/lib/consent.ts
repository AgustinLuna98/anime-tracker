/*
 * Revisión A2: leer el historial de Crunchyroll requiere una confirmación que
 * muestra la propia extensión (no la página). Va en un shadow DOM cerrado y solo
 * cuenta un clic real de la persona (`isTrusted`): un script de la página no
 * puede generar ese clic ni leer el contenido.
 */

const CSS = `
.c{position:fixed;top:24px;right:24px;z-index:2147483647;width:340px;max-width:calc(100vw - 48px);
   font:500 14px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#eef0ff;background:rgba(20,23,38,.98);
   border:1px solid #262a40;border-left:4px solid #ff5c8a;border-radius:12px;padding:12px 14px;box-shadow:0 8px 24px rgba(0,0,0,.4)}
.c b{color:#ff5c8a}
.r{display:flex;gap:6px;margin-top:10px}
.r button{flex:1;padding:8px 10px;border-radius:8px;border:0;cursor:pointer;font:inherit;font-size:13px;color:#fff;background:#1c2035}
.r .ok{background:linear-gradient(90deg,#ff5c8a,#7c5cff)}
`;

export interface ConsentOptions {
  text: string;
  allowLabel?: string;
  denyLabel?: string;
  timeoutMs?: number;
  /** Solo para tests: cómo se decide si el clic es real. */
  isTrusted?: (e: Event) => boolean;
  /** Solo para tests: acceso al contenido (el shadow DOM es cerrado). */
  onMount?: (root: ShadowRoot) => void;
}

/** Las preguntas se muestran de a una, en orden; cada una vale para un solo pedido. */
let queue: Promise<unknown> = Promise.resolve();

/** Pregunta en la página; resuelve true solo con un clic real en "Permitir". */
export function askConsent(opts: ConsentOptions): Promise<boolean> {
  const next = queue.then(() => show(opts));
  queue = next.catch(() => undefined);
  return next;
}

function show(opts: ConsentOptions): Promise<boolean> {
  const isTrusted = opts.isTrusted ?? ((e: Event) => e.isTrusted);
  return new Promise<boolean>((resolve) => {
    const host = document.createElement('div');
    const root = host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = CSS;
    const box = document.createElement('div');
    box.className = 'c';
    box.setAttribute('role', 'dialog');
    const title = document.createElement('b');
    title.textContent = 'Anime Tracker';
    const text = document.createElement('div');
    text.textContent = opts.text;
    const row = document.createElement('div');
    row.className = 'r';
    const allow = document.createElement('button');
    allow.className = 'ok';
    allow.textContent = opts.allowLabel ?? 'Permitir';
    const deny = document.createElement('button');
    deny.textContent = opts.denyLabel ?? 'Cancelar';
    row.append(allow, deny);
    box.append(title, text, row);
    root.append(style, box);

    const finish = (value: boolean) => {
      clearTimeout(timer);
      host.remove();
      resolve(value);
    };
    const timer = setTimeout(() => finish(false), opts.timeoutMs ?? 120_000);
    allow.addEventListener('click', (e) => {
      if (isTrusted(e)) finish(true);
    });
    deny.addEventListener('click', () => finish(false));
    (document.body ?? document.documentElement).append(host);
    opts.onMount?.(root);
  });
}
