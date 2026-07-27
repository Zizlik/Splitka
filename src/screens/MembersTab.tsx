import { useState } from 'react';
import type { AppState, Event, Member } from '../types';
import { api, ApiError } from '../api';
import { computeBalances } from '../lib/money';
import { formatMoney, MEMBER_COLORS, nextMemberColor } from '../lib/format';
import { accountToIban, formatIban } from '../lib/iban';
import { Avatar, ConfirmSheet, PhotoPicker, Sheet, useToast } from '../ui';
import { Icon } from '../icons';
import { ArtNoPeople } from '../illustrations';

export function MembersTab({
  event,
  state,
  myMemberId,
  onChangeMe,
  onChanged,
}: {
  event: Event;
  state: AppState;
  myMemberId?: string;
  onChangeMe?: () => void;
  onChanged: () => void;
}) {
  const [editing, setEditing] = useState<Member | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const balances = computeBalances(event);
  const meMemberId = myMemberId;

  return (
    <div className="content">
      {event.members.length === 0 && (
        <div className="empty">
          <ArtNoPeople />
          Přidej lidi, kteří na akci byli. Kdo je v adresáři, přibude jedním ťuknutím i s číslem účtu.
        </div>
      )}
      {event.members.map((m) => {
        const bal = balances.get(m.id) ?? 0;
        return (
          <button
            key={m.id}
            className={`card card--tap row ${m.id === meMemberId ? 'card--mine' : ''}`}
            style={{ textAlign: 'left', width: '100%' }}
            onClick={() => setEditing(m)}
          >
            <Avatar member={m} />
            <span className="grow">
              <span className="title" style={{ display: 'block' }}>
                {m.name}
                {m.id === meMemberId && <span className="badge-me">TY</span>}
              </span>
              <span className="meta">
                {m.bankAccount ? m.bankAccount : 'bez čísla účtu'}
                {m.personId ? ' · v adresáři' : ''}
              </span>
            </span>
            <span className={`amount ${bal > 0 ? 'amount--pos' : bal < 0 ? 'amount--neg' : ''}`}>
              {bal > 0 ? '+' : ''}
              {formatMoney(bal, event.currency)}
            </span>
          </button>
        );
      })}
      <button className="btn btn--block" onClick={() => setShowAdd(true)}>
        <Icon name="plus" size={19} /> Přidat člena
      </button>
      {event.members.length > 0 && onChangeMe && (
        <button className="tableview-toggle" onClick={onChangeMe}>
          {meMemberId
            ? `Na tomhle telefonu jsi ${event.members.find((m) => m.id === meMemberId)?.name ?? '?'} · změnit`
            : 'Říct aplikaci, kdo jsem'}
        </button>
      )}

      {showAdd && (
        <AddMemberSheet event={event} state={state} onClose={() => setShowAdd(false)} onChanged={onChanged} />
      )}
      {editing && (
        <MemberSheet
          title="Upravit člena"
          initial={{ name: editing.name, bankAccount: editing.bankAccount ?? '' }}
          submitLabel="Uložit"
          inDirectory={Boolean(editing.personId)}
          member={editing}
          onPhoto={async (photo) => {
            await api.updateMember(event.id, editing.id, { photo: photo ?? '' });
            onChanged();
          }}
          onClose={() => setEditing(null)}
          onSubmit={async (name, bankAccount) => {
            await api.updateMember(event.id, editing.id, { name, bankAccount });
            onChanged();
          }}
          onDelete={async () => {
            await api.deleteMember(event.id, editing.id);
            onChanged();
          }}
        />
      )}
    </div>
  );
}

