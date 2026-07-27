import { useEffect, useState } from 'react';
import type { AppState, Event, Member } from '../types';
import { api } from '../api';
import { eventTotal } from '../lib/money';
import { formatDate, formatMoney } from '../lib/format';
import { rememberMe, resolveMe } from '../lib/whoami';
import { Avatar, ConfirmSheet, Sheet, useToast } from '../ui';
import { Icon, type IconName } from '../icons';
import { ExpensesTab } from './ExpensesTab';
import { MembersTab } from './MembersTab';
import { SettlementTab } from './SettlementTab';
import { StatsTab } from './StatsTab';

export type EventTab = 'utraty' | 'lide' | 'vyrovnani' | 'statistiky';

export function EventDetail({
  event,
  state,
  tab,
  onChanged,
  ocrConfigured,
  accountPersonId,
}: {
  event: Event;
  state: AppState;
  tab: EventTab;
  onChanged: () => void;
  ocrConfigured: boolean;
  /** Person.id přihlášeného účtu – má přednost před volbou uloženou v telefonu. */
  accountPersonId?: string;
}) {
  const [showEdit, setShowEdit] = useState(false);
  // identita TOHOTO telefonu: memberId | '' (jen se dívám) | null (zeptat se)
  const [me, setMe] = useState<string | '' | null>(() => resolveMe(event));

  // po přidání členů se může objevit dřív nerozpoznatelná shoda
  useEffect(() => {
    setMe(resolveMe(event));
  }, [event]);

  // Přihlášený účet je spolehlivější než volba v telefonu – ta je jen pohodlí.
  const fromAccount = accountPersonId
    ? event.members.find((m) => m.personId === accountPersonId)?.id
    : undefined;
  const myMemberId = fromAccount ?? (me || undefined);

  const setTab = (t: EventTab) => {
    location.hash = `#/e/${event.id}/${t}`;
  };

  // na pozvánku přihlášeného kamaráda se ptát nemusíme, víme kdo je
  const askWho = me === null && !fromAccount && event.members.length > 0;

  return (
    <div className="screen">
      <header className="header header--edge">
        <button className="icon-btn" aria-label="Zpět" onClick={() => (location.hash = '#/')}>
          <Icon name="back" size={21} />
        </button>
        <h1>
          {event.emoji} {event.name}
          <span className="sub"> · {formatMoney(eventTotal(event), event.currency)}</span>
        </h1>
        <button className="icon-btn" aria-label="Upravit akci" onClick={() => setShowEdit(true)}>
          <Icon name="pencil" size={20} />
        </button>
      </header>

      {tab === 'utraty' && <ExpensesTab event={event} ocrConfigured={ocrConfigured} />}
      {tab === 'lide' && (
        <MembersTab
          event={event}
          state={state}
          myMemberId={myMemberId}
          onChangeMe={fromAccount ? undefined : () => setMe(null)}
          onChanged={onChanged}
        />
      )}
      {tab === 'vyrovnani' && (
        <SettlementTab event={event} state={state} myMemberId={myMemberId} onChanged={onChanged} />
      )}
      {tab === 'statistiky' && <StatsTab event={event} myMemberId={myMemberId} />}

      <nav className="tabbar">
        <div className="tabbar-inner">
          <TabButton icon="receipt" label="Útraty" active={tab === 'utraty'} onClick={() => setTab('utraty')} />
          <TabButton icon="people" label="Lidé" active={tab === 'lide'} onClick={() => setTab('lide')} />
          <TabButton icon="check" label="Vyrovnání" active={tab === 'vyrovnani'} onClick={() => setTab('vyrovnani')} />
          <TabButton icon="chart" label="Statistiky" active={tab === 'statistiky'} onClick={() => setTab('statistiky')} />
        </div>
      </nav>

      {showEdit && <EventInfoSheet event={event} onClose={() => setShowEdit(false)} onChanged={onChanged} />}
      {askWho && (
        <WhoAmISheet
          event={event}
          onPick={(member) => {
            rememberMe(event, member);
            setMe(member?.id ?? '');
          }}
        />
      )}
    </div>
  );
}

/**
 * Přátelský výběr „kdo jsi“ pro telefon, který akci otevřel poprvé.
 * Nejde zavřít omylem – volba se uloží a příště se už neptáme.
 */
function WhoAmISheet({ event, onPick }: { event: Event; onPick: (member: Member | null) => void }) {
  return (
    <div className="sheet-backdrop">
      <div className="sheet" role="dialog" aria-modal="true" aria-label="Kdo jsi?">
        <div className="sheet-handle" />
        <h2>👋 Ahoj! Kdo z party jsi?</h2>
        <div className="hint">
          Ťukni na svoje jméno – telefon si to zapamatuje a uvidíš svoje útraty i kolik máš poslat.
        </div>
        <div className="chips" style={{ gap: 10 }}>
          {event.members.map((m) => (
            <button key={m.id} type="button" className="chip" style={{ minHeight: 46 }} onClick={() => onPick(m)}>
              <Avatar member={m} size="sm" />
              {m.name}
            </button>
          ))}
        </div>
        <button className="btn btn--ghost btn--block" onClick={() => onPick(null)}>
          Jen se dívám 👀
        </button>
      </div>
    </div>
  );
}

