import { useCallback, useEffect, useState } from 'react';
import type { AppState } from './types';
import { api, type Me } from './api';
import { ToastProvider, useToast } from './ui';
import { EventList } from './screens/EventList';
import { EventDetail, type EventTab } from './screens/EventDetail';
import { ExpenseForm } from './screens/ExpenseForm';
import { ReceiptScan } from './screens/ReceiptScan';
import { Settings, type SettingsSection } from './screens/Settings';
import { Join } from './screens/Join';
import { Activity } from './screens/Activity';

const EVENT_TABS: EventTab[] = ['utraty', 'lide', 'vyrovnani', 'statistiky'];
const SETTINGS_SECTIONS: SettingsSection[] = ['lide', 'meny', 'data', 'statistiky'];

type Route =
  | { name: 'home' }
  | { name: 'join'; token: string }
  | { name: 'activity'; id?: string }
  | { name: 'settings'; section: SettingsSection }
  | { name: 'event'; id: string; tab: EventTab }
  | { name: 'expense'; id: string; expenseId?: string }
  | { name: 'scan'; id: string };

/** Routy, které se váží ke konkrétní akci – jen u nich má smysl řešit chybějící id. */
type EventRoute = Extract<Route, { id: string }>;

function isEventRoute(r: Route): r is EventRoute {
  return r.name === 'event' || r.name === 'expense' || r.name === 'scan';
}

/**
 * Routy, které potřebují existující akci. Aktivita je zvláštní: bez id je
 * globální, s id patří ke konkrétní akci – proto tu je typový predikát,
 * jinak by TypeScript `route.id` nezúžil.
 */
function needsEvent(r: Route): r is Route & { id: string } {
  if (isEventRoute(r)) return true;
  return r.name === 'activity' && typeof r.id === 'string';
}

function parseRoute(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (parts[0] === 'pozvanka' && parts[1]) {
    return { name: 'join', token: decodeURIComponent(parts.slice(1).join('/')) };
  }
  if (parts[0] === 'aktivita') return { name: 'activity' };
  if (parts[0] === 'nastaveni') {
    const section = SETTINGS_SECTIONS.find((s) => s === parts[1]) ?? 'home';
    return { name: 'settings', section };
  }
  if (parts[0] === 'e' && parts[1]) {
    const id = parts[1];
    if (parts[2] === 'vydaj') return { name: 'expense', id, expenseId: parts[3] };
    if (parts[2] === 'sken') return { name: 'scan', id };
    if (parts[2] === 'aktivita') return { name: 'activity', id };
    const tab = EVENT_TABS.find((t) => t === parts[2]) ?? 'utraty';
    return { name: 'event', id, tab };
  }
  return { name: 'home' };
}

export function App() {
  return (
    <ToastProvider>
      <AppInner />
    </ToastProvider>
  );
}