/** Výběr z adresáře + rychlé založení nového člena. */
function AddMemberSheet({
  event,
  state,
  onClose,
  onChanged,
}: {
  event: Event;
  state: AppState;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [manual, setManual] = useState(false);
  const [busy, setBusy] = useState(false);
  const { notify } = useToast();

  const alreadyIn = new Set(event.members.map((m) => m.personId).filter(Boolean));
  const available = state.people.filter((p) => !alreadyIn.has(p.id));

  const addFromDirectory = async (personId: string) => {
    setBusy(true);
    try {
      await api.addMember(event.id, { personId, color: freeColor(event) });
      onChanged();
      onClose();
    } catch (err: any) {
      notify(err.message, 'error');
      setBusy(false);
    }
  };

  if (manual) {
    return (
      <MemberSheet
        title="Nový člen"
        initial={{ name: '', bankAccount: '' }}
        submitLabel="Přidat"
        offerSaveToDirectory
        onClose={onClose}
        onSubmit={async (name, bankAccount, saveToDirectory) => {
          await api.addMember(event.id, {
            name,
            bankAccount,
            color: freeColor(event),
            saveToDirectory,
          });
          onChanged();
        }}
      />
    );
  }

  return (
    <Sheet title="Přidat člena" onClose={onClose}>
      {available.length > 0 ? (
        <>
          <div className="hint">Z adresáře – přidá se i s uloženým číslem účtu.</div>
          {available.map((p) => (
            <button
              key={p.id}
              className="settings-row"
              style={{ borderRadius: 12 }}
              disabled={busy}
              onClick={() => addFromDirectory(p.id)}
            >
              <Avatar member={p} />
              <span className="grow" style={{ textAlign: 'left' }}>
                <span className="title" style={{ display: 'block' }}>
                  {p.name}
                </span>
                <span className="meta">{p.bankAccount || 'bez čísla účtu'}</span>
              </span>
              <span className="chev">+</span>
            </button>
          ))}
          <div className="divider" />
        </>
      ) : (
        <div className="hint">
          {state.people.length === 0
            ? 'Adresář je zatím prázdný. Když člověka uložíš do adresáře, příště ho jen vybereš.'
            : 'Všichni z adresáře už v téhle akci jsou.'}
        </div>
      )}
      <button className="btn btn--ghost btn--block" onClick={() => setManual(true)}>
        <Icon name="pencil" size={18} /> Zadat nového ručně
      </button>
    </Sheet>
  );
}

/** Barva, kterou v akci ještě nikdo nemá – avatary musí zůstat rozlišitelné. */
function freeColor(event: Event): string {
  const used = new Set(event.members.map((m) => m.color));
  const free = MEMBER_COLORS.find((c) => !used.has(c));
  return free ?? nextMemberColor(event.members.length);
}

function MemberSheet({
  title,
  initial,
  submitLabel,
  inDirectory,
  offerSaveToDirectory,
  member,
  onPhoto,
  onClose,
  onSubmit,
  onDelete,
}: {
  title: string;
  initial: { name: string; bankAccount: string };
  submitLabel: string;
  inDirectory?: boolean;
  offerSaveToDirectory?: boolean;
  /** existující člen – kvůli fotce, u nového ještě není */
  member?: Member;
  onPhoto?: (photo: string | null) => Promise<void>;
  onClose: () => void;
  onSubmit: (name: string, bankAccount: string, saveToDirectory: boolean) => Promise<void>;
  onDelete?: () => Promise<void>;
}) {
  const [name, setName] = useState(initial.name);
  const [account, setAccount] = useState(initial.bankAccount);
  const [saveToDirectory, setSaveToDirectory] = useState(true);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const { notify } = useToast();

  const accountInfo = accountToIban(account);

  const submit = async () => {
    if (!name.trim()) return notify('Zadej jméno.', 'error');
    setBusy(true);
    try {
      await onSubmit(name.trim(), account.trim(), saveToDirectory);
      onClose();
    } catch (err: any) {
      notify(err.message, 'error');
      setBusy(false);
    }
  };

  return (
    <Sheet title={title} onClose={onClose}>
      {member && onPhoto && <PhotoPicker member={member} onChange={onPhoto} />}
      <div className="field">
        <label>Jméno</label>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoFocus placeholder="Anna" />
      </div>
      <div className="field">
        <label>Číslo účtu (pro QR platby)</label>
        <input
          className="input"
          value={account}
          onChange={(e) => setAccount(e.target.value)}
          placeholder="123456789/0800 nebo IBAN"
          inputMode="text"
          autoCapitalize="characters"
        />
        {accountInfo.iban && !accountInfo.warning && (
          <div className="hint">✓ IBAN: {formatIban(accountInfo.iban)}</div>
        )}
        {accountInfo.warning && <div className="hint hint--warn">{accountInfo.warning}</div>}
        {!account.trim() && (
          <div className="hint">Nepovinné. Bez účtu půjde vyrovnání zapsat, ale nevygeneruje se QR platba.</div>
        )}
      </div>

      {offerSaveToDirectory && (
        <label className="hint" style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
          <input
            type="checkbox"
            checked={saveToDirectory}
            onChange={(e) => setSaveToDirectory(e.target.checked)}
            style={{ width: 20, height: 20, flex: 'none', marginTop: 1 }}
          />
          <span>Uložit i do adresáře, ať ho příště jen vyberu.</span>
        </label>
      )}
      {inDirectory && (
        <div className="hint">
          Tenhle člověk je z adresáře. Úprava tady platí jen pro tuhle akci – adresář se nezmění.
        </div>
      )}

      <button className="btn btn--block" disabled={busy} onClick={submit}>
        {submitLabel}
      </button>
      {onDelete && (
        <button className="btn btn--danger btn--block" disabled={busy} onClick={() => setConfirmDelete(true)}>
          Odebrat z akce
        </button>
      )}
      {confirmDelete && onDelete && (
        <ConfirmSheet
          title="Odebrat z akce?"
          text="Odebrat jde jen člen, který nemá žádné útraty. V adresáři zůstane."
          confirmLabel="Odebrat"
          onClose={() => setConfirmDelete(false)}
          onConfirm={async () => {
            try {
              await onDelete();
              onClose();
            } catch (err: any) {
              notify(
                err instanceof ApiError && err.status === 409 ? err.message : err.message ?? 'Smazání selhalo.',
                'error',
              );
            }
          }}
        />
      )}
    </Sheet>
  );
}
