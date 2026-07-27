import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import type { AppState, Event, Member, Settlement, Transfer } from '../types';
import { computeBalances, minTransfers } from '../lib/money';
import { formatDate, formatMoney, minorToInput, parseAmount, todayIso } from '../lib/format';
import { accountToIban, formatIban } from '../lib/iban';
import { buildSpd } from '../lib/qrplatba';
import { api } from '../api';
import { Avatar, ConfirmSheet, Sheet, useToast } from '../ui';
import { BalanceBubbles } from '../charts';
import { Icon } from '../icons';
import { ArtNoPeople, ArtSettled } from '../illustrations';

export function SettlementTab({
  event,
  state,
  myMemberId,
  onChanged,
}: {
  event: Event;
  state?: AppState;
  myMemberId?: string;
  onChanged?: () => void;
}) {
  const [qrTransfer, setQrTransfer] = useState<Transfer | null>(null);
  const [paying, setPaying] = useState<Transfer | null>(null);
  const [undo, setUndo] = useState<Settlement | null>(null);
  const { notify } = useToast();

  const balances = useMemo(() => computeBalances(event), [event]);
  const meMemberId = myMemberId;
  const transfers = useMemo(() => {
    const list = minTransfers(balances);
    if (!meMemberId) return list;
    // moje převody nahoru – kamarád hned vidí, co má poslat
    return [...list].sort(
      (a, b) =>
        Number(b.from === meMemberId || b.to === meMemberId) - Number(a.from === meMemberId || a.to === meMemberId),
    );
  }, [balances, meMemberId]);
  const member = (id: string) => event.members.find((m) => m.id === id);
  const maxAbs = Math.max(1, ...[...balances.values()].map((v) => Math.abs(v)));

  const settled = transfers.length === 0;

  return (
    <div className="content">
      {event.members.length === 0 ? (
        <div className="empty">
          <ArtNoPeople />
          Přidej členy a útraty, tady pak uvidíš, kdo komu kolik pošle.
        </div>
      ) : (
        <>
          <div className="card">
            <BalanceBubbles
              currency={event.currency}
              myId={meMemberId}
              people={event.members.map((m) => ({
                id: m.id,
                name: m.name,
                balance: balances.get(m.id) ?? 0,
              }))}
            />
            {[...balances.values()].every((v) => v === 0) && (
              <div className="hint" style={{ textAlign: 'center' }}>
                {event.expenses.length === 0
                  ? 'Zatím žádné útraty – zapiš první a bilance se tu ukáže.'
                  : 'Nikdo nikomu nic nedluží.'}
              </div>
            )}
          </div>

          <div className="section-label">Bilance</div>
          <div className="card">
            {event.members.map((m) => {
              const bal = balances.get(m.id) ?? 0;
              const pct = Math.round((Math.abs(bal) / maxAbs) * 100);
              return (
                <div className={`bal-row ${m.id === meMemberId ? 'bal-row--mine' : ''}`} key={m.id}>
                  <Avatar member={m} size="sm" />
                  <span style={{ width: 'min(86px, 24%)', fontSize: 14, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {m.name}
                  </span>
                  <span className="bal-bar-wrap">
                    <span
                      className={`bal-bar ${bal >= 0 ? 'bal-bar--pos' : 'bal-bar--neg'}`}
                      style={bal >= 0 ? { left: '50%', width: `${pct / 2}%` } : { right: '50%', width: `${pct / 2}%` }}
                    />
                  </span>
                  <span
                    className={`amount ${bal > 0 ? 'amount--pos' : bal < 0 ? 'amount--neg' : ''}`}
                    style={{ fontSize: 13.5, minWidth: 84, textAlign: 'right' }}
                  >
                    {bal > 0 ? '+' : ''}
                    {formatMoney(bal, event.currency)}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="section-label">Kdo komu pošle</div>
          {settled ? (
            <div className="empty">
              <ArtSettled />
              Všechno je vyrovnané!
            </div>
          ) : (
            transfers.map((t, i) => {
              const from = member(t.from);
              const to = member(t.to);
              if (!from || !to) return null;
              const toAccount = accountToIban(to.bankAccount ?? '');
              const toIban = toAccount.iban;
              const mine = meMemberId !== undefined && (t.from === meMemberId || t.to === meMemberId);
              return (
                <div className={`card row ${mine ? 'card--mine' : ''}`} key={i}>
                  <Avatar member={from} size="sm" />
                  <span className="grow" style={{ fontSize: 14.5 }}>
                    <b>{from.name}</b> → <b>{to.name}</b>
                    <span className="meta" style={{ display: 'block' }}>
                      {toIban
                        ? `${toAccount.warning ? '⚠️ ' : ''}účet: ${to.bankAccount}`
                        : `${to.name} nemá vyplněný účet`}
                    </span>
                  </span>
                  <span className="amount">{formatMoney(t.amount, event.currency)}</span>
                  <button
                    className="btn btn--soft btn--sm"
                    disabled={!toIban}
                    onClick={() => setQrTransfer(t)}
                    title={toIban ? 'Zobrazit QR platbu' : 'Doplň příjemci číslo účtu v záložce Lidé'}
                    aria-label="Zobrazit QR platbu"
                  >
                    <Icon name="qr" size={18} />
                  </button>
                  <button
                    className="btn btn--soft btn--sm"
                    onClick={() => setPaying(t)}
                    title="Zaznamenat, že platba proběhla"
                    aria-label="Označit jako zaplacené"
                  >
                    <Icon name="check" size={18} />
                  </button>
                </div>
              );
            })
          )}
          {!settled && transfers.some((t) => !accountToIban(member(t.to)?.bankAccount ?? '').iban) && (
            <div className="hint">
              💡 QR platba se zobrazí, když má příjemce vyplněné číslo účtu (záložka Lidé).
            </div>
          )}
        </>
      )}

      {(event.settlements ?? []).length > 0 && (
        <>
          <div className="section-label">Zaplacené vyrovnání</div>
          {(event.settlements ?? []).map((s) => {
            const from = member(s.fromId);
            const to = member(s.toId);
            return (
              <div className="card row" key={s.id}>
                {from && <Avatar member={from} size="sm" />}
                <span className="grow" style={{ fontSize: 14 }}>
                  <b>{from?.name ?? '?'}</b> poslal(a) <b>{to?.name ?? '?'}</b>
                  <span className="meta" style={{ display: 'block' }}>
                    {formatDate(s.date)}
                    {s.note ? ` · ${s.note}` : ''}
                  </span>
                </span>
                <span className="amount amount--pos">{formatMoney(s.amount, event.currency)}</span>
                <button
                  className="icon-btn"
                  aria-label="Vzít platbu zpět"
                  title="Vzít zpět – dluh se zase objeví"
                  onClick={() => setUndo(s)}
                >
                  <Icon name="close" size={17} />
                </button>
              </div>
            );
          })}
        </>
      )}

      {qrTransfer && (
        <QrSheet
          event={event}
          transfer={qrTransfer}
          from={member(qrTransfer.from)!}
          to={member(qrTransfer.to)!}
          onClose={() => setQrTransfer(null)}
          onPaid={() => {
            setQrTransfer(null);
            setPaying(qrTransfer);
          }}
        />
      )}

      {paying && (
        <PaySheet
          event={event}
          transfer={paying}
          from={member(paying.from)!}
          to={member(paying.to)!}
          onClose={() => setPaying(null)}
          onDone={onChanged}
        />
      )}

      {undo && (
        <ConfirmSheet
          title="Vzít platbu zpět?"
          text={`Záznam o ${formatMoney(undo.amount, event.currency)} se smaže a dluh se zase objeví ve vyrovnání.`}
          confirmLabel="Vzít zpět"
          onClose={() => setUndo(null)}
          onConfirm={async () => {
            try {
              await api.deleteSettlement(event.id, undo.id);
              onChanged?.();
            } catch (err: any) {
              notify(err.message, 'error');
            }
          }}
        />
      )}
    </div>
  );
}

/** Zápis provedené platby – předvyplněný z navrženého převodu. */
function PaySheet({
  event,
  transfer,
  from,
  to,
  onClose,
  onDone,
}: {
  event: Event;
  transfer: Transfer;
  from: Member;
  to: Member;
  onClose: () => void;
  onDone?: () => void;
}) {
  const [amountInput, setAmountInput] = useState(minorToInput(transfer.amount));
  const [date, setDate] = useState(todayIso());
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const { notify } = useToast();
  const amount = parseAmount(amountInput);
  const partial = amount !== null && amount < transfer.amount;

  return (
    <Sheet title={`Zaplaceno: ${from.name} → ${to.name}`} onClose={onClose}>
      <div className="hint">
        Zapíše se, že platba proběhla. Dluh zmizí z vyrovnání, ale zůstane v historii a dá se vzít zpět.
      </div>
      <div className="field">
        <label>Kolik bylo posláno ({event.currency})</label>
        <input
          className="input input--amount"
          value={amountInput}
          onChange={(e) => setAmountInput(e.target.value)}
          inputMode="decimal"
        />
        {partial && (
          <div className="hint">
            Částečná platba – zbyde ještě {formatMoney(transfer.amount - (amount ?? 0), event.currency)}.
          </div>
        )}
      </div>
      <div className="field">
        <label>Datum</label>
        <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </div>
      <div className="field">
        <label>Poznámka</label>
        <input
          className="input"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="nepovinné – třeba „převodem“ nebo „v hotovosti“"
        />
      </div>
      <button
        className="btn btn--block"
        disabled={busy}
        onClick={async () => {
          if (amount === null || amount <= 0) return notify('Zadej kladnou částku.', 'error');
          setBusy(true);
          try {
            await api.addSettlement(event.id, {
              fromId: transfer.from,
              toId: transfer.to,
              amount,
              date,
              note: note.trim() || undefined,
            });
            onDone?.();
            onClose();
            notify('Platba zaznamenána.');
          } catch (err: any) {
            notify(err.message, 'error');
            setBusy(false);
          }
        }}
      >
        Zaznamenat platbu
      </button>
    </Sheet>
  );
}

function QrSheet({
  event,
  transfer,
  from,
  to,
  onClose,
  onPaid,
}: {
  event: Event;
  transfer: Transfer;
  from: Member;
  to: Member;
  onClose: () => void;
  onPaid?: () => void;
}) {
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const { notify } = useToast();

  const account = accountToIban(to.bankAccount ?? '');
  const iban = account.iban!;
  const spd = buildSpd({
    iban,
    amount: transfer.amount,
    currency: event.currency,
    message: `${from.name} - ${event.name}`.slice(0, 60),
  });

  useEffect(() => {
    let alive = true;
    QRCode.toDataURL(spd, { errorCorrectionLevel: 'M', margin: 2, width: 600 })
      .then((url) => alive && setQrUrl(url))
      .catch(() => alive && notify('QR kód se nepodařilo vygenerovat.', 'error'));
    return () => {
      alive = false;
    };
  }, [spd, notify]);

  return (
    <Sheet title={`QR platba: ${from.name} → ${to.name}`} onClose={onClose}>
      {account.warning && (
        <div className="hint hint--warn">
          ⚠️ {account.warning} Než pošleš peníze, ověř číslo účtu u {to.name}.
        </div>
      )}
      <div className="qr-box">{qrUrl ? <img src={qrUrl} alt="QR platba" /> : <div className="spinner" />}</div>
      <div className="card" style={{ fontSize: 14.5, lineHeight: 1.7 }}>
        <div className="row">
          <span className="grow meta">Částka</span>
          <span className="amount">{formatMoney(transfer.amount, event.currency)}</span>
        </div>
        <div className="row">
          <span className="grow meta">Účet</span>
          <span style={{ fontWeight: 600 }}>{to.bankAccount}</span>
        </div>
        <div className="row">
          <span className="grow meta">IBAN</span>
          <span style={{ fontWeight: 600, fontSize: 12.5 }}>{formatIban(iban)}</span>
        </div>
      </div>
      <div className="hint">
        {from.name} naskenuje kód v bankovní aplikaci (QR platba). Zpráva pro příjemce se předvyplní.
      </div>
      {/* Sdílení pošle platební řetězec do bankovní aplikace nebo do zprávy.
          Přímé napojení na banku (PSD2) by znamenalo registraci u každé banky zvlášť. */}
      <button
        className="btn btn--block"
        onClick={async () => {
          const text = `Platba ${formatMoney(transfer.amount, event.currency)} na účet ${to.bankAccount}\n${spd}`;
          try {
            if (navigator.share) await navigator.share({ title: 'QR platba', text });
            else {
              await navigator.clipboard.writeText(spd);
              notify('Zkopírováno – vlož do bankovní aplikace.');
            }
          } catch {
            /* uživatel sdílení zrušil */
          }
        }}
      >
        <Icon name="upload" size={18} /> Poslat do banky
      </button>
      <button className="btn btn--soft btn--block" onClick={onPaid}>
        <Icon name="check" size={18} /> Už jsem zaplatil(a)
      </button>
      <button
        className="btn btn--ghost btn--block"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(spd);
            notify('Zkopírováno do schránky.');
          } catch {
            notify('Kopírování se nepovedlo.', 'error');
          }
        }}
      >
        Zkopírovat platební řetězec
      </button>
    </Sheet>
  );
}
