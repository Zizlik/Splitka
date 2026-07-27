import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import type { AppState, Person } from '../types';
import { api, ApiError, type Me, type StorageInfo } from '../api';
import { computeBalances } from '../lib/money';
import { globalStats } from '../lib/stats';
import { formatMoney, nextMemberColor } from '../lib/format';
import { CURRENCY_LIST } from '../lib/rates';
import { accountToIban, formatIban } from '../lib/iban';
import { applyTheme, Avatar, ConfirmSheet, loadTheme, PhotoPicker, Sheet, useToast, type Theme } from '../ui';
import { BarList, StatTile, TableView } from '../charts';
import { CategoryGlyph, Icon, type IconName } from '../icons';
import { ArtNoPeople, ArtNoStats } from '../illustrations';

type Section = 'home' | 'lide' | 'meny' | 'data' | 'statistiky';

export function Settings({
  state,
  me,
  section,
  onChanged,
}: {
  state: AppState;
  me: Me;
  section: Section;
  onChanged: () => Promise<void> | void;
}) {
  const go = (s: Section) => {
    location.hash = s === 'home' ? '#/nastaveni' : `#/nastaveni/${s}`;
  };
  const back = () => (section === 'home' ? (location.hash = '#/') : go('home'));

  return (
    <div className="screen screen--plain">
      <header className="header header--edge">
        <button className="icon-btn" aria-label="Zpět" onClick={back}>
          <Icon name="back" size={21} />
        </button>
        <h1>{TITLES[section]}</h1>
      </header>
      {section === 'home' && <SettingsHome state={state} me={me} go={go} onChanged={onChanged} />}
      {section === 'lide' && <PeopleDirectory state={state} onChanged={onChanged} />}
      {section === 'meny' && <CurrencySettings state={state} onChanged={onChanged} />}
      {section === 'data' && <DataSettings me={me} onChanged={onChanged} />}
      {section === 'statistiky' && <GlobalStatsScreen state={state} />}
    </div>
  );
}

const TITLES: Record<Section, string> = {
  home: 'Nastavení',
  lide: 'Adresář lidí',
  meny: 'Měny a kurzy',
  data: 'Data a zálohy',
  statistiky: 'Statistiky všech akcí',
};

// ---------------------------------------------------------------- rozcestník

