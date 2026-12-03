import { EXTENSION_ZIP } from '../extension.ts';

export default function ExtensionUpdateNotice() {
  return (
    <aside aria-label="Actualización de Anime Tracker" className="mx-auto max-w-6xl px-4 py-3">
      <details className="group overflow-hidden rounded-2xl border border-accent/45 bg-surface shadow-sm">
        <summary className="flex cursor-pointer list-none items-center gap-3 border-l-4 border-accent px-3 py-3 focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-accent sm:px-4 [&::-webkit-details-marker]:hidden">
          <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent/15 font-bold text-accent">↻</span>
          <span className="min-w-0 flex-1 text-sm font-semibold text-white sm:text-base">Actualizá la extensión</span>
          <span aria-hidden="true" className="shrink-0 text-xs font-medium text-accent group-open:hidden">Ver pasos ↓</span>
          <span aria-hidden="true" className="hidden shrink-0 text-xs font-medium text-accent group-open:inline">Cerrar ↑</span>
        </summary>
        <div className="border-t border-line px-4 py-4 text-sm leading-relaxed sm:px-5">
          <p>La versión instalada puede seguir vinculada a tu cuenta aunque cierres sesión en la web.</p>
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-muted marker:font-semibold marker:text-accent">
            <li>Si la extensión estaba vinculada, abrila y tocá <b>Desconectar</b>. Para invalidar su autorización anterior, revocá el acceso de Anime Tracker desde la configuración de AniList.</li>
            <li>Quitá la copia anterior desde el administrador de extensiones del navegador. Al actualizar se pierden el historial local de marcados y las coincidencias y pendientes de esa versión.</li>
            <li><a className="font-medium text-accent underline underline-offset-2" href={EXTENSION_ZIP} download>Descargá el ZIP actual</a>, descomprimilo y elegí esa carpeta en <b>Cargar descomprimida</b> con el modo de desarrollador activado.</li>
            <li>Recargá esta página y volvé a entrar con AniList si te lo pide.</li>
          </ol>
        </div>
      </details>
    </aside>
  );
}
