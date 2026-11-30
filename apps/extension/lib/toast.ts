/** Un aviso chiquito arriba a la derecha, visible también en pantalla completa. */
export function showToast(message: string, kind: 'ok' | 'warn' = 'ok'): void {
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;top:24px;right:24px;z-index:2147483647;pointer-events:none;';
  const root = host.attachShadow({ mode: 'closed' });
  const color = kind === 'ok' ? '#ff5c8a' : '#f59e0b';
  root.innerHTML = `
    <style>
      .t{font:500 14px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#eef0ff;background:rgba(20,23,38,.95);
         border:1px solid #262a40;border-left:4px solid ${color};border-radius:12px;padding:10px 14px;max-width:320px;
         box-shadow:0 8px 24px rgba(0,0,0,.4);opacity:0;transform:translateY(-8px);transition:all .25s ease}
      .t.show{opacity:1;transform:none}
      b{color:${color}}
    </style>
    <div class="t"><b>Anime Tracker</b><br></div>`;
  const box = root.querySelector('.t')!;
  box.append(document.createTextNode(message));
  (document.fullscreenElement ?? document.body).append(host);
  requestAnimationFrame(() => box.classList.add('show'));
  setTimeout(() => {
    box.classList.remove('show');
    setTimeout(() => host.remove(), 300);
  }, 6000);
}
