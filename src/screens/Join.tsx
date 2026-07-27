import { useState } from 'react';
import { api } from '../api';
import { useToast } from '../ui';
import { ArtNoPeople } from '../illustrations';

/**
 * Uvítání kamaráda, který otevřel osobní pozvánku.
 * Token je ve fragmentu URL, takže se nikdy neposílá v GET dotazu ani v Refereru;
 * na server jde teprve po ťuknutí a hned nato zmizí z adresního řádku.
 */
export function Join({ token, onJoined }: { token: string; onJoined: () => Promise<void> | void }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const { notify } = useToast();

  const join = async () => {
    setBusy(true);
    try {
      const r = await api.join(token);
      // ať token nezůstane v historii, v záložce ani na screenshotu
      history.replaceState(null, '', location.pathname + location.search);
      location.hash = '#/';
      await onJoined();
      notify(`Vítej, ${r.person.name}! 👋`);
    } catch (err: any) {
      setFailed(err.message);
      setBusy(false);
    }
  };

  return (
    <div className="screen screen--plain">
      <div className="content" style={{ marginTop: 24 }}>
        <div className="empty" style={{ paddingBottom: 8 }}>
          <ArtNoPeople />
          <b style={{ color: 'var(--text)', fontSize: 18 }}>Ahoj! Vítej ve Splitce 👋</b>
          <br />
          Tohle je tvoje osobní pozvánka. Po ťuknutí si tě telefon zapamatuje a uvidíš svoje útraty
          i to, komu kolik pošleš. Žádná registrace ani heslo.
        </div>

        {failed ? (
          <>
            <div className="hint hint--warn">{failed}</div>
            <button className="btn btn--ghost btn--block" onClick={() => (location.hash = '#/')}>
              Pokračovat bez přihlášení
            </button>
          </>
        ) : (
          <button className="btn btn--block" disabled={busy} onClick={join}>
            {busy ? 'Přihlašuji…' : 'Ano, to jsem já'}
          </button>
        )}
      </div>
    </div>
  );
}
