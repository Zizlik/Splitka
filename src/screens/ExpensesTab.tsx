import { useMemo, useState } from 'react';
import type { Category, Event, Expense, Member } from '../types';
import { CATEGORIES } from '../types';
import { formatDate, formatMoney } from '../lib/format';
import { convertedAmount, expenseCurrency } from '../lib/money';
import { Avatar, Sheet } from '../ui';
import { CategoryGlyph, CategoryIcon, Icon } from '../icons';
import { ArtNoExpenses, ArtNoPeople } from '../illustrations';

export function ExpensesTab({ event, ocrConfigured }: { event: Event; ocrConfigured: boolean }) {
  const [showAdd, setShowAdd] = useState(false);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<Category | 'vse'>('vse');
  const [person, setPerson] = useState<string>('vse');

  const filtered = useMemo(() => {
    const q = normalize(query.trim());
    return event.expenses.filter((e) => {
      if (category !== 'vse' && e.category !== category) return false;
      if (person !== 'vse' && e.payerId !== person && !e.participants.includes(person)) return false;
      if (!q) return true;
      return normalize(e.title).includes(q) || normalize(e.note ?? '').includes(q);
    });
  }, [event.expenses, query, category, person]);

  const filterActive = query.trim() !== '' || category !== 'vse' || person !== 'vse';

  const byDate = useMemo(() => {
    const groups = new Map<string, Expense[]>();
    const sorted = [...filtered].sort(
      (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt),
    );
    for (const e of sorted) {
      const list = groups.get(e.date) ?? [];
      list.push(e);
      groups.set(e.date, list);
    }
    return [...groups.entries()];
  }, [filtered]);

  const memberName = (id: string) => event.members.find((m) => m.id === id)?.name ?? '?';

  return (
    <div className="content">
      {event.members.length === 0 ? (
        <div className="empty">
          <ArtNoPeople />
          Nejdřív přidej členy akce v záložce <b>Lidé</b>, pak sem zapisuj útraty.
        </div>
      ) : event.expenses.length === 0 ? (
        <div className="empty">
          <ArtNoExpenses />
          Žádné útraty. Přidej první tlačítkem <b>+</b> – ručně, nebo vyfoť účtenku.
        </div>
      ) : (
        <>
          {/* Hledání dává smysl až u delšího seznamu – u pár útrat by jen překáželo. */}
          {event.expenses.length >= 6 && (
            <ExpenseFilter
              event={event}
              query={query}
              setQuery={setQuery}
              category={category}
              setCategory={setCategory}
              person={person}
              setPerson={setPerson}
            />
          )}
          {filterActive && (
            <div className="hint">
              {filtered.length === 0
                ? 'Nic neodpovídá – zkus jiné hledání nebo zruš filtr.'
                : `Zobrazeno ${filtered.length} z ${event.expenses.length} útrat · ${formatMoney(
                    filtered.reduce((a, e) => a + convertedAmount(e, event.currency), 0),
                    event.currency,
                  )}`}
            </div>
          )}
        </>
      )}
      {event.expenses.length > 0 && event.members.length > 0 && (
        byDate.map(([date, list]) => (
          <div key={date}>
            <div className="section-label">{formatDate(date)}</div>
            {list.map((e) => (
              <button
                key={e.id}
                className="card card--tap row"
                style={{ textAlign: 'left', width: '100%', marginTop: 8 }}
                onClick={() => (location.hash = `#/e/${event.id}/vydaj/${e.id}`)}
              >
                <CategoryIcon category={e.category} />
                <span className="grow">
                  <span className="title" style={{ display: 'block' }}>
                    {e.title}
                  </span>
                  <span className="meta">
                    zaplatil(a) {memberName(e.payerId)}
                    {e.receiptImage ? ' · s účtenkou' : ''}
                  </span>
                  <Participants event={event} expense={e} />
                </span>
                <span style={{ textAlign: 'right' }}>
                  <span className="amount" style={{ display: 'block' }}>
                    {formatMoney(e.amount, expenseCurrency(e, event.currency))}
                  </span>
                  {expenseCurrency(e, event.currency) !== event.currency && (
                    <span className="meta">≈ {formatMoney(convertedAmount(e, event.currency), event.currency)}</span>
                  )}
                </span>
              </button>
            ))}
          </div>
        ))
      )}

      {event.members.length > 0 && (
        <button className="fab" aria-label="Přidat útratu" onClick={() => setShowAdd(true)}>
          <Icon name="plus" />
        </button>
      )}

      {showAdd && (
        <Sheet title="Přidat útratu" onClose={() => setShowAdd(false)}>
          <button
            className="btn btn--block"
            onClick={() => {
              setShowAdd(false);
              location.hash = `#/e/${event.id}/sken`;
            }}
          >
            <Icon name="camera" size={19} /> Vyfotit / nahrát účtenku
          </button>
          {!ocrConfigured && (
            <div className="hint hint--warn">
              Čtení účtenek zatím není nastavené – do souboru <code>.env</code> doplň{' '}
              <code>MISTRAL_API_KEY</code> a restartuj server. Účtenku můžeš i tak nahrát a položky
              zapsat ručně.
            </div>
          )}
          <button
            className="btn btn--ghost btn--block"
            onClick={() => {
              setShowAdd(false);
              location.hash = `#/e/${event.id}/vydaj`;
            }}
          >
            <Icon name="pencil" size={18} /> Zapsat ručně
          </button>
        </Sheet>
      )}
    </div>
  );
}

