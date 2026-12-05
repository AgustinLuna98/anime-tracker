import { isValidTmdbToken, testTmdbToken, TMDB_NOTICE } from '@anime-tracker/core';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useState, type FormEvent } from 'react';
import { useSession } from '../session.tsx';
import { clearTmdbToken, markTmdbTokenInvalid, saveTmdbToken, useTmdbConfig } from '../tmdb.ts';
import Button from './ui/Button.tsx';
import Icon from './ui/Icon.tsx';

type Feedback = { kind: 'success' | 'error' | 'info'; message: string } | null;

export default function Settings() {
  const { viewer } = useSession();
  const tmdb = useTmdbConfig();
  const queryClient = useQueryClient();
  const tokenInputId = useId();

  const [input, setInput] = useState('');
  const [testing, setTesting] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);

  const trimmedInput = input.trim();

  const invalidateTmdbQueries = () => {
    void queryClient.invalidateQueries({ queryKey: ['where-to-watch'] });
  };

  const handleSave = (event: FormEvent) => {
    event.preventDefault();
    if (!trimmedInput) return;
    if (!isValidTmdbToken(trimmedInput)) {
      setFeedback({
        kind: 'error',
        message: 'El token no tiene un formato válido. Pegá el API Read Access Token (v4) de tu cuenta de TMDB.',
      });
      return;
    }
    if (!saveTmdbToken(trimmedInput)) {
      setFeedback({
        kind: 'error',
        message: 'El navegador no pudo guardar el token. Revisá los permisos de almacenamiento.',
      });
      return;
    }
    setInput('');
    setFeedback({ kind: 'success', message: 'Token guardado en este dispositivo. Podés tocar «Probar» para verificarlo.' });
    invalidateTmdbQueries();
  };

  const handleTest = async () => {
    const candidate = trimmedInput || tmdb.token || '';
    if (!candidate) return;
    if (!isValidTmdbToken(candidate)) {
      setFeedback({
        kind: 'error',
        message: 'El token no tiene un formato válido. Pegá el API Read Access Token (v4) de tu cuenta de TMDB.',
      });
      return;
    }

    setTesting(true);
    setFeedback(null);
    try {
      const ok = await testTmdbToken(candidate);
      if (ok) {
        if (trimmedInput) {
          if (!saveTmdbToken(trimmedInput)) {
            setFeedback({
              kind: 'error',
              message: 'El token es válido, pero el navegador no pudo guardarlo. Revisá los permisos de almacenamiento.',
            });
            return;
          }
          setInput('');
          invalidateTmdbQueries();
        } else if (tmdb.invalid) {
          markTmdbTokenInvalid(false);
          invalidateTmdbQueries();
        }
        setFeedback({ kind: 'success', message: 'Token de TMDB válido y conectado.' });
      } else {
        if (!trimmedInput && tmdb.connected) {
          markTmdbTokenInvalid(true);
        }
        setFeedback({ kind: 'error', message: 'Token de TMDB inválido. Revisá que sea el API Read Access Token (v4).' });
      }
    } catch (err) {
      setFeedback({
        kind: 'error',
        message: `No se pudo probar el token: ${err instanceof Error ? err.message : 'Error de conexión con TMDB.'}`,
      });
    } finally {
      setTesting(false);
    }
  };

  const handleDisconnect = () => {
    clearTmdbToken();
    setInput('');
    setFeedback({ kind: 'info', message: 'TMDB desconectado. La ficha usará AniList y Crunchyroll como respaldo.' });
    invalidateTmdbQueries();
  };

  return (
    <div className="max-w-2xl space-y-5">
      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="font-display text-lg font-semibold text-text">Cuenta de AniList</h2>
        <p className="mt-1 text-sm text-muted">Sesión iniciada como {viewer.name}.</p>
      </section>

      <section aria-labelledby="tmdb-settings-title" className="space-y-4 rounded-2xl border border-line bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="tmdb-settings-title" className="font-display text-lg font-semibold text-text">
            Conectar TMDB
          </h2>
          {tmdb.connected && (
            <span
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-0.5 text-xs font-semibold ${
                tmdb.invalid
                  ? 'border-warning/45 bg-bg text-warning'
                  : 'border-success/45 bg-bg text-success'
              }`}
            >
              {tmdb.invalid ? 'Token de TMDB inválido' : 'Conectado ✓'}
            </span>
          )}
        </div>

        <p className="text-sm text-muted">
          Muestra en qué plataformas de Argentina está cada anime (Netflix, Prime Video, Disney+, Max, Crunchyroll). El
          token se guarda solo en este dispositivo y se envía únicamente a TMDB.
        </p>

        {tmdb.invalid && (
          <p role="alert" className="rounded-xl border border-warning/40 bg-bg px-3.5 py-2.5 text-sm text-warning">
            Token de TMDB inválido: TMDB rechazó el token guardado. Pegá uno nuevo o desconectalo.
          </p>
        )}

        <form onSubmit={handleSave} className="space-y-3" noValidate>
          <div className="space-y-1.5">
            <label htmlFor={tokenInputId} className="block text-sm font-medium text-text">
              {tmdb.connected ? 'Cambiar API Read Access Token (v4)' : 'API Read Access Token (v4)'}
            </label>
            <input
              id={tokenInputId}
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={input}
              disabled={testing}
              onChange={(e) => setInput(e.target.value)}
              placeholder={tmdb.connected ? 'Pegá un nuevo token para reemplazarlo…' : 'Pegá tu token de lectura de TMDB…'}
              className="min-h-11 w-full rounded-xl border border-line bg-bg px-3.5 text-base text-text placeholder:text-muted focus:border-accent focus:outline-none sm:text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" variant="primary" disabled={!trimmedInput || testing} className="px-4">
              Guardar
            </Button>
            <Button
              onClick={() => void handleTest()}
              disabled={(!trimmedInput && !tmdb.connected) || testing}
              className="px-4"
            >
              {testing ? 'Probando…' : 'Probar'}
            </Button>
            {tmdb.connected && (
              <Button variant="ghost" onClick={handleDisconnect} disabled={testing} className="px-4">
                Desconectar
              </Button>
            )}
          </div>
        </form>

        {feedback && (
          <p
            role={feedback.kind === 'error' ? 'alert' : 'status'}
            className={`text-sm ${
              feedback.kind === 'error'
                ? 'text-red-300'
                : feedback.kind === 'success'
                  ? 'text-success'
                  : 'text-muted'
            }`}
          >
            {feedback.message}
          </p>
        )}

        <details className="rounded-xl border border-line bg-bg/60 px-3.5 py-2.5 text-sm text-muted">
          <summary className="min-h-11 flex items-center font-medium text-text">
            ¿Cómo consigo el token gratuito de TMDB?
          </summary>
          <ol className="mt-2 list-decimal space-y-1.5 pl-5 pb-1 text-xs leading-relaxed text-muted">
            <li>Creá una cuenta gratuita en themoviedb.org (uso personal, sin costo).</li>
            <li>Entrá en Configuración → API y solicitá una clave de desarrollador personal.</li>
            <li>Copiá el «Token de acceso de lectura de la API» (el largo, versión v4) y pegalo arriba.</li>
          </ol>
        </details>
      </section>

      <section aria-labelledby="about-settings-title" className="space-y-3 rounded-2xl border border-line bg-surface p-5">
        <h2 id="about-settings-title" className="font-display text-lg font-semibold text-text">
          Acerca de
        </h2>

        <div className="flex flex-wrap items-center gap-3">
          <TmdbLogo />
          <p className="min-w-0 flex-1 text-xs leading-relaxed text-muted">{TMDB_NOTICE}</p>
        </div>

        <div>
          <a
            href="https://www.themoviedb.org/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-1.5 text-xs font-semibold text-accent hover:underline"
          >
            Ir a themoviedb.org
            <Icon name="external" className="size-3.5" />
          </a>
        </div>
      </section>
    </div>
  );
}

function TmdbLogo() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 112 28"
      className="h-7 w-28 shrink-0"
      role="img"
    >
      <defs>
        <linearGradient id="tmdb-grad" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#90cea1" />
          <stop offset="100%" stopColor="#01b4e4" />
        </linearGradient>
      </defs>
      <rect width="112" height="28" rx="6" fill="#0d253f" />
      <text
        x="11"
        y="19"
        fill="url(#tmdb-grad)"
        fontFamily="Outfit, system-ui, sans-serif"
        fontWeight="800"
        fontSize="14"
        letterSpacing="1.2"
      >
        TMDB
      </text>
      <rect x="74" y="10" width="26" height="8" rx="4" fill="url(#tmdb-grad)" />
    </svg>
  );
}