function TabButton({
  icon,
  label,
  active,
  onClick,
}: {
  icon: IconName;
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button className={`tab ${active ? 'tab--active' : ''}`} onClick={onClick} aria-current={active ? 'page' : undefined}>
      <span className="t-icon">
        <Icon name={icon} />
      </span>
      {label}
    </button>
  );
}

const EMOJIS = ['🎒', '🛶', '🏔️', '🏖️', '🎿', '🚗', '🏕️', '🍻', '🎉', '🏠', '⚽', '🚴'];

function EventInfoSheet({
  event,
  onClose,
  onChanged,
}: {
  event: Event;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [name, setName] = useState(event.name);
  const [emoji, setEmoji] = useState(event.emoji);
  const [place, setPlace] = useState(event.place ?? '');
  const [startDate, setStartDate] = useState(event.startDate ?? '');
  const [endDate, setEndDate] = useState(event.endDate ?? '');
  const [note, setNote] = useState(event.note ?? '');
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const { notify } = useToast();

  const save = async () => {
    if (!name.trim()) return notify('Zadej název akce.', 'error');
    if (startDate && endDate && startDate > endDate) {
      return notify('Konec akce nemůže být dřív než začátek.', 'error');
    }
    setBusy(true);
    try {
      await api.updateEvent(event.id, {
        name: name.trim(),
        emoji,
        place: place.trim(),
        startDate,
        endDate,
        note: note.trim(),
      });
      onChanged();
      onClose();
    } catch (err: any) {
      notify(err.message, 'error');
      setBusy(false);
    }
  };

  return (
    <Sheet title="Upravit akci" onClose={onClose}>
      <div className="field">
        <label>Název</label>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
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
          placeholder="Rakousko, Salza"
        />
      </div>
      <div className="row" style={{ alignItems: 'flex-end' }}>
        <div className="field grow">
          <label>Od</label>
          <input className="input" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
        </div>
        <div className="field grow">
          <label>Do</label>
          <input className="input" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
        </div>
      </div>
      <div className="field">
        <label>Poznámka</label>
        <textarea
          className="input"
          rows={3}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Co se dělo, na co nezapomenout…"
          style={{ resize: 'vertical', minHeight: 76 }}
        />
      </div>

      <div className="field">
        <label>Měna akce</label>
        <div className="hint">
          {event.currency}
          {event.expenses.length > 0
            ? ' – měnu už nejde změnit, protože jsou v akci útraty. U jednotlivých útrat si měnu volíš zvlášť.'
            : ' – vyrovnání a QR platby se počítají v ní. U jednotlivých útrat si měnu volíš zvlášť.'}
        </div>
      </div>

      <button className="btn btn--block" disabled={busy} onClick={save}>
        Uložit
      </button>
      <button
        className="btn btn--ghost btn--block"
        onClick={() => {
          onClose();
          location.hash = `#/e/${event.id}/aktivita`;
        }}
      >
        <Icon name="refresh" size={18} /> Historie změn
      </button>
      <button
        className="btn btn--ghost btn--block"
        disabled={busy}
        onClick={async () => {
          try {
            await api.updateEvent(event.id, { archived: !event.archived });
            onChanged();
            onClose();
          } catch (err: any) {
            notify(err.message, 'error');
          }
        }}
      >
        <Icon name="archive" size={18} /> {event.archived ? 'Vrátit z archivu' : 'Uložit do archivu'}
      </button>
      <button className="btn btn--danger btn--block" disabled={busy} onClick={() => setConfirmDelete(true)}>
        Smazat akci
      </button>

      {confirmDelete && (
        <ConfirmSheet
          title="Smazat akci?"
          text={`Akce „${event.name}“ včetně všech útrat a členů se nenávratně smaže.${
            event.expenses.length > 0
              ? ` Přijdeš o ${event.expenses.length} zapsaných útrat. Zvaž místo toho archiv.`
              : ''
          }`}
          confirmLabel="Smazat akci"
          onClose={() => setConfirmDelete(false)}
          onConfirm={async () => {
            try {
              await api.deleteEvent(event.id);
              location.hash = '#/';
              onChanged();
            } catch (err: any) {
              notify(err.message, 'error');
            }
          }}
        />
      )}
    </Sheet>
  );
}

/** Popisek termínu a místa pod názvem akce. */
export function eventSubtitle(event: Event): string {
  const bits: string[] = [];
  if (event.place) bits.push(event.place);
  if (event.startDate && event.endDate) {
    bits.push(
      event.startDate === event.endDate
        ? formatDate(event.startDate)
        : `${formatDate(event.startDate)} – ${formatDate(event.endDate)}`,
    );
  } else if (event.startDate) {
    bits.push(`od ${formatDate(event.startDate)}`);
  }
  return bits.join(' · ');
}
