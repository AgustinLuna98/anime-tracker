import { EXTENSION_ZIP } from '../extension.ts';

export default function ExtensionUpdateNotice() {
  return (
    <aside aria-label="Actualización de Anime Tracker" className="mx-auto max-w-6xl border-b border-line bg-surface px-4 py-3">
      <details>
        <summary className="cursor-pointer font-semibold">Actualizá la extensión</summary>
        <p className="mt-2 text-sm">La versión instalada puede seguir vinculada a tu cuenta aunque cierres sesión en la web.</p>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-muted">
          <li>Si la extensión estaba vinculada, abrila y tocá <b>Desconectar</b>. Para invalidar su autorización anterior, revocá el acceso de Anime Tracker desde la configuración de AniList.</li>
          <li>Quitá la copia anterior desde el administrador de extensiones del navegador. Al actualizar se pierden el historial local de marcados y las coincidencias y pendientes de esa versión.</li>
          <li><a className="text-accent underline" href={EXTENSION_ZIP} download>Descargá el ZIP actual</a>, descomprimilo y elegí esa carpeta en <b>Cargar descomprimida</b> con el modo de desarrollador activado.</li>
          <li>Recargá esta página y volvé a entrar con AniList si te lo pide.</li>
        </ol>
      </details>
    </aside>
  );
}
