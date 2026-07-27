import { useEffect, useState } from 'react';
import type { Event } from '../types';
import { api, type ActivityEntry } from '../api';
import { Icon, type IconName } from '../icons';
import { useToast } from '../ui';

/** Popisky akcí – v žurnálu je uložený jen kód, text patří do UI. */
const ACTIONS: Record<string, { label: string; icon: IconName; tone?: 'add' | 'del' }> = {
  'expense.add': { label: 'přidal(a) útratu', icon: 'plus', tone: 'add' },
  'expense.edit': { label: 'upravil(a) útratu', icon: 'pencil' },
  'expense.delete': { label: 'smazal(a) útratu', icon: 'trash', tone: 'del' },
  'member.add': { label: 'přidal(a) do akce', icon: 'people', tone: 'add' },
  'member.edit': { label: 'upravil(a) člena', icon: 'pencil' },
  'member.remove': { label: 'odebral(a) z akce', icon: 'close', tone: 'del' },
  'event.add': { label: 'založil(a) akci', icon: 'sparkle', tone: 'add' },
  'event.delete': { label: 'smazal(a) akci', icon: 'trash', tone: 'del' },
};

export function Activity({ event, onBack }: { event?: Event; onBack: () => void }) {
  const [entries, setEntries] = useState<ActivityEntry[] | null>(null);
  const { notify } = useToast();

  useEffect(() => {
    let alive = true;
    api
      .activity(event?.id)
      .then((r) => alive && setEntries(r.entries))
      .catch((err) => alive && notify(err.message, 'error'));
    return () => {
      alive = false;
    };
  }, [event?.id, notify]);

  return (
    <div className="screen screen--plain">
      <header className="header header--edge">
        <button className="icon-btn" aria-label="Zpět" onClick={onBack}>
          <Icon name="back" size={21} />
        </button>
        <h1>
          Poslední aktivita
          {event && <span className="sub"> · {event.name}</span>}
        </h1>
      </header>

      <div className="content">
        {entries === null && (
          <div className="row" style={{ justifyContent: 'center', padding: 30 }}>
            <div className="spinner" />
          </div>
        )}
        {entries?.length === 0 && (
          <div className="empty">
            Zatím se nic nezměnilo. Jakmile někdo přidá nebo upraví útratu, objeví se to tady.
          </div>
        )}
        {entries?.map((e) => {
          const meta = ACTIONS[e.action] ?? { label: e.action, icon: 'pencil' as IconName };
          // záznam o útratě je proklik – historie tak není slepá ulička
          const jumpTo = e.eventId && e.expenseId ? `#/e/${e.eventId}/vydaj/${e.expenseId}` : null;
          const Wrapper: 'button' | 'div' = jumpTo ? 'button' : 'div';
          return (
            <Wrapper
              className={`card act ${jumpTo ? 'card--tap' : ''}`}
              key={e.id}
              {...(jumpTo ? { onClick: () => (location.hash = jumpTo), style: { textAlign: 'left', width: '100%' } } : {})}
            >
              <div className="act-head">
                <span className={`act-icon act-icon--${meta.tone ?? 'edit'}`}>
                  <Icon name={meta.icon} size={15} />
                </span>
                <span className="grow">
                  <span className="act-line">
                    <b>{e.actorName}</b> {meta.label} <b>{e.subject}</b>
                  </span>
                  <span className="meta">
                    {relativeTime(e.ts)}
                    {!event && e.eventName ? ` · ${e.eventName}` : ''}
                  </span>
                </span>
              </div>
              {e.changes && e.changes.length > 0 && (
                <div className="act-changes">
                  {e.changes.map((c, i) => (
                    <div className="act-change" key={i}>
                      <span className="act-field">{c.field}</span>
                      <span className="act-from">{c.from || '—'}</span>
                      <span className="act-arrow">→</span>
                      <span className="act-to">{c.to || '—'}</span>
                    </div>
                  ))}
                </div>
              )}
            </Wrapper>
          );
        })}
        {entries && entries.length > 0 && (
          <div className="hint">Historie si pamatuje posledních 500 změn.</div>
        )}
      </div>
    </div>
  );
}

/** „před 5 minutami“ je čitelnější než datum, dokud je to čerstvé. */
export function relativeTime(iso: string): string {
  const then = Date.parse(iso);
  if (!Number.isFinite(then)) return iso;
  const diff = Math.round((Date.now() - then) / 1000);
  if (diff < 60) return 'právě teď';
  if (diff < 3600) return `před ${min(Math.round(diff / 60), 'minutou', 'minutami')}`;
  if (diff < 86400) return `před ${min(Math.round(diff / 3600), 'hodinou', 'hodinami')}`;
  if (diff < 86400 * 7) return `před ${min(Math.round(diff / 86400), 'dnem', 'dny')}`;
  const d = new Date(then);
  return `${d.getDate()}. ${d.getMonth() + 1}. ${d.getFullYear()}`;
}

function min(n: number, one: string, many: string): string {
  return n === 1 ? one : `${n} ${many}`;
}
