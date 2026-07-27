import { useRef, useState } from 'react';
import type { Category, Event, Settings } from '../types';
import { api, ApiError } from '../api';
import { fileToResizedDataUrl } from '../lib/image';
import { CURRENCY_LIST } from '../lib/rates';
import { useToast } from '../ui';
import { Icon } from '../icons';
import { ArtScan } from '../illustrations';
import { ExpenseForm, type ExpenseDraft } from './ExpenseForm';

type Phase = 'pick' | 'reading' | 'form';

export function ReceiptScan({
  event,
  settings,
  ocrConfigured,
  onDone,
}: {
  event: Event;
  settings?: Settings;
  ocrConfigured: boolean;
  onDone: () => void;
}) {
  const [phase, setPhase] = useState<Phase>('pick');
  const [preview, setPreview] = useState<string | null>(null);
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [draft, setDraft] = useState<ExpenseDraft | null>(null);
  /** jméno fotky, kterou už server uložil – ať se při opakovaném pokusu nenahrává znovu */
  const [savedFile, setSavedFile] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const { notify } = useToast();

  const onFile = async (file: File | undefined, input: HTMLInputElement) => {
    // reset hodnoty, jinak výběr téhož souboru podruhé neodpálí onChange
    input.value = '';
    if (!file) return;
    try {
      const url = await fileToResizedDataUrl(file);
      setDataUrl(url);
      setPreview(url);
      setSavedFile(null);
    } catch (err: any) {
      notify(err.message ?? 'Obrázek se nepodařilo zpracovat.', 'error');
    }
  };

  const runOcr = async () => {
    if (!dataUrl) return;
    setPhase('reading');
    try {
      const res = await api.ocr(dataUrl);
      if (res.file) setSavedFile(res.file);
      const receipt = res.receipt;
      if (!receipt || (receipt.total === 0 && receipt.items.length === 0)) {
        notify('Z účtenky se nepodařilo nic přečíst – zadej položky ručně.', 'error');
        setDraft({ receiptImage: res.file ?? undefined, splitType: 'equal', items: [] });
        setPhase('form');
        return;
      }
      const total = Math.round(receipt.total * 100);
      const category = (['nakup', 'jidlo', 'doprava', 'ubytovani', 'zabava', 'jine'] as Category[]).includes(
        receipt.category_guess as Category,
      )
        ? (receipt.category_guess as Category)
        : 'nakup';
      const title = receipt.merchant
        ? category === 'nakup'
          ? `Nákup ${receipt.merchant}`
          : receipt.merchant
        : 'Účtenka';
      const knownCurrency = CURRENCY_LIST.includes(receipt.currency) ? receipt.currency : event.currency;
      const currencyWarning = !CURRENCY_LIST.includes(receipt.currency)
        ? receipt.currency
          ? `Účtenka hlásí měnu „${receipt.currency}“, kterou neznám – nastavil jsem ${event.currency}, zkontroluj to.`
          : `Měnu se z účtenky nepodařilo přečíst – nastavil jsem ${event.currency}, zkontroluj to.`
        : undefined;
      const items = receipt.items.map((it, i) => ({
        id: `ocr_${i}`,
        name: it.name,
        quantity: it.quantity,
        totalPrice: Math.round(it.total_price * 100),
        memberIds: [],
      }));
      setDraft({
        title,
        amount: total > 0 ? total : undefined,
        currency: knownCurrency,
        category,
        date: receipt.date || undefined,
        // bez položek nemá smysl otevírat položkový režim, ve kterém by nešlo uložit
        splitType: items.length > 0 ? 'items' : 'equal',
        receiptImage: res.file ?? undefined,
        currencyWarning,
        items,
      });
      setPhase('form');
    } catch (err: any) {
      // server fotku uloží dřív, než volá Mistral – jméno si podržíme i po chybě
      if (err instanceof ApiError && typeof err.file === 'string') setSavedFile(err.file);
      const msg =
        err instanceof ApiError && err.code === 'not_configured'
          ? err.message
          : `Čtení účtenky selhalo: ${err.message}`;
      notify(msg, 'error');
      setPhase('pick');
    }
  };

  if (phase === 'form' && draft) {
    return <ExpenseForm event={event} settings={settings} draft={draft} onDone={onDone} />;
  }

  return (
    <div className="screen screen--plain">
      <header className="header">
        <button className="icon-btn" aria-label="Zpět" onClick={onDone}>
          ←
        </button>
        <h1>Sken účtenky</h1>
      </header>
      <div className="content">
        {/* bez atributu capture nabídne mobil na výběr fotoaparát i galerii */}
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={(e) => onFile(e.target.files?.[0], e.target)}
        />

        {!preview && (
          <>
            <div className="empty" style={{ paddingBottom: 8 }}>
              <ArtScan />
              Vyfoť účtenku rovně a celou – přečtu položky, celkovou částku i obchod a pak jen
              naklikáš, kdo co měl.
            </div>
            <button className="btn btn--block" onClick={() => fileRef.current?.click()}>
              <Icon name="camera" size={19} /> Vyfotit / vybrat účtenku
            </button>
            {!ocrConfigured && (
              <div className="hint hint--warn">
                Mistral OCR není nastavené (chybí <code>MISTRAL_API_KEY</code> v <code>.env</code>).
                Fotku můžeš přiložit, ale položky bude potřeba zapsat ručně.
              </div>
            )}
          </>
        )}

        {preview && phase === 'pick' && (
          <>
            <img src={preview} className="receipt-preview" alt="Náhled účtenky" />
            <button className="btn btn--block" disabled={!ocrConfigured} onClick={runOcr}>
              <Icon name="sparkle" size={19} /> Přečíst účtenku
            </button>
            <button className="btn btn--ghost btn--block" onClick={() => fileRef.current?.click()}>
              Vybrat jinou fotku
            </button>
            <button
              className="btn btn--ghost btn--block"
              onClick={async () => {
                // fotku už mohl uložit neúspěšný pokus o OCR – pak ji nenahráváme podruhé
                let file = savedFile ?? undefined;
                if (!file) {
                  try {
                    file = (await api.upload(dataUrl!)).file;
                    setSavedFile(file);
                  } catch {
                    notify('Fotku se nepodařilo uložit, útrata bude bez ní.', 'error');
                  }
                }
                setDraft({ splitType: 'equal', items: [], receiptImage: file });
                setPhase('form');
              }}
            >
              Přeskočit čtení, zadám ručně
            </button>
          </>
        )}

        {phase === 'reading' && (
          <div className="empty">
            <div className="row" style={{ justifyContent: 'center', gap: 12 }}>
              <div className="spinner" />
              Čtu účtenku přes Mistral OCR…
            </div>
            <div className="hint" style={{ marginTop: 12 }}>
              Obvykle to trvá pár sekund.
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
