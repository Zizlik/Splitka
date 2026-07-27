import { useEffect, useMemo, useRef, useState } from 'react';
import type { Category, Event, Expense, ReceiptItem, Settings, SplitType } from '../types';
import { CATEGORIES } from '../types';
import { api, type ActivityEntry } from '../api';
import { computeShares } from '../lib/money';
import { formatMoney, minorToInput, parseAmount, todayIso } from '../lib/format';
import { CURRENCY_LIST, CURRENCY_SYMBOL, defaultRate, parseRate, rateToInput } from '../lib/rates';
import { resolveMe } from '../lib/whoami';
import { CategoryGlyph, Icon } from '../icons';
import { Avatar, ConfirmSheet, MemberChips, Sheet, useToast } from '../ui';
import { relativeTime } from './Activity';

const SPLIT_LABELS: { key: SplitType; label: string }[] = [
  { key: 'equal', label: 'Rovným dílem' },
  { key: 'percent', label: 'Procenta' },
  { key: 'weights', label: 'Podíly' },
  { key: 'exact', label: 'Přesně' },
  { key: 'items', label: 'Položky' },
];

export interface ExpenseDraft {
  title?: string;
  amount?: number;
  currency?: string;
  category?: Category;
  date?: string;
  splitType?: SplitType;
  items?: ReceiptItem[];
  receiptImage?: string;
  currencyWarning?: string;
}

interface ItemDraft {
  id: string;
  name: string;
  quantity: number;
  priceInput: string;
  memberIds: string[];
}

let itemCounter = 0;
function newItemId() {
  return `it_${Date.now()}_${itemCounter++}`;
}

