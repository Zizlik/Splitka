import { useMemo, useState } from 'react';
import type { AppState, Currency, Event } from '../types';
import { api } from '../api';
import { computeBalances, eventTotal } from '../lib/money';
import { formatMoney } from '../lib/format';
import { convertBetween } from '../lib/stats';
import { Sheet, useToast } from '../ui';
import { CURRENCY_LIST } from '../lib/rates';
import { eventSubtitle } from './EventDetail';
import { Icon } from '../icons';
import { ArtNoEvents } from '../illustrations';

const EMOJIS = ['🎒', '🛶', '🏔️', '🏖️', '🎿', '🚗', '🏕️', '🍻', '🎉', '🏠', '⚽', '🚴'];

export function EventList({ state, onChanged }: { state: AppState; onChanged: () => void }) {
  const [showNew, setShowNew] = useState(false);
  const [showArchive, setShowArchive] = useState(false);
  const { notify } = useToast();

  const active = state.events.filter((e) => !e.archived);
  const archived = state.events.filter((e) => e.archived);

  // Souhrn „kolik mi dluží“ napříč neuzavřenými akcemi (jen když je nastavené „já“)
  const mySummary = useMemo(() => {
    const meId = state.settings.meId;
    if (!meId) return null;
    const target = state.settings.defaultCurrency;
    let total = 0;
    let count = 0;
    for (const ev of active) {
      const my = ev.members.find((m) => m.personId === meId);
      if (!my) continue;
      const bal = computeBalances(ev).get(my.id) ?? 0;
      if (bal === 0) continue;
      total += convertBetween(bal, ev.currency, target, state.settings.rates);
      count++;
    }
    return count > 0 ? { total, count, currency: target } : null;
  }, [state, active]);

  return (
    <div className="screen screen--plain">
      <header className="header">
        <h1>
          <span className="brand">Splitka</span> <span className="sub">rozpočítej akci</span>
        </h1>
        <button className="icon-btn" aria-label="Nastavení" onClick={() => (location.hash = '#/nastaveni')}>
          <Icon name="gear" size={21} />
        </button>
      </header>
      <div className="content stagger">
        {mySummary && (
          <button
            className="hero card--tap"
            style={{ width: '100%', textAlign: 'left', display: 'block' }}
            onClick={() => (location.hash = '#/nastaveni/statistiky')}
          >
            <div className="hero-label">{mySummary.total >= 0 ? 'Celkem mi dluží' : 'Celkem dlužím'}</div>
            <div className="hero-value">{formatMoney(Math.abs(mySummary.total), mySummary.currency)}</div>
            <div className="hero-sub">
              z {mySummary.count} {plural(mySummary.count, 'akce', 'akcí', 'akcí')} · ťukni pro detail
            </div>
          </button>
        )}

        {active.length === 0 && archived.length === 0 && (
          <div className="empty">
            <ArtNoEvents />
            Zatím tu není žádná akce.
            <br />
            Založ první – třeba „Voda Rakousko“ – a přidej do ní lidi a útraty.
          </div>
        )}
        {active.map((ev) => (
          <EventCard key={ev.id} event={ev} />
        ))}
        <button className="btn btn--block" onClick={() => setShowNew(true)}>
          <Icon name="plus" size={19} /> Nová akce
        </button>

        {archived.length > 0 && (
          <>
            <button className="tableview-toggle" onClick={() => setShowArchive((o) => !o)} aria-expanded={showArchive}>
              {showArchive ? '▾' : '▸'} Archiv ({archived.length})
            </button>
            {showArchive && archived.map((ev) => <EventCard key={ev.id} event={ev} muted />)}
          </>
        )}
      </div>
      {showNew && (
        <NewEventSheet
          defaultCurrency={state.settings.defaultCurrency}
          onClose={() => setShowNew(false)}
          onCreated={(id) => {
            setShowNew(false);
            onChanged();
            notify('Akce založena. Přidej členy 👇');
            location.hash = `#/e/${id}/lide`;
          }}
        />
      )}
    </div>
  );
}

function EventCard({ event, muted }: { event: Event; muted?: boolean }) {
  const subtitle = eventSubtitle(event);
  return (
    <button
      className="card card--tap row"
      style={{ textAlign: 'left', width: '100%', opacity: muted ? 0.65 : 1 }}
      onClick={() => {
        location.hash = `#/e/${event.id}/utraty`;
      }}
    >
      <span className="itile itile--lg" style={{ fontSize: 24 }}>
        {event.emoji}
      </span>
      <span className="grow">
        <span className="title" style={{ display: 'block' }}>
          {event.name}
        </span>
        <span className="meta">
          {subtitle ||
            `${event.members.length} ${plural(event.members.length, 'člen', 'členové', 'členů')} · ${event.expenses.length} ${plural(event.expenses.length, 'útrata', 'útraty', 'útrat')}`}
        </span>
      </span>
      <span className="amount">{formatMoney(eventTotal(event), event.currency)}</span>
    </button>
  );
}

export function plural(n: number, one: string, few: string, many: string): string {
  if (n === 1) return one;
  if (n >= 2 && n <= 4) return few;
  return many;
}

function NewEventSheet({
  defaultCurrency,
  onClose,
  onCreated,
}: {
  defaultCurrency: Currency;
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState('🎒');
  const [currency, setCurrency] = useState<Currency>(defaultCurrency);
  const [place, setPlace] = useState('');
  const [busy, setBusy] = useState(false);
  const { notify } = useToast();

  const submit = async () => {
    if (!name.trim()) return notify('Zadej název akce.', 'error');
    setBusy(true);
    try {
      const ev = await api.createEvent({ name: name.trim(), emoji, currency, place: place.trim() || undefined });
      onCreated(ev.id);
    } catch (err: any) {
      notify(err.message, 'error');
      setBusy(false);
    }
  };

  return (
    <Sheet title="Nová akce" onClose={onClose}>
      <div className="field">
        <label>Název</label>
        <input
          className="input"
          placeholder="Voda Rakousko 2026"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoFocus
        />
      </div>
      <div className="field">
        <label>Ikona</label>
        <div className="chips">
          {EMOJIS.map((e) => (
            <button
              key={e}
              type="button"
              className={`chip ${emoji === e ? 'chip--on' : ''}`}
              style={{ fontSize: 19 }}
              onClick={() => setEmoji(e)}
            >
              {e}
            </button>
          ))}
        </div>
      </div>
      <div className="field">
        <label>Místo</label>
        <input
          className="input"
          value={place}
          onChange={(e) => setPlace(e.target.value)}
          placeholder="nepovinné – Rakousko, Salza"
        />
      </div>
      <div className="field">
        <label>Hlavní měna (bilance a QR platby)</label>
        <div className="seg">
          {CURRENCY_LIST.map((c) => (
            <button key={c} type="button" className={currency === c ? 'on' : ''} onClick={() => setCurrency(c)}>
              {c}
            </button>
          ))}
        </div>
        <div className="hint">
          Měnu si nastavíš u každé útraty či účtenky zvlášť – tahle slouží jen pro celkové vyrovnání.
        </div>
      </div>
      <button className="btn btn--block" disabled={busy} onClick={submit}>
        Založit akci
      </button>
    </Sheet>
  );
}
