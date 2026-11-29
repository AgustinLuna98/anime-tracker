import { useState } from 'react';
import { getClientId, loginUrl, redirectUrl, setClientId } from '../auth.ts';

export default function Login() {
  const [clientId, setId] = useState(() => getClientId());
  const [draft, setDraft] = useState('');

  return (
    <div className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 sm:p-8">
        <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="mb-4 h-12 w-12" />
        <h1 className="text-2xl font-semibold">Anime Tracker</h1>
        <p className="mt-2 text-muted">
          Tu lista vive en AniList, así la ves igual en la compu y en el celu.
        </p>

        {clientId ? (
          <>
            <a
              href={loginUrl(clientId)}
              className="bg-accent-gradient mt-6 block rounded-xl px-4 py-3 text-center font-medium text-white"
            >
              Entrar con AniList
            </a>
            {!import.meta.env.VITE_ANILIST_CLIENT_ID && (
              <button
                className="mt-3 w-full text-sm text-muted hover:text-white"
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
                if (!/^\d+$/.test(id)) return;
                setClientId(id);
                setId(id);
              }}
            >
              <input
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                inputMode="numeric"
                placeholder="Client ID, ej. 12345"
                className="min-w-0 flex-1 rounded-lg border border-line bg-surface-2 px-3 py-2 text-white outline-none focus:border-accent"
              />
              <button className="rounded-lg bg-surface-2 px-4 py-2 text-white hover:bg-line">Guardar</button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