function AppInner() {
  const [me, setMe] = useState<Me | null>(null);
  const [state, setState] = useState<AppState | null>(null);
  const [route, setRoute] = useState<Route>(() => parseRoute(location.hash));
  const [loadError, setLoadError] = useState<string | null>(null);
  const { notify } = useToast();

  useEffect(() => {
    const onHash = () => setRoute(parseRoute(location.hash));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const refresh = useCallback(async () => {
    try {
      setState(await api.state());
      setLoadError(null);
    } catch (err: any) {
      if (err.status === 401) {
        setMe((m) => (m ? { ...m, authed: false } : m));
      } else {
        setLoadError(err.message);
      }
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const meData = await api.me();
        setMe(meData);
        if (!meData.authRequired || meData.authed) await refresh();
      } catch (err: any) {
        setLoadError(err.message);
      }
    })();
  }, [refresh]);

  // Deep-link na akci, kterou klient ještě nemá ve stavu (jiné zařízení, starý stav):
  // nejdřív zkus stav přenačíst, teprve pak přesměruj domů.
  const missingEventId =
    state && needsEvent(route) && !state.events.some((e) => e.id === route.id) ? route.id : null;
  const [gaveUpEventId, setGaveUpEventId] = useState<string | null>(null);
  useEffect(() => {
    if (!missingEventId) {
      // akce se mezitím načetla (nebo jsme jinde) – ať další deep-link zase počká na refresh
      setGaveUpEventId(null);
      return;
    }
    let alive = true;
    (async () => {
      await refresh();
      if (alive) setGaveUpEventId(missingEventId);
    })();
    return () => {
      alive = false;
    };
  }, [missingEventId, refresh]);

  if (loadError) {
    return (
      <div className="empty" style={{ marginTop: 80 }}>
        <span className="big">😵</span>
        {loadError}
        <div style={{ marginTop: 16 }}>
          <button className="btn" onClick={() => location.reload()}>
            Zkusit znovu
          </button>
        </div>
      </div>
    );
  }

  if (!me) {
    return (
      <div className="empty" style={{ marginTop: 120 }}>
        <div className="row" style={{ justifyContent: 'center' }}>
          <div className="spinner" />
        </div>
      </div>
    );
  }

  // Pozvánka musí projít i pro nepřihlášeného – právě proto existuje.
  if (route.name === 'join') {
    return (
      <Join
        token={route.token}
        onJoined={async () => {
          setMe(await api.me());
          await refresh();
        }}
      />
    );
  }

  if (me.authRequired && !me.authed) {
    return (
      <Login
        onLogin={async (password) => {
          try {
            await api.login(password);
            setMe({ ...me, authed: true });
            await refresh();
          } catch (err: any) {
            notify(err.message, 'error');
          }
        }}
      />
    );
  }

  if (!state) {
    return (
      <div className="empty" style={{ marginTop: 120 }}>
        <div className="row" style={{ justifyContent: 'center' }}>
          <div className="spinner" />
        </div>
      </div>
    );
  }

  if (route.name === 'home') {
    return <EventList state={state} onChanged={refresh} />;
  }

  if (route.name === 'activity' && !route.id) {
    return <Activity onBack={() => (location.hash = '#/')} />;
  }

  if (route.name === 'settings') {
    return <Settings state={state} me={me} section={route.section} onChanged={refresh} />;
  }

  if (route.name === 'activity') {
    const ev = state.events.find((e) => e.id === route.id);
    return <Activity event={ev} onBack={() => (location.hash = `#/e/${route.id}/utraty`)} />;
  }

  const event = state.events.find((e) => e.id === route.id);
  if (!event) {
    if (gaveUpEventId === route.id) {
      location.hash = '#/';
      return null;
    }
    return (
      <div className="empty" style={{ marginTop: 120 }}>
        <div className="row" style={{ justifyContent: 'center' }}>
          <div className="spinner" />
        </div>
      </div>
    );
  }

  if (route.name === 'expense') {
    const existing = route.expenseId ? event.expenses.find((e) => e.id === route.expenseId) : undefined;
    // odkaz na už smazanou útratu (typicky tlačítko Zpět po smazání) nesmí otevřít prázdný formulář
    if (route.expenseId && !existing) {
      location.replace(`#/e/${event.id}/utraty`);
      return null;
    }
    return (
      <ExpenseForm
        key={route.expenseId ?? 'new'}
        event={event}
        settings={state.settings}
        existing={existing}
        onChanged={refresh}
        onDone={async () => {
          await refresh();
          location.hash = `#/e/${event.id}/utraty`;
        }}
      />
    );
  }

  if (route.name === 'scan') {
    return (
      <ReceiptScan
        event={event}
        settings={state.settings}
        ocrConfigured={me.ocrConfigured}
        onDone={async () => {
          await refresh();
          location.hash = `#/e/${event.id}/utraty`;
        }}
      />
    );
  }

  return (
    <EventDetail
      event={event}
      state={state}
      tab={route.tab}
      onChanged={refresh}
      ocrConfigured={me.ocrConfigured}
      accountPersonId={me.person?.id}
    />
  );
}

function Login({ onLogin }: { onLogin: (password: string) => void }) {
  const [password, setPassword] = useState('');
  return (
    <div className="content" style={{ marginTop: 100 }}>
      <div className="empty" style={{ padding: '0 0 12px' }}>
        <span className="big">🔒</span>
        Splitka je zamčená heslem.
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onLogin(password);
        }}
        style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
      >
        <input
          className="input"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Heslo"
          autoFocus
        />
        <button className="btn btn--block" type="submit">
          Odemknout
        </button>
      </form>
    </div>
  );
}