function SettingsHome({
  state,
  me,
  go,
  onChanged,
}: {
  state: AppState;
  me: Me;
  go: (s: Section) => void;
  onChanged: () => Promise<void> | void;
}) {
  const [pickMe, setPickMe] = useState(false);
  const { notify } = useToast();
  const myPerson = state.people.find((p) => p.id === state.settings.meId);

  return (
    <div className="content">
      <div className="section-label">Já</div>
      {me.role === 'member' && me.person ? (
        <div className="settings-group">
          <div className="settings-row">
            <Avatar member={me.person} />
            <span className="grow">
              <span className="title" style={{ display: 'block' }}>
                Přihlášený jako {me.person.name}
              </span>
              <span className="meta">Tenhle telefon si tě pamatuje – nemusíš se nikam hlásit znovu.</span>
            </span>
          </div>
          <button
            className="settings-row"
            onClick={async () => {
              await api.logout();
              location.hash = '#/';
              location.reload();
            }}
          >
            <span className="itile" style={{ color: 'var(--danger)' }}>
              <Icon name="close" />
            </span>
            <span className="grow title">Odhlásit tenhle telefon</span>
          </button>
        </div>
      ) : (
      <div className="settings-group">
        <button className="settings-row" onClick={() => setPickMe(true)}>
          {myPerson ? (
            <Avatar member={myPerson} />
          ) : (
            <span className="itile">
              <Icon name="person" />
            </span>
          )}
          <span className="grow">
            <span className="title" style={{ display: 'block' }}>
              {myPerson ? myPerson.name : 'Kdo jsem já'}
            </span>
            <span className="meta">
              {myPerson ? 'Moje bilance se zvýrazní v akcích i na úvodu' : 'Vyber se z adresáře'}
            </span>
          </span>
          <span className="chev">
            <Icon name="chevron" size={16} />
          </span>
        </button>
      </div>
      )}

      <div className="section-label">Vzhled</div>
      <ThemePicker />

      <div className="section-label">Nastavení</div>
      <div className="settings-group">
        {me.role === 'owner' && (
        <SettingsLink
          icon="people"
          title="Adresář lidí"
          meta={`${state.people.length} ${plural(state.people.length, 'osoba', 'osoby', 'osob')} · přidávej je do akcí jedním ťuknutím`}
          onClick={() => go('lide')}
        />
        )}
        {me.role === 'owner' && (
        <SettingsLink
          icon="currency"
          title="Měny a kurzy"
          meta={`Výchozí ${state.settings.defaultCurrency} · kurz podle ČNB k datu útraty`}
          onClick={() => go('meny')}
        />
        )}
        <SettingsLink
          icon="refresh"
          title="Poslední aktivita"
          meta="Kdo co změnil a kdy"
          onClick={() => (location.hash = '#/aktivita')}
        />
        <SettingsLink
          icon="chart"
          title="Statistiky všech akcí"
          meta="Souhrn napříč akcemi a roky"
          onClick={() => go('statistiky')}
        />
        {me.role === 'owner' && (
          <SettingsLink
            icon="archive"
            title="Data a zálohy"
            meta="Export, import, úklid, smazání"
            onClick={() => go('data')}
          />
        )}
      </div>

      <div className="section-label">Stav aplikace</div>
      <div className="settings-group">
        <div className="settings-row">
          <span className="itile" style={{ color: me.ocrConfigured ? 'var(--pos)' : 'var(--warn-text)' }}>
            <Icon name={me.ocrConfigured ? 'check' : 'camera'} />
          </span>
          <span className="grow">
            <span className="title" style={{ display: 'block' }}>
              Čtení účtenek (Mistral OCR)
            </span>
            <span className="meta">
              {me.ocrConfigured
                ? 'Nastavené – účtenky můžeš skenovat'
                : 'Chybí MISTRAL_API_KEY v souboru .env'}
            </span>
          </span>
        </div>
        <div className="settings-row">
          <span className="itile" style={{ color: me.authRequired ? 'var(--pos)' : 'var(--muted)' }}>
            <Icon name={me.authRequired ? 'lock' : 'unlock'} />
          </span>
          <span className="grow">
            <span className="title" style={{ display: 'block' }}>
              Zámek heslem
            </span>
            <span className="meta">
              {me.authRequired
                ? 'Zapnutý – aplikace se ptá na heslo'
                : 'Vypnutý. Když appku vystavíš na internet, nastav APP_PASSWORD v .env'}
            </span>
          </span>
        </div>
      </div>

      {pickMe && (
        <Sheet title="Kdo jsem já" onClose={() => setPickMe(false)}>
          {state.people.length === 0 && (
            <div className="hint">
              Adresář je zatím prázdný. Přidej lidi v sekci <b>Adresář lidí</b>, pak se tu můžeš vybrat.
            </div>
          )}
          {state.people.map((p) => (
            <button
              key={p.id}
              className="settings-row"
              style={{ borderRadius: 12 }}
              onClick={async () => {
                try {
                  await api.updateSettings({ meId: p.id });
                  await onChanged();
                  setPickMe(false);
                  notify(`Nastaveno: jsi ${p.name}.`);
                } catch (err: any) {
                  notify(err.message, 'error');
                }
              }}
            >
              <Avatar member={p} />
              <span className="grow title">{p.name}</span>
              {state.settings.meId === p.id && <span className="chev">✓</span>}
            </button>
          ))}
          {state.settings.meId && (
            <button
              className="btn btn--ghost btn--block"
              onClick={async () => {
                try {
                  await api.updateSettings({ meId: null });
                  await onChanged();
                  setPickMe(false);
                } catch (err: any) {
                  notify(err.message, 'error');
                }
              }}
            >
              Zrušit volbu
            </button>
          )}
        </Sheet>
      )}
    </div>
  );
}