/**
 * Kdo se na útratě podílí – na první pohled je vidět, kolik lidí ji dělí.
 * Plátce je vždy první, zbytek si drží pořadí z akce.
 */
function Participants({ event, expense }: { event: Event; expense: Expense }) {
  const MAX = 4;
  const ids = expense.participants.length > 0 ? expense.participants : [expense.payerId];
  const ordered = [
    ...ids.filter((id) => id === expense.payerId),
    ...ids.filter((id) => id !== expense.payerId),
  ];
  const members = ordered
    .map((id) => event.members.find((m) => m.id === id))
    .filter((m): m is Member => Boolean(m));
  if (members.length === 0) return null;
  const shown = members.slice(0, MAX);
  const rest = members.length - shown.length;

  return (
    <span className="who-row" aria-label={`Dělí se ${members.length} lidí`}>
      {shown.map((m) => (
        <Avatar key={m.id} member={m} size="sm" />
      ))}
      {rest > 0 && <span className="who-more">+{rest}</span>}
    </span>
  );
}

/** Hledá bez ohledu na diakritiku a velikost písmen – „utrata“ najde „Útratu“. */
function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('cs');
}

/** Hledání a filtr nad seznamem útrat. Filtruje se na klientovi – data máme všechna. */
function ExpenseFilter({
  event,
  query,
  setQuery,
  category,
  setCategory,
  person,
  setPerson,
}: {
  event: Event;
  query: string;
  setQuery: (v: string) => void;
  category: Category | 'vse';
  setCategory: (v: Category | 'vse') => void;
  person: string;
  setPerson: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const active = category !== 'vse' || person !== 'vse';

  return (
    <div className="filter">
      <div className="filter-row">
        <span className="filter-icon">
          <Icon name="search" size={17} />
        </span>
        <input
          className="input filter-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Hledat útratu…"
          inputMode="search"
        />
        {query && (
          <button className="icon-btn" aria-label="Vymazat hledání" onClick={() => setQuery('')}>
            <Icon name="close" size={16} />
          </button>
        )}
        <button
          className={`btn btn--sm ${active || open ? 'btn--soft' : 'btn--ghost'}`}
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
        >
          Filtr{active ? ' •' : ''}
        </button>
      </div>

      {open && (
        <div className="filter-panel">
          <div className="field">
            <label>Kategorie</label>
            <div className="chips">
              <button
                type="button"
                className={`chip chip--sm ${category === 'vse' ? 'chip--on' : ''}`}
                onClick={() => setCategory('vse')}
              >
                Vše
              </button>
              {CATEGORIES.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  className={`chip chip--sm ${category === c.key ? 'chip--on' : ''}`}
                  onClick={() => setCategory(c.key)}
                >
                  <CategoryGlyph category={c.key} size={15} /> {c.label}
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <label>Koho se týká</label>
            <div className="chips">
              <button
                type="button"
                className={`chip chip--sm ${person === 'vse' ? 'chip--on' : ''}`}
                onClick={() => setPerson('vse')}
              >
                Kdokoli
              </button>
              {event.members.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={`chip chip--sm ${person === m.id ? 'chip--on' : ''}`}
                  onClick={() => setPerson(m.id)}
                >
                  <Avatar member={m} size="sm" />
                  {m.name}
                </button>
              ))}
            </div>
          </div>
          {active && (
            <button
              className="btn btn--ghost btn--sm"
              onClick={() => {
                setCategory('vse');
                setPerson('vse');
              }}
            >
              Zrušit filtr
            </button>
          )}
        </div>
      )}
    </div>
  );
}