export function ExpenseForm({
  event,
  settings,
  existing,
  draft,
  onDone,
  onChanged,
}: {
  event: Event;
  settings?: Settings;
  existing?: Expense;
  draft?: ExpenseDraft;
  onDone: () => void;
  /** přenačte stav bez opuštění formuláře – kvůli komentářům */
  onChanged?: () => void;
}) {
  const src = existing ?? null;
  const { notify } = useToast();

  const [title, setTitle] = useState(src?.title ?? draft?.title ?? '');
  const [amountInput, setAmountInput] = useState(
    src ? minorToInput(Math.abs(src.amount)) : draft?.amount !== undefined ? minorToInput(Math.abs(draft.amount)) : '',
  );
  const [category, setCategory] = useState<Category>(src?.category ?? draft?.category ?? 'nakup');
  const [currency, setCurrency] = useState<string>(src?.currency ?? draft?.currency ?? event.currency);
  const [rateInput, setRateInput] = useState<string>(() => {
    if (src?.rate && src.currency && src.currency !== event.currency) return rateToInput(src.rate);
    const initial = src?.currency ?? draft?.currency;
    if (initial && initial !== event.currency) {
      const r = defaultRate(initial, event.currency);
      if (r) return rateToInput(r);
    }
    return '';
  });
  // „kdo platil“ se předvyplní na člověka, kterému telefon patří
  const [payerId, setPayerId] = useState(
    () => src?.payerId ?? (resolveMe(event) || event.members[0]?.id) ?? '',
  );
  const [date, setDate] = useState(src?.date ?? draft?.date ?? todayIso());
  const [splitType, setSplitType] = useState<SplitType>(src?.splitType ?? draft?.splitType ?? 'equal');
  const [participants, setParticipants] = useState<Set<string>>(
    new Set(src?.participants ?? event.members.map((m) => m.id)),
  );
  const [values, setValues] = useState<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    if (src?.splitValues) {
      for (const [id, v] of Object.entries(src.splitValues)) {
        out[id] = src.splitType === 'exact' ? minorToInput(v) : String(v);
      }
    }
    return out;
  });
  const [items, setItems] = useState<ItemDraft[]>(() =>
    (src?.items ?? draft?.items ?? []).map((it) => ({
      id: it.id || newItemId(),
      name: it.quantity > 1 && !/^\d+×/.test(it.name) ? `${it.quantity}× ${it.name}` : it.name,
      quantity: it.quantity,
      priceInput: minorToInput(it.totalPrice),
      memberIds: it.memberIds,
    })),
  );
  const [note, setNote] = useState(src?.note ?? '');
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Refundace = záporná částka (vratná záloha, reklamace). Znaménko drží zvlášť,
  // ať uživatel nemusí psát minus a validace zůstane čitelná.
  const [isRefund, setIsRefund] = useState(() => (src?.amount ?? 0) < 0);
  const rawAmount = parseAmount(amountInput);
  const amount = rawAmount === null ? null : isRefund ? -rawAmount : rawAmount;
  const participantList = event.members.filter((m) => participants.has(m.id)).map((m) => m.id);

  const toggleParticipant = (id: string) => {
    const next = new Set(participants);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setParticipants(next);
  };

  const toggleItemMember = (itemId: string, memberId: string) => {
    setItems((prev) =>
      prev.map((it) =>
        it.id === itemId
          ? {
              ...it,
              memberIds: it.memberIds.includes(memberId)
                ? it.memberIds.filter((x) => x !== memberId)
                : [...it.memberIds, memberId],
            }
          : it,
      ),
    );
  };

  const itemsSum = items.reduce((a, it) => a + (parseAmount(it.priceInput) ?? 0), 0);
  const leftover = amount !== null ? amount - itemsSum : null;

  const isForeign = currency !== event.currency;
  const rate = isForeign ? parseRate(rateInput) : 1;
  const converted = amount !== null && rate !== null ? Math.round(amount * rate) : null;

  // --- kurz ČNB k datu útraty ---
  // Předvyplňuje se automaticky; ruční zásah do pole má vždy přednost.
  const [rateEdited, setRateEdited] = useState(() => Boolean(src && src.currency && src.currency !== event.currency));
  const [rateHint, setRateHint] = useState<string | null>(null);
  const rateRequest = useRef(0);

  useEffect(() => {
    if (!isForeign || rateEdited) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    const reqId = ++rateRequest.current;
    api
      .rates(date)
      .then((r) => {
        if (reqId !== rateRequest.current) return;
        const from = r.rates[currency];
        const to = r.rates[event.currency];
        if (!from || !to) return;
        const base = from / to;
        const markup = settings?.rateMarkupPct ?? 0;
        const withMarkup = Math.round(base * (1 + markup / 100) * 10000) / 10000;
        setRateInput(rateToInput(withMarkup));
        if (r.source === 'cnb') {
          const baseStr = rateToInput(Math.round(base * 10000) / 10000);
          setRateHint(
            markup > 0
              ? `Kurz ČNB ${baseStr} + přirážka ${String(markup).replace('.', ',')} % (nastavení)`
              : `Kurz ČNB k ${czDate(r.validFor ?? date)}`,
          );
        } else {
          setRateHint('ČNB je nedostupná – použit záložní kurzovník z nastavení.');
        }
      })
      .catch(() => {});
  }, [isForeign, rateEdited, date, currency, event.currency, settings?.rateMarkupPct]);

  // --- živý náhled: kolik na koho vychází ---
  const preview = useMemo(() => {
    if (amount === null || amount === 0 || participantList.length === 0) return null;
    const e = buildExpensePayload();
    if (!e) return null;
    try {
      return computeShares({ ...e, id: 'preview', createdAt: '' } as Expense);
    } catch {
      return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [amountInput, splitType, participants, values, items, payerId]);

  function buildExpensePayload(): Omit<Expense, 'id' | 'createdAt'> | null {
    if (amount === null) return null;
    const base = {
      title: title.trim(),
      category,
      amount,
      currency,
      rate: rate ?? 1,
      payerId,
      date,
      splitType,
      participants: participantList,
      ...(note.trim() ? { note: note.trim() } : {}),
      ...(src?.receiptImage || draft?.receiptImage
        ? { receiptImage: src?.receiptImage ?? draft?.receiptImage }
        : {}),
    };
    if (splitType === 'percent' || splitType === 'weights') {
      const splitValues: Record<string, number> = {};
      for (const id of participantList) splitValues[id] = parseShare(values[id]);
      return { ...base, splitValues };
    }
    if (splitType === 'exact') {
      const splitValues: Record<string, number> = {};
      for (const id of participantList) {
        splitValues[id] = parseAmount(values[id] ?? '') ?? 0;
      }
      return { ...base, splitValues };
    }
    if (splitType === 'items') {
      const outItems: ReceiptItem[] = [];
      for (const it of items) {
        const price = parseAmount(it.priceInput);
        if (!it.name.trim() || price === null) continue;
        outItems.push({
          id: it.id,
          name: it.name.trim(),
          quantity: it.quantity,
          totalPrice: price,
          memberIds: it.memberIds,
        });
      }
      return { ...base, items: outItems };
    }
    return base;
  }

  /** Stejné parsování jako v payloadu: česká čárka i clamp záporných na 0. */
  const parseShare = (raw: string | undefined): number => {
    const v = parseFloat((raw ?? '').replace(',', '.'));
    return Number.isFinite(v) && v > 0 ? v : 0;
  };
  const percentSum = participantList.reduce((a, id) => a + parseShare(values[id]), 0);
  const exactSum = participantList.reduce((a, id) => a + (parseAmount(values[id] ?? '') ?? 0), 0);

  const validate = (): string | null => {
    if (!title.trim()) return 'Zadej název útraty.';
    if (amount === null || amount === 0) return 'Zadej platnou částku.';
    if (isForeign && rate === null) return `Zadej kurz (1 ${currency} = ? ${event.currency}).`;
    if (!payerId) return 'Vyber, kdo platil.';
    if (participantList.length === 0) return 'Vyber, mezi koho se útrata dělí.';
    if (splitType === 'percent' && Math.abs(percentSum - 100) > 0.01)
      return `Procenta musí dávat 100 (teď ${round2(percentSum)}).`;
    if (splitType === 'weights' && percentSum === 0) return 'Zadej aspoň jeden podíl.';
    if (splitType === 'exact' && exactSum !== amount)
      return `Součet částek (${formatMoney(exactSum, currency)}) nesedí s celkem (${formatMoney(amount, currency)}).`;
    if (splitType === 'items') {
      // položky s chybou by payload tiše zahodil – radši na ně upozorníme
      const broken = items.find((it) => it.name.trim() !== '' && parseAmount(it.priceInput) === null);
      if (broken) return `Položka „${broken.name.trim()}“ má neplatnou cenu (kladné číslo, např. 89,90).`;
      const nameless = items.find((it) => it.name.trim() === '' && it.priceInput.trim() !== '');
      if (nameless) return 'Doplň název u položky s cenou, nebo ji odeber.';
      const valid = items.filter((it) => it.name.trim() && parseAmount(it.priceInput) !== null);
      if (valid.length === 0) return 'Přidej aspoň jednu položku.';
    }
    return null;
  };

  const save = async () => {
    const error = validate();
    if (error) return notify(error, 'error');
    const payload = buildExpensePayload()!;
    setBusy(true);
    try {
      if (src) await api.updateExpense(event.id, src.id, payload);
      else await api.addExpense(event.id, payload);
      onDone();
    } catch (err: any) {
      notify(err.message, 'error');
      setBusy(false);
    }
  };

  return (
    <div className="screen screen--plain">
      <header className="header">
        <button className="icon-btn" aria-label="Zpět" onClick={onDone}>
          ←
        </button>
        <h1>{src ? 'Upravit útratu' : 'Nová útrata'}</h1>
        {src && (
          <button className="icon-btn" aria-label="Smazat útratu" onClick={() => setConfirmDelete(true)}>
            🗑️
          </button>
        )}
      </header>
      <div className="content">
        {draft?.currencyWarning && <div className="hint hint--warn">{draft.currencyWarning}</div>}

        <div className="field">
          <label>Název</label>
          <input
            className="input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Nákup Tesco, nafta, chata…"
          />
        </div>

        <div className="row" style={{ alignItems: 'flex-end' }}>
          <div className="field grow">
            <label>Částka ({CURRENCY_SYMBOL[currency] ?? currency})</label>
            <input
              className="input input--amount"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              inputMode="decimal"
              placeholder="0"
            />
          </div>
          <div className="field" style={{ width: 'min(158px, 46%)' }}>
            <label>Datum</label>
            <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
        </div>

        <div className="field">
          <div className="seg">
            <button type="button" className={!isRefund ? 'on' : ''} onClick={() => setIsRefund(false)}>
              Útrata
            </button>
            <button type="button" className={isRefund ? 'on' : ''} onClick={() => setIsRefund(true)}>
              Refundace / vratka
            </button>
          </div>
          {isRefund && (
            <div className="hint">
              Peníze se vracejí zpátky – rozpočítají se stejně jako útrata, jen opačně. Hodí se na
              vratnou zálohu za loď nebo vrácené zboží.
            </div>
          )}
        </div>

        <div className="field">
          <label>Měna útraty</label>
          <div className="seg">
            {CURRENCY_LIST.map((c) => (
              <button
                key={c}
                type="button"
                className={currency === c ? 'on' : ''}
                onClick={() => {
                  if (c === currency) return; // ať ťuknutí na aktivní měnu nepřepíše ručně zadaný kurz
                  setCurrency(c);
                  setRateEdited(false); // nová měna -> znovu natáhnout ČNB kurz
                  setRateHint(null);
                  if (c !== event.currency) {
                    const r = defaultRate(c, event.currency);
                    setRateInput(r ? rateToInput(r) : '');
                  }
                }}
              >
                {c}
              </button>
            ))}
          </div>
        </div>

        {isForeign && (
          <div className="field">
            <label>
              Kurz (1 {currency} = ? {event.currency})
            </label>
            <div className="row">
              <input
                className="input grow"
                value={rateInput}
                onChange={(e) => {
                  setRateInput(e.target.value);
                  setRateEdited(true);
                  setRateHint(null);
                }}
                inputMode="decimal"
                placeholder={`např. ${rateToInput(defaultRate(currency, event.currency) ?? 1)}`}
              />
              {rateEdited && (
                <button
                  type="button"
                  className="btn btn--soft btn--sm"
                  title="Vrátit kurz ČNB k datu útraty"
                  onClick={() => {
                    setRateEdited(false);
                    setRateHint(null);
                  }}
                >
                  ↻ ČNB
                </button>
              )}
            </div>
            {rateHint && <div className="hint">{rateHint}</div>}
            {converted !== null && amount !== null && amount !== 0 ? (
              <div className="hint">
                ≈ {formatMoney(converted, event.currency)} – v této měně se počítá bilance a vyrovnání
              </div>
            ) : (
              <div className="hint hint--warn">Bez kurzu nejde útratu v cizí měně započítat do bilance.</div>
            )}
          </div>
        )}

        <div className="field">
          <label>Kategorie</label>
          <div className="chips">
            {CATEGORIES.map((c) => (
              <button
                key={c.key}
                type="button"
                className={`chip chip--sm ${category === c.key ? 'chip--on' : ''}`}
                onClick={() => setCategory(c.key)}
              >
                <CategoryGlyph category={c.key} size={16} /> {c.label}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <label>Kdo platil</label>
          <MemberChips
            members={event.members}
            selected={new Set([payerId])}
            onToggle={(id) => setPayerId(id)}
          />
        </div>

        <div className="field">
          <label>Jak rozdělit</label>
          <div className="seg">
            {SPLIT_LABELS.map((s) => (
              <button
                key={s.key}
                type="button"
                className={splitType === s.key ? 'on' : ''}
                onClick={() => setSplitType(s.key)}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <label>{splitType === 'items' ? 'Účastníci (dělí se o nepřiřazené položky a zbytek)' : 'Mezi koho'}</label>
          <MemberChips members={event.members} selected={participants} onToggle={toggleParticipant} />
        </div>

        {(splitType === 'percent' || splitType === 'weights' || splitType === 'exact') && (
          <div className="card">
            {event.members
              .filter((m) => participants.has(m.id))
              .map((m) => (
                <div className="row" key={m.id} style={{ padding: '6px 0' }}>
                  <Avatar member={m} size="sm" />
                  <span className="grow" style={{ fontSize: 14.5, fontWeight: 600 }}>
                    {m.name}
                  </span>
                  <input
                    className="input"
                    style={{ width: 'min(110px, 34%)', textAlign: 'right', minHeight: 40 }}
                    value={values[m.id] ?? ''}
                    onChange={(e) => setValues({ ...values, [m.id]: e.target.value })}
                    inputMode="decimal"
                    placeholder={splitType === 'percent' ? '%' : splitType === 'weights' ? 'podíl' : '0'}
                  />
                </div>
              ))}
            {splitType === 'percent' && (
              <div className={`hint ${Math.abs(percentSum - 100) > 0.01 ? 'hint--error' : ''}`}>
                Součet: {round2(percentSum)} %
              </div>
            )}
            {splitType === 'exact' && amount !== null && (
              <div className={`hint ${exactSum !== amount ? 'hint--error' : ''}`}>
                Rozděleno {formatMoney(exactSum, currency)} z {formatMoney(amount, currency)}
                {exactSum !== amount && ` · zbývá ${formatMoney(amount - exactSum, currency)}`}
              </div>
            )}
          </div>
        )}

        {splitType === 'items' && (
          <ItemsEditor
            event={event}
            currency={currency}
            items={items}
            setItems={setItems}
            toggleItemMember={toggleItemMember}
            leftover={leftover}
          />
        )}

        {preview && (
          <>
            <div className="section-label">Na koho kolik vychází</div>
            <div className="card">
              {event.members
                .filter((m) => (preview.get(m.id) ?? 0) !== 0)
                .map((m) => (
                  <div className="row" key={m.id} style={{ padding: '5px 0' }}>
                    <Avatar member={m} size="sm" />
                    <span className="grow" style={{ fontSize: 14.5 }}>
                      {m.name}
                    </span>
                    <span className="amount" style={{ fontSize: 14.5 }}>
                      {formatMoney(preview.get(m.id) ?? 0, currency)}
                    </span>
                  </div>
                ))}
            </div>
          </>
        )}

        <div className="field">
          <label>Poznámka</label>
          <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="nepovinné" />
        </div>

        {/* Komentáře jdou na server rovnou, netýkají se ukládání formuláře. */}
        {src && onChanged && <Comments event={event} expense={src} onChanged={onChanged} />}
        {src && <ExpenseHistory event={event} expense={src} />}
      </div>

      {/* Ukládání drží dole na obrazovce – ne každý doscrolluje na konec formuláře. */}
      <div className="form-bar">
        <button className="btn btn--block" disabled={busy} onClick={save}>
          {src ? 'Uložit změny' : 'Přidat útratu'}
        </button>
      </div>

      {confirmDelete && src && (
        <ConfirmSheet
          title="Smazat útratu?"
          text={`Útrata „${src.title}“ (${formatMoney(src.amount, src.currency ?? event.currency)}) se smaže.`}
          confirmLabel="Smazat"
          onClose={() => setConfirmDelete(false)}
          onConfirm={async () => {
            try {
              await api.deleteExpense(event.id, src.id);
              onDone();
            } catch (err: any) {
              notify(err.message, 'error');
            }
          }}
        />
      )}
    </div>
  );
}

function ItemsEditor({
  event,
  currency,
  items,
  setItems,
  toggleItemMember,
  leftover,
}: {
  event: Event;
  currency: string;
  items: ItemDraft[];
  setItems: React.Dispatch<React.SetStateAction<ItemDraft[]>>;
  toggleItemMember: (itemId: string, memberId: string) => void;
  leftover: number | null;
}) {
  const allIds = event.members.map((m) => m.id);
  const unassigned = items.filter((it) => it.memberIds.length === 0).length;

  return (
    <div className="card">
      <div className="row" style={{ marginBottom: 6 }}>
        <span className="grow" style={{ fontWeight: 700, fontSize: 14.5 }}>
          Položky účtenky
        </span>
        <button
          className="btn btn--soft btn--sm"
          type="button"
          onClick={() => setItems((prev) => prev.map((it) => ({ ...it, memberIds: [...allIds] })))}
        >
          Vše všem
        </button>
      </div>
      <div className="hint" style={{ marginBottom: 4 }}>
        Ťukni na avatary u položky – vybraní se o ni dělí. Bez výběru se položka dělí mezi všechny
        účastníky.
      </div>
      {items.map((it) => (
        <div className="item-row" key={it.id}>
          <div className="inputs">
            <input
              className="input name"
              style={{ minHeight: 40 }}
              value={it.name}
              onChange={(e) =>
                setItems((prev) => prev.map((x) => (x.id === it.id ? { ...x, name: e.target.value } : x)))
              }
              placeholder="Položka"
            />
            <input
              className="input price"
              style={{ minHeight: 40 }}
              value={it.priceInput}
              onChange={(e) =>
                setItems((prev) => prev.map((x) => (x.id === it.id ? { ...x, priceInput: e.target.value } : x)))
              }
              inputMode="decimal"
              placeholder="cena"
            />
            <button
              className="icon-btn"
              style={{ width: 34, height: 40 }}
              aria-label="Odebrat položku"
              type="button"
              onClick={() => setItems((prev) => prev.filter((x) => x.id !== it.id))}
            >
              ✕
            </button>
          </div>
          <div className="chips">
            {event.members.map((m) => (
              <button
                key={m.id}
                type="button"
                className={`avatar-toggle ${it.memberIds.includes(m.id) ? 'avatar-toggle--on' : ''}`}
                onClick={() => toggleItemMember(it.id, m.id)}
                aria-label={`${m.name}: ${it.memberIds.includes(m.id) ? 'odebrat' : 'přidat'}`}
              >
                <Avatar member={m} />
              </button>
            ))}
          </div>
        </div>
      ))}
      <button
        className="btn btn--ghost btn--sm"
        type="button"
        style={{ marginTop: 8 }}
        onClick={() =>
          setItems((prev) => [
            ...prev,
            { id: `new_${Date.now()}_${prev.length}`, name: '', quantity: 1, priceInput: '', memberIds: [] },
          ])
        }
      >
        + Přidat položku
      </button>
      {unassigned > 0 && (
        <div className="hint" style={{ marginTop: 8 }}>
          {unassigned}× položka bez výběru → dělí se mezi všechny účastníky.
        </div>
      )}
      {leftover !== null && leftover !== 0 && (
        <div className="hint hint--warn" style={{ marginTop: 8 }}>
          {leftover > 0
            ? `Součet položek je o ${formatMoney(leftover, currency)} nižší než celková částka – rozdíl (zaokrouhlení, záloha…) se rozdělí mezi všechny účastníky.`
            : `Součet položek je o ${formatMoney(-leftover, currency)} vyšší než celková částka – rozdíl (sleva…) se odečte všem účastníkům rovným dílem.`}
        </div>
      )}
    </div>
  );
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function czDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return y && m && d ? `${d}. ${m}. ${y}` : iso;
}

/**
 * Diskuze pod útratou. Doplňuje historii změn o „proč“ – ta říká co se změnilo,
 * komentář řekne důvod. Píše se hned, netýká se ukládání formuláře.
 */
export function Comments({
  event,
  expense,
  onChanged,
}: {
  event: Event;
  expense: Expense;
  onChanged: () => void;
}) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const { notify } = useToast();
  const list = expense.comments ?? [];

  const send = async () => {
    const value = text.trim();
    if (!value) return;
    setBusy(true);
    try {
      await api.addComment(event.id, expense.id, value);
      setText('');
      onChanged();
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card">
      <div className="section-label" style={{ margin: '0 0 10px' }}>
        Komentáře{list.length > 0 ? ` (${list.length})` : ''}
      </div>
      <div className="comments">
        {list.length === 0 && (
          <div className="hint">Zatím nic. Napiš sem třeba, proč se útrata upravila.</div>
        )}
        {list.map((c) => (
          <div className="comment" key={c.id}>
            <Avatar member={{ id: c.authorPersonId ?? c.authorName, name: c.authorName, color: '#0e7490' }} size="sm" />
            <div className="comment-body">
              <div className="comment-head">
                <span className="comment-author">{c.authorName}</span>
                <span className="comment-time">{relativeTime(c.createdAt)}</span>
              </div>
              <div className="comment-text">{c.text}</div>
            </div>
            <button
              className="icon-btn"
              aria-label="Smazat komentář"
              onClick={async () => {
                try {
                  await api.deleteComment(event.id, expense.id, c.id);
                  onChanged();
                } catch (err: any) {
                  notify(err.message, 'error');
                }
              }}
            >
              <Icon name="close" size={14} />
            </button>
          </div>
        ))}
      </div>
      <div className="row" style={{ marginTop: 11 }}>
        <input
          className="input grow"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Napsat komentář…"
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
        />
        <button className="btn btn--sm" disabled={busy || !text.trim()} onClick={send}>
          Odeslat
        </button>
      </div>
    </div>
  );
}

/**
 * Historie právě téhle útraty – kdo ji přidal, kdo ji kdy upravil a co konkrétně
 * změnil. Doplňuje komentáře: ty říkají „proč“, tohle „co“.
 */
export function ExpenseHistory({ event, expense }: { event: Event; expense: Expense }) {
  const [entries, setEntries] = useState<ActivityEntry[] | null>(null);

  useEffect(() => {
    let alive = true;
    api
      .activity(event.id, expense.id)
      .then((r) => alive && setEntries(r.entries))
      .catch(() => alive && setEntries([]));
    return () => {
      alive = false;
    };
  }, [event.id, expense.id]);

  if (entries === null) return null;
  if (entries.length === 0) return null;

  const LABELS: Record<string, string> = {
    'expense.add': 'přidal(a)',
    'expense.edit': 'upravil(a)',
    'comment.add': 'okomentoval(a)',
  };

  return (
    <div className="card">
      <div className="section-label" style={{ margin: '0 0 10px' }}>
        Historie útraty
      </div>
      <div className="comments">
        {entries.map((e) => (
          <div className="act" key={e.id} style={{ gap: 5 }}>
            <div className="act-line">
              <b>{e.actorName}</b> {LABELS[e.action] ?? e.action}{' '}
              <span className="comment-time">· {relativeTime(e.ts)}</span>
            </div>
            {e.changes && e.changes.length > 0 && (
              <div className="act-changes" style={{ paddingLeft: 0 }}>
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
          </div>
        ))}
      </div>
    </div>
  );
}