function SettingsLink({
  icon,
  title,
  meta,
  onClick,
}: {
  icon: IconName;
  title: string;
  meta: string;
  onClick: () => void;
}) {
  return (
    <button className="settings-row" onClick={onClick}>
      <span className="itile" style={{ color: 'var(--accent-text)' }}>
        <Icon name={icon} />
      </span>
      <span className="grow">
        <span className="title" style={{ display: 'block' }}>
          {title}
        </span>
        <span className="meta">{meta}</span>
      </span>
      <span className="chev">
        <Icon name="chevron" size={16} />
      </span>
    </button>
  );
}

/** Světlý / tmavý / podle systému. Ukládá se do telefonu, ne na server. */
function ThemePicker() {
  const [theme, setTheme] = useState<Theme>(() => loadTheme());
  const options: { key: Theme; label: string }[] = [
    { key: 'system', label: 'Podle systému' },
    { key: 'light', label: 'Světlý' },
    { key: 'dark', label: 'Tmavý' },
  ];
  return (
    <div className="seg">
      {options.map((o) => (
        <button
          key={o.key}
          className={theme === o.key ? 'on' : ''}
          onClick={() => {
            setTheme(o.key);
            applyTheme(o.key);
          }}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- adresář

function PeopleDirectory({ state, onChanged }: { state: AppState; onChanged: () => Promise<void> | void }) {
  const [editing, setEditing] = useState<Person | null>(null);
  const [adding, setAdding] = useState(false);
  const [inviting, setInviting] = useState<Person | null>(null);

  const eventsOf = (personId: string) =>
    state.events.filter((ev) => ev.members.some((m) => m.personId === personId));

  return (
    <div className="content">
      {state.people.length === 0 && (
        <div className="empty">
          <ArtNoPeople />
          Adresář je prázdný. Ulož si sem lidi, se kterými jezdíš – při nové akci je pak jen vybereš
          i s číslem účtu.
        </div>
      )}
      {state.people.map((p) => {
        const used = eventsOf(p.id);
        return (
          <div className="card row" key={p.id}>
            <button
              className="row grow"
              style={{ textAlign: 'left', minWidth: 0 }}
              onClick={() => setEditing(p)}
            >
              <Avatar member={p} />
              <span className="grow">
                <span className="title" style={{ display: 'block' }}>
                  {p.name}
                  {state.settings.meId === p.id && <span className="meta"> · to jsem já</span>}
                </span>
                <span className="meta">
                  {p.bankAccount ? p.bankAccount : 'bez čísla účtu'}
                  {used.length > 0 && ` · ${used.length}× v akci`}
                </span>
              </span>
            </button>
            <button
              className="btn btn--soft btn--sm"
              onClick={() => setInviting(p)}
              title={`Pozvat ${p.name} na vlastní účet`}
              aria-label={`Pozvat ${p.name}`}
            >
              <Icon name="qr" size={17} />
            </button>
          </div>
        );
      })}
      <button className="btn btn--block" onClick={() => setAdding(true)}>
        + Přidat osobu
      </button>

      {inviting && (
        <InviteSheet person={inviting} onClose={() => setInviting(null)} />
      )}
      {adding && (
        <PersonSheet
          title="Nová osoba"
          submitLabel="Přidat"
          initial={{ name: '', bankAccount: '', note: '' }}
          onClose={() => setAdding(false)}
          onSubmit={async (data) => {
            await api.addPerson({ ...data, color: nextMemberColor(state.people.length) });
            await onChanged();
          }}
        />
      )}
      {editing && (
        <PersonSheet
          title="Upravit osobu"
          submitLabel="Uložit"
          initial={{
            name: editing.name,
            bankAccount: editing.bankAccount ?? '',
            note: editing.note ?? '',
          }}
          usedInEvents={eventsOf(editing.id).length}
          onClose={() => setEditing(null)}
          onSubmit={async (data, applyToEvents) => {
            await api.updatePerson(editing.id, { ...data, applyToEvents });
            await onChanged();
          }}
          onDelete={async () => {
            await api.deletePerson(editing.id, true);
            await onChanged();
          }}
        />
      )}
    </div>
  );
}

/**
 * Osobní pozvánka. Token se vrací jen jednou – v datech je uložený pouze jeho otisk,
 * takže po zavření sheetu už ho nejde zobrazit, jen vytvořit nový.
 */
function InviteSheet({ person, onClose }: { person: Person; onClose: () => void }) {
  const [link, setLink] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { notify } = useToast();

  const create = async () => {
    setBusy(true);
    try {
      const r = await api.createInvite(person.id);
      // token je ve fragmentu URL – nikdy se neposlá v GET dotazu ani v Refereru
      const url = `${location.origin}${location.pathname}#/pozvanka/${encodeURIComponent(r.token)}`;
      setLink(url);
      setQr(await QRCode.toDataURL(url, { errorCorrectionLevel: 'M', margin: 2, width: 600 }));
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet title={`Pozvat: ${person.name}`} onClose={onClose}>
      {!link ? (
        <>
          <div className="hint">
            {person.name} dostane vlastní přístup – uvidí akce, ve kterých je, svoje útraty a komu
            kolik pošle. Žádná registrace ani heslo: stačí naskenovat QR nebo otevřít odkaz.
          </div>
          <button className="btn btn--block" disabled={busy} onClick={create}>
            {busy ? 'Vytvářím…' : 'Vytvořit pozvánku'}
          </button>
        </>
      ) : (
        <>
          <div className="qr-box">{qr ? <img src={qr} alt="QR pozvánka" /> : <div className="spinner" />}</div>
          <div className="hint">
            Nech kamaráda naskenovat QR fotoaparátem, nebo mu pošli odkaz. Platí 14 dní a dá se
            použít jen jednou – pak si ho telefon zapamatuje.
          </div>
          <div className="hint hint--warn">
            Odkaz uvidíš jen teď. Až sheet zavřeš, už ho nejde zobrazit – stačí ale vytvořit nový.
          </div>
          <button
            className="btn btn--block"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(link);
                notify('Odkaz zkopírován.');
              } catch {
                notify('Kopírování se nepovedlo, označ odkaz ručně.', 'error');
              }
            }}
          >
            Kopírovat odkaz
          </button>
          <input className="input" readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
          <button
            className="btn btn--danger btn--block"
            onClick={async () => {
              try {
                await api.revokeInvite(person.id);
                notify('Pozvánka zrušena.');
                onClose();
              } catch (err: any) {
                notify(err.message, 'error');
              }
            }}
          >
            Zrušit pozvánku
          </button>
        </>
      )}
    </Sheet>
  );
}

function PersonSheet({
  title,
  submitLabel,
  initial,
  usedInEvents = 0,
  onClose,
  onSubmit,
  onDelete,
}: {
  title: string;
  submitLabel: string;
  initial: { name: string; bankAccount: string; note: string };
  usedInEvents?: number;
  onClose: () => void;
  onSubmit: (
    data: { name: string; bankAccount: string; note: string },
    applyToEvents: boolean,
  ) => Promise<void>;
  onDelete?: () => Promise<void>;
}) {
  const [name, setName] = useState(initial.name);
  const [account, setAccount] = useState(initial.bankAccount);
  const [note, setNote] = useState(initial.note);
  const [apply, setApply] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const { notify } = useToast();
  const accountInfo = accountToIban(account);
  const accountChanged = account.trim() !== initial.bankAccount.trim();

  return (
    <Sheet title={title} onClose={onClose}>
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
          autoCapitalize="characters"
        />
        {accountInfo.iban && !accountInfo.warning && (
          <div className="hint">✓ IBAN: {formatIban(accountInfo.iban)}</div>
        )}
        {accountInfo.warning && <div className="hint hint--warn">{accountInfo.warning}</div>}
      </div>
      <div className="field">
        <label>Poznámka</label>
        <input
          className="input"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="nepovinné – třeba „soused, jezdí na vodu“"
        />
      </div>

      {usedInEvents > 0 && (name !== initial.name || accountChanged) && (
        <label className="hint" style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
          <input
            type="checkbox"
            checked={apply}
            onChange={(e) => setApply(e.target.checked)}
            style={{ width: 20, height: 20, flex: 'none', marginTop: 1 }}
          />
          <span>
            Přepsat i v {usedInEvents} už založených {plural(usedInEvents, 'akci', 'akcích', 'akcích')}.
            Bez zaškrtnutí zůstanou staré akce beze změny – to je bezpečnější, pokud už podle nich
            někdo platil.
          </span>
        </label>
      )}

      <button
        className="btn btn--block"
        disabled={busy}
        onClick={async () => {
          if (!name.trim()) return notify('Zadej jméno.', 'error');
          setBusy(true);
          try {
            await onSubmit({ name: name.trim(), bankAccount: account.trim(), note: note.trim() }, apply);
            onClose();
          } catch (err: any) {
            notify(err.message, 'error');
            setBusy(false);
          }
        }}
      >
        {submitLabel}
      </button>
      {onDelete && (
        <button className="btn btn--danger btn--block" disabled={busy} onClick={() => setConfirmDelete(true)}>
          Smazat z adresáře
        </button>
      )}
      {confirmDelete && onDelete && (
        <ConfirmSheet
          title="Smazat z adresáře?"
          text={
            usedInEvents > 0
              ? `Osoba je v ${usedInEvents} ${plural(usedInEvents, 'akci', 'akcích', 'akcích')}. Ty zůstanou beze změny včetně útrat a účtu – zmizí jen z adresáře.`
              : 'Osoba zmizí z adresáře.'
          }
          confirmLabel="Smazat"
          onClose={() => setConfirmDelete(false)}
          onConfirm={async () => {
            try {
              await onDelete();
              onClose();
            } catch (err: any) {
              notify(err.message, 'error');
            }
          }}
        />
      )}
    </Sheet>
  );
}

// ---------------------------------------------------------------- měny

function CurrencySettings({ state, onChanged }: { state: AppState; onChanged: () => Promise<void> | void }) {
  const [rates, setRates] = useState<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    for (const c of CURRENCY_LIST) out[c] = String(state.settings.rates[c] ?? 1).replace('.', ',');
    return out;
  });
  const [markup, setMarkup] = useState(String(state.settings.rateMarkupPct ?? 0).replace('.', ','));
  const [busy, setBusy] = useState(false);
  const { notify } = useToast();

  return (
    <div className="content">
      <div className="card">
        <div className="section-label" style={{ margin: '0 0 8px' }}>
          Kurz u útraty v cizí měně
        </div>
        <div className="hint" style={{ marginBottom: 10 }}>
          Kurz se předvyplňuje automaticky podle <b>denního lístku ČNB k datu útraty</b>. Banky si za
          směnu berou poplatek – když chceš, přičte se k ČNB kurzu přirážka. Kurz jde u útraty vždy
          ručně přepsat.
        </div>
        <div className="rate-row">
          <span className="code" style={{ width: 'auto', flex: 1 }}>
            Přirážka k ČNB kurzu
          </span>
          <input
            className="input"
            style={{ width: 90, flex: 'none' }}
            value={markup}
            onChange={(e) => setMarkup(e.target.value)}
            inputMode="decimal"
          />
          <span className="meta">%</span>
        </div>
        <button
          className="btn btn--block"
          disabled={busy}
          style={{ marginTop: 8 }}
          onClick={async () => {
            const v = parseFloat(markup.replace(',', '.'));
            if (!Number.isFinite(v) || v < 0 || v > 20) return notify('Přirážka musí být 0–20 %.', 'error');
            setBusy(true);
            try {
              await api.updateSettings({ rateMarkupPct: v });
              await onChanged();
              notify('Přirážka uložena.');
            } catch (err: any) {
              notify(err.message, 'error');
            } finally {
              setBusy(false);
            }
          }}
        >
          Uložit přirážku
        </button>
      </div>

      <div className="field">
        <label>Výchozí měna nových akcí</label>
        <div className="seg">
          {CURRENCY_LIST.map((c) => (
            <button
              key={c}
              className={state.settings.defaultCurrency === c ? 'on' : ''}
              onClick={async () => {
                try {
                  await api.updateSettings({ defaultCurrency: c });
                  await onChanged();
                } catch (err: any) {
                  notify(err.message, 'error');
                }
              }}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      <div className="section-label">Záložní kurzovník</div>
      <div className="card">
        <div className="hint" style={{ marginBottom: 8 }}>
          Kolik korun stojí 1 jednotka měny. Použije se, když je ČNB nedostupná (offline), a pro
          přepočet souhrnných statistik napříč akcemi.
        </div>
        {CURRENCY_LIST.filter((c) => c !== 'CZK').map((c) => (
          <div className="rate-row" key={c}>
            <span className="code">{c}</span>
            <input
              className="input"
              value={rates[c] ?? ''}
              onChange={(e) => setRates({ ...rates, [c]: e.target.value })}
              inputMode="decimal"
            />
            <span className="meta">Kč</span>
          </div>
        ))}
        <button
          className="btn btn--block"
          disabled={busy}
          style={{ marginTop: 10 }}
          onClick={async () => {
            const parsed: Record<string, number> = {};
            for (const c of CURRENCY_LIST) {
              if (c === 'CZK') continue;
              const v = parseFloat((rates[c] ?? '').replace(',', '.'));
              if (!Number.isFinite(v) || v <= 0) return notify(`Neplatný kurz u ${c}.`, 'error');
              parsed[c] = v;
            }
            setBusy(true);
            try {
              await api.updateSettings({ rates: parsed });
              await onChanged();
              notify('Kurzy uloženy.');
            } catch (err: any) {
              notify(err.message, 'error');
            } finally {
              setBusy(false);
            }
          }}
        >
          Uložit kurzy
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- data

function DataSettings({ me, onChanged }: { me: Me; onChanged: () => Promise<void> | void }) {
  const [info, setInfo] = useState<StorageInfo | null>(null);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [busy, setBusy] = useState(false);
  const { notify } = useToast();

  const reloadInfo = async () => {
    try {
      setInfo(await api.storage());
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };
  useEffect(() => {
    reloadInfo();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const importFile = async (file: File | undefined, input: HTMLInputElement) => {
    input.value = '';
    if (!file) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(await file.text());
    } catch {
      return notify('Soubor není platný JSON.', 'error');
    }
    setBusy(true);
    try {
      const r = await api.importData(parsed);
      await onChanged();
      await reloadInfo();
      notify(`Načteno: ${r.events} akcí, ${r.people} osob.`);
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="content">
      <div className="stat-grid">
        <StatTile label="Akce" value={String(info?.events ?? '–')} sub={`${info?.expenses ?? 0} útrat`} />
        <StatTile label="Lidé v adresáři" value={String(info?.people ?? '–')} />
        <StatTile label="Data" value={info ? formatBytes(info.dataBytes) : '–'} sub="data.json" />
        <StatTile
          label="Fotky účtenek"
          value={info ? formatBytes(info.uploadsBytes) : '–'}
          sub={info && info.orphanCount > 0 ? `${info.orphanCount} nepoužitých` : 'vše se používá'}
        />
      </div>

      <div className="section-label">Záloha</div>
      <div className="settings-group">
        <a className="settings-row" href="/api/export" download style={{ textDecoration: 'none', color: 'inherit' }}>
          <span className="itile" style={{ color: 'var(--accent-text)' }}>
            <Icon name="download" />
          </span>
          <span className="grow">
            <span className="title" style={{ display: 'block' }}>
              Stáhnout zálohu
            </span>
            <span className="meta">Celá data jako JSON soubor</span>
          </span>
          <span className="chev">
            <Icon name="chevron" size={16} />
          </span>
        </a>
        <label className="settings-row" style={{ cursor: 'pointer' }}>
          <span className="itile" style={{ color: 'var(--accent-text)' }}>
            <Icon name="upload" />
          </span>
          <span className="grow">
            <span className="title" style={{ display: 'block' }}>
              Načíst ze zálohy
            </span>
            <span className="meta">Přepíše současná data (původní se odloží stranou)</span>
          </span>
          <input
            type="file"
            accept="application/json,.json"
            style={{ display: 'none' }}
            disabled={busy}
            onChange={(e) => importFile(e.target.files?.[0], e.target)}
          />
          <span className="chev">
            <Icon name="chevron" size={16} />
          </span>
        </label>
      </div>

      <div className="section-label">Úklid</div>
      <div className="settings-group">
        <button
          className="settings-row"
          disabled={busy || !info || info.orphanCount === 0}
          onClick={async () => {
            setBusy(true);
            try {
              const r = await api.cleanupUploads();
              await reloadInfo();
              notify(r.removed > 0 ? `Smazáno ${r.removed} nepoužitých fotek.` : 'Nebylo co mazat.');
            } catch (err: any) {
              notify(err.message, 'error');
            } finally {
              setBusy(false);
            }
          }}
        >
          <span className="itile" style={{ color: 'var(--accent-text)' }}>
            <Icon name="broom" />
          </span>
          <span className="grow">
            <span className="title" style={{ display: 'block' }}>
              Smazat nepoužité fotky účtenek
            </span>
            <span className="meta">
              {info
                ? info.orphanCount > 0
                  ? `${info.orphanCount} fotek (${formatBytes(info.orphanBytes)}) už nepatří k žádné útratě`
                  : 'Nic k úklidu'
                : '…'}
            </span>
          </span>
        </button>
      </div>

      <div className="section-label">Nebezpečná zóna</div>
      <button className="btn btn--danger btn--block" disabled={busy} onClick={() => setConfirmWipe(true)}>
        Smazat všechna data
      </button>
      <div className="hint">
        Smaže všechny akce, útraty i adresář. Kopie původních dat zůstane v adresáři <code>data/</code>
        na serveru. Fotky účtenek zůstanou – smažeš je úklidem výše.
      </div>

      {confirmWipe && (
        <WipeSheet
          onClose={() => setConfirmWipe(false)}
          onConfirm={async (text) => {
            await api.wipe(text);
            await onChanged();
            await reloadInfo();
            notify('Data smazána.');
          }}
        />
      )}
    </div>
  );
}

function WipeSheet({
  onClose,
  onConfirm,
}: {
  onClose: () => void;
  onConfirm: (text: string) => Promise<void>;
}) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const { notify } = useToast();
  const PHRASE = 'SMAZAT VŠE';

  return (
    <Sheet title="Opravdu smazat všechna data?" onClose={onClose}>
      <p style={{ margin: 0, color: 'var(--muted)', lineHeight: 1.5 }}>
        Zmizí všechny akce, útraty i adresář lidí. Pro potvrzení opiš <b>{PHRASE}</b>.
      </p>
      <input
        className="input"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={PHRASE}
        autoCapitalize="characters"
      />
      <button
        className="btn btn--danger btn--block"
        disabled={busy || text !== PHRASE}
        onClick={async () => {
          setBusy(true);
          try {
            await onConfirm(text);
            onClose();
          } catch (err: any) {
            notify(err.message, 'error');
            setBusy(false);
          }
        }}
      >
        Smazat všechna data
      </button>
      <button className="btn btn--ghost btn--block" onClick={onClose}>
        Zrušit
      </button>
    </Sheet>
  );
}

// ---------------------------------------------------------------- globální statistiky

function GlobalStatsScreen({ state }: { state: AppState }) {
  const target = state.settings.defaultCurrency;
  const stats = useMemo(() => {
    const balances = new Map(state.events.map((ev) => [ev.id, computeBalances(ev)]));
    return globalStats(state, target, balances);
  }, [state, target]);

  if (stats.expenseCount === 0) {
    return (
      <div className="content">
        <div className="empty">
          <ArtNoStats />
          Zatím nejsou žádné útraty.
        </div>
      </div>
    );
  }

  const mixed = new Set(state.events.map((e) => e.currency)).size > 1;

  return (
    <div className="content">
      <div className="stat-grid">
        <StatTile label="Celkem přes všechny akce" value={formatMoney(stats.total, stats.currency)} />
        <StatTile
          label="Akcí"
          value={String(stats.eventCount)}
          sub={`${stats.expenseCount} ${plural(stats.expenseCount, 'útrata', 'útraty', 'útrat')}`}
        />
      </div>
      {mixed && (
        <div className="hint">
          Akce mají různé hlavní měny – souhrn je přepočítaný kurzovníkem z nastavení na {stats.currency}.
        </div>
      )}

      {state.settings.meId && stats.myBalances.length > 0 && (
        <>
          <div className="section-label">Moje otevřené bilance</div>
          <div className="card">
            <div className="hero-value" style={{ color: stats.myTotalBalance >= 0 ? 'var(--pos)' : 'var(--neg)' }}>
              {stats.myTotalBalance > 0 ? '+' : ''}
              {formatMoney(stats.myTotalBalance, stats.currency)}
            </div>
            <div className="hint" style={{ marginBottom: 10 }}>
              {stats.myTotalBalance > 0 ? 'tolik mi celkem dluží ostatní' : 'tolik celkem dlužím'}
            </div>
            {stats.myBalances.map(({ event, balance }) => (
              <div className="row" key={event.id} style={{ padding: '5px 0' }}>
                <span style={{ fontSize: 18 }}>{event.emoji}</span>
                <span className="grow meta">{event.name}</span>
                <span className={`amount ${balance > 0 ? 'amount--pos' : 'amount--neg'}`} style={{ fontSize: 14 }}>
                  {balance > 0 ? '+' : ''}
                  {formatMoney(balance, stats.currency)}
                </span>
              </div>
            ))}
          </div>
        </>
      )}

      <div className="card">
        <div className="section-label" style={{ margin: '0 0 12px' }}>
          Za co se utrácí celkově
        </div>
        <BarList
          currency={stats.currency}
          rows={stats.categories.map((c) => ({
            key: c.category,
            lead: <CategoryGlyph category={c.category} />,
            label: c.label,
            value: c.amount,
            meta: `· ${Math.round(c.pct)} %`,
          }))}
        />
        <TableView
          headers={['Kategorie', 'Částka', 'Podíl']}
          rows={stats.categories.map((c) => [
            c.label,
            formatMoney(c.amount, stats.currency),
            `${c.pct.toFixed(1)} %`,
          ])}
        />
      </div>

      <div className="card">
        <div className="section-label" style={{ margin: '0 0 12px' }}>
          Nejdražší akce
        </div>
        <BarList
          currency={stats.currency}
          rows={stats.events
            .filter((e) => e.total > 0)
            .slice(0, 8)
            .map((e) => ({
              key: e.event.id,
              lead: <span style={{ fontSize: 16 }}>{e.event.emoji}</span>,
              label: e.event.name,
              value: e.total,
            }))}
        />
      </div>

      {stats.years.length > 1 && (
        <div className="card">
          <div className="section-label" style={{ margin: '0 0 12px' }}>
            Po letech
          </div>
          <BarList
            currency={stats.currency}
            rows={stats.years.map((y) => ({ key: y.year, label: y.year, value: y.amount }))}
          />
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- pomocné

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} kB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function plural(n: number, one: string, few: string, many: string): string {
  if (n === 1) return one;
  if (n >= 2 && n <= 4) return few;
  return many;
}

export type { Section as SettingsSection };
