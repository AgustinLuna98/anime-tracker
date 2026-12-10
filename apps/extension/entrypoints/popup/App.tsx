import { useEffect, useRef, useState } from 'react';
import { APP_URL } from '../../lib/config.ts';
import type { BackgroundMessage, SearchResult, Status, TrackResult } from '../../lib/messages.ts';
import { mountPicker, PICKER_CSS } from '../../lib/picker.ts';
import type { Unmatched } from '../../lib/storage.ts';

const send = <T,>(message: BackgroundMessage) => browser.runtime.sendMessage(message) as Promise<T>;

function ago(ts: number): string {
  const min = Math.round((Date.now() - ts) / 60000);
  if (min < 1) return 'recién';
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  return `hace ${Math.round(h / 24)} d`;
}

function seen(u: Unmatched): string {
  const parts = [u.source === 'crunchyroll' ? 'Crunchyroll' : 'Netflix'];
  if (u.season !== null) parts.push(`temporada ${u.season}`);
  if (u.maxEpisode !== null) parts.push(`viste hasta el ep ${u.maxEpisode}`);
  return parts.join(' · ');
}

/** Una serie que no encontramos: "Elegir anime" abre el buscador, "No es anime" la descarta. */
function UnmatchedItem({ item, onChange }: { item: Unmatched; onChange: (message?: string) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const changed = useRef(onChange);
  changed.current = onChange;

  useEffect(() => {
    if (!open || !box.current) return;
    const container = box.current;
    const picker = mountPicker(container, {
      query: item.show,
      search: (query) => send<SearchResult>({ type: 'search-anime', query }),
      pick: (media) => send<TrackResult>({ type: 'pick-anime', key: item.key, media }),
      onPicked: (result) => changed.current(result.message),
    });
    picker.focus();
    return () => container.replaceChildren();
  }, [open, item.key, item.show]);

  return (
    <li className="event unmatched">
      <span className="dot needs-review" />
      <div className="grow">
        <div>{item.show}</div>
        <div className="muted small">{seen(item)}</div>
        {!open && (
          <div className="row">
            <button className="btn small primary" onClick={() => setOpen(true)}>
              Elegir anime
            </button>
            <button className="btn small" onClick={() => send({ type: 'dismiss-unmatched', key: item.key }).then(() => onChange())}>
              No es anime
            </button>
          </div>
        )}
        <div ref={box} />
      </div>
    </li>
  );
}

/** Interruptor de los avisos de episodios nuevos (fase 7). */
function AiringToggle({ enabled, onChange }: { enabled: boolean; onChange: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="card small">
      <label className="toggle">
        <input
          type="checkbox"
          checked={enabled}
          disabled={busy}
          onChange={(e) => {
            setBusy(true);
            void send({ type: 'set-airing', enabled: e.target.checked })
              .then(onChange)
              // Si el fondo no responde, el interruptor queda como estaba y se puede reintentar.
              .catch(() => undefined)
              .finally(() => setBusy(false));
          }}
        />
        Avisarme cuando sale un episodio nuevo
      </label>
      <p className="muted small">De tu lista "Viendo", cada 30 minutos. Solo funciona con el navegador abierto.</p>
    </div>
  );
}

export default function App() {
  const [status, setStatus] = useState<Status | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const refresh = () => send<Status>({ type: 'get-status' }).then(setStatus);
  const onUnmatchedChange = (message?: string) => {
    setNotice(message ?? null);
    void refresh();
  };

  useEffect(() => {
    void refresh();
    // El estado de la sesión cambia en el proceso de fondo (vinculación, cierre en la app,
    // desconexión): el panel abierto se actualiza enseguida.
    const keys = new Set(['auth', 'transition', 'transitionVerifying', 'blockedSessions', 'blockedSession']);
    const onChanged = (changes: Record<string, unknown>) => {
      if (Object.keys(changes).some((k) => keys.has(k))) void refresh();
    };
    browser.storage.onChanged.addListener(onChanged);
    return () => browser.storage.onChanged.removeListener(onChanged);
  }, []);

  if (!status) return <div className="wrap muted">Cargando…</div>;

  return (
    <div className="wrap">
      <div className="head">
        <img className="logo" src="/icon/48.png" alt="" />
        Anime Tracker
        {status.viewer && (
          <span className="user">
            {status.viewer.avatar && <img src={status.viewer.avatar} alt="" />}
            {status.viewer.name}
          </span>
        )}
      </div>

      {!status.viewer && status.pending ? (
        <div className="card">
          <b>Verificando tu cuenta de AniList</b>
          <p className="muted small">
            Tu app cambió de sesión. Mientras no la confirme no marco episodios en ninguna cuenta. Si no querés que se
            conecte, desconectala.
          </p>
          <button className="btn primary" onClick={() => send({ type: 'disconnect' }).then(refresh)}>
            Desconectar
          </button>
        </div>
      ) : !status.viewer ? (
        <div className="card">
          <b>{status.blocked ? 'Extensión desconectada' : 'Falta conectar AniList'}</b>
          <p className="muted small">
            {status.blocked
              ? 'No marco episodios. Para volver a conectarla, cerrá sesión en tu app y volvé a iniciarla.'
              : 'Abrí tu app con la sesión iniciada y la extensión se conecta sola. Después volvé a abrir este panel.'}
          </p>
          <a className="btn primary" href={APP_URL} target="_blank" rel="noreferrer">
            Abrir mi app
          </a>
        </div>
      ) : (
        <div className="card small muted">
          Mirá algo en Crunchyroll o Netflix: cuando pasás el 85 % del episodio lo marco en tu lista.
          <div className="row">
            <a className="btn primary" href={APP_URL} target="_blank" rel="noreferrer">
              Abrir mi app
            </a>
          </div>
        </div>
      )}

      {status.viewer ? (
        <AiringToggle enabled={status.airing?.enabled ?? false} onChange={refresh} />
      ) : (
        <p className="muted small">Sin sesión de AniList no te aviso de episodios nuevos.</p>
      )}

      <style>{PICKER_CSS}</style>
      {notice && <p className="notice small">{notice}</p>}
      {status.unmatched.length > 0 && (
        <>
          <h2>No los encontré en AniList</h2>
          <ul className="events">
            {status.unmatched.map((item) => (
              <UnmatchedItem key={item.key} item={item} onChange={onUnmatchedChange} />
            ))}
          </ul>
        </>
      )}

      <h2>Últimos registros</h2>
      {status.events.length === 0 ? (
        <p className="muted small">Todavía no registré nada.</p>
      ) : (
        <ul className="events">
          {status.events.map((e) => (
            <li key={`${e.at}-${e.show}`} className="event">
              {e.cover ? <img src={e.cover} alt="" /> : <span className={`dot ${e.result}`} />}
              <div>
                <div>{e.message}</div>
                <div className="muted small">
                  {e.source === 'crunchyroll' ? 'Crunchyroll' : 'Netflix'} · {ago(e.at)}
                  {e.mediaUrl && (
                    <>
                      {' · '}
                      <a href={e.mediaUrl} target="_blank" rel="noreferrer">
                        AniList
                      </a>
                    </>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {status.viewer && (
        <div className="row">
          <button
            className="btn small"
            title="Vuelve a buscar en AniList cada serie la próxima vez que la mires"
            onClick={() => send({ type: 'reset-mappings' }).then(refresh)}
          >
            Reiniciar asociaciones
          </button>
          <button className="btn small" onClick={() => send({ type: 'disconnect' }).then(refresh)}>
            Desconectar
          </button>
        </div>
      )}
    </div>
  );
}
