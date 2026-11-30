import { useEffect, useState } from 'react';
import { APP_URL } from '../../lib/config.ts';
import type { BackgroundMessage, Status } from '../../lib/messages.ts';

const send = <T,>(message: BackgroundMessage) => browser.runtime.sendMessage(message) as Promise<T>;

function ago(ts: number): string {
  const min = Math.round((Date.now() - ts) / 60000);
  if (min < 1) return 'recién';
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  return `hace ${Math.round(h / 24)} d`;
}

export default function App() {
  const [status, setStatus] = useState<Status | null>(null);
  const refresh = () => send<Status>({ type: 'get-status' }).then(setStatus);

  useEffect(() => {
    void refresh();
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

      {!status.viewer ? (
        <div className="card">
          <b>Falta conectar AniList</b>
          <p className="muted small">
            Abrí tu app con la sesión iniciada y la extensión se conecta sola. Después volvé a abrir este panel.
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
