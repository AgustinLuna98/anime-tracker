import { useState } from 'react';
import { getClientId, loginUrl, redirectUrl, setClientId } from '../auth.ts';

export default function Login({ initialError }: { initialError?: string | null }) {
  const [clientId, setId] = useState(() => getClientId());
  const [draft, setDraft] = useState('');
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState(initialError);

  return (
    <div className="session-screen flex flex-col items-center px-4">
      <div className="w-full max-w-md rounded-3xl border border-line bg-surface p-6 sm:p-8">
        <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="mb-4 size-12 rounded-xl border border-line" />
        <h1 className="font-display text-[28px] font-semibold tracking-tight">Anime Tracker</h1>
        <p className="mt-2 text-muted">
          Tu lista vive en AniList, así la ves igual en la compu y en el celu.
        </p>

        {clientId ? (
          <>
            <label className="mt-5 flex min-h-11 cursor-pointer items-center gap-2 text-sm">
              <input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} className="h-4 w-4 accent-[#ff5c8a]" />
              Recordarme en este dispositivo
            </label>
            <button
              onClick={() => {
                try { location.assign(loginUrl(clientId, remember)); }
                catch { setError(/^\d+$/.test(clientId) ? 'Habilitá el almacenamiento de la pestaña para iniciar sesión.' : 'El Client ID debe contener solo números.'); }
              }}
              className="bg-accent-gradient mt-6 block w-full rounded-xl px-4 py-3 text-center font-medium text-white"
            >
              Entrar con AniList
            </button>
            {!import.meta.env.VITE_ANILIST_CLIENT_ID && (
              <button
                className="mt-2 min-h-11 w-full text-sm text-muted hover:text-white"
                onClick={() => {
                  setClientId(null);
                  setId(null);
                }}
              >
                Cambiar Client ID
              </button>
            )}
          </>
        ) : (
          <div className="mt-6 space-y-4 text-sm">
            <p className="font-medium text-white">Configuración inicial (una sola vez)</p>
            <ol className="list-decimal space-y-2 pl-5 text-muted">
              <li>
                Entrá a{' '}
                <a className="text-accent underline" href="https://anilist.co/settings/developer" target="_blank" rel="noreferrer">
                  anilist.co/settings/developer
                </a>{' '}
                y tocá <b className="text-white">Create New Client</b>.
              </li>
              <li>
                Ponele cualquier nombre y como <b className="text-white">Redirect URL</b> esta dirección:
                <code className="mt-1 block break-all rounded-lg bg-surface-2 px-3 py-2 text-white">{redirectUrl()}</code>
              </li>
              <li>Copiá el número de <b className="text-white">ID</b> y pegalo acá.</li>
            </ol>
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const id = draft.trim();
                if (!/^\d+$/.test(id)) return setError('El Client ID debe contener solo números.');
                try { setClientId(id); }
                catch { return setError('Habilitá el almacenamiento para guardar el Client ID.'); }
                setError(null);
                setId(id);
              }}
            >
              <input
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                inputMode="numeric"
                aria-label="Client ID de AniList"
                placeholder="Client ID, ej. 12345"
                className="min-w-0 flex-1 rounded-lg border border-line bg-surface-2 px-3 py-2 text-white outline-none focus:border-accent"
              />
              <button className="min-h-11 rounded-xl border border-line bg-surface-2 px-4 py-2 text-white hover:bg-line">Guardar</button>
            </form>
          </div>
        )}
        {error && <p role="alert" className="mt-3 text-sm text-red-300">{error}</p>}
      </div>
    </div>
  );
}
