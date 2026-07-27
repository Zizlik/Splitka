import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Face } from './avatar';
import { api } from './api';
import { fileToSquareDataUrl } from './lib/image';

/** Avataru stačí jméno a barva – hodí se pro člena akce i osobu z adresáře. */
export interface AvatarLike {
  id: string;
  name: string;
  color: string;
  /** vlastní fotka; bez ní se kreslí generovaný obličej */
  photo?: string;
}

// ---------- Toast ----------

interface ToastCtx {
  notify: (message: string, kind?: 'info' | 'error') => void;
}

const ToastContext = createContext<ToastCtx>({ notify: () => {} });

export function useToast() {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ message: string; kind: 'info' | 'error' } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const notify = useCallback((message: string, kind: 'info' | 'error' = 'info') => {
    setToast({ message, kind });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), 3500);
  }, []);

  return (
    <ToastContext.Provider value={{ notify }}>
      {children}
      {toast && (
        <div className={`toast ${toast.kind === 'error' ? 'toast--error' : ''}`} role="status">
          {toast.message}
        </div>
      )}
    </ToastContext.Provider>
  );
}

// ---------- Bottom sheet ----------

/* ---------- motiv (světlý / tmavý / podle systému) ---------- */

export type Theme = 'system' | 'light' | 'dark';
const THEME_KEY = 'splitka_theme';

export function loadTheme(): Theme {
  try {
    const t = localStorage.getItem(THEME_KEY);
    if (t === 'light' || t === 'dark' || t === 'system') return t;
  } catch {}
  return 'system';
}

export function applyTheme(theme: Theme) {
  const root = document.documentElement;
  if (theme === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', theme);
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {}
  // ať lišta prohlížeče na mobilu ladí s pozadím appky
  const dark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#080d12' : '#f1f5f9');
}

export function Sheet({
  title,
  onClose,
  children,
}: {
  title?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [onClose]);

  return (
    <div
      className="sheet-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="sheet-handle" />
        {title && <h2>{title}</h2>}
        {children}
      </div>
    </div>
  );
}

// ---------- Potvrzení ----------

export function ConfirmSheet({
  title,
  text,
  confirmLabel,
  onConfirm,
  onClose,
}: {
  title: string;
  text: string;
  confirmLabel: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Sheet title={title} onClose={onClose}>
      <p style={{ margin: 0, color: 'var(--muted)', lineHeight: 1.5 }}>{text}</p>
      <button
        className="btn btn--danger btn--block"
        onClick={() => {
          onConfirm();
          onClose();
        }}
      >
        {confirmLabel}
      </button>
      <button className="btn btn--ghost btn--block" onClick={onClose}>
        Zrušit
      </button>
    </Sheet>
  );
}

// ---------- Avatar ----------

/**
 * Avatar je generovaný pastelový obličej odvozený z id – stabilní a bez textu,
 * takže odpadá i problém s kontrastem iniciál na barevném podkladu.
 */
export function Avatar({ member, size }: { member: AvatarLike; size?: 'sm' }) {
  return (
    <span className={`avatar ${size === 'sm' ? 'avatar--sm' : ''}`} aria-hidden="true">
      {member.photo ? (
        <img src={`/uploads/${member.photo}`} alt="" loading="lazy" />
      ) : (
        <Face seed={member.id || member.name} size={size === 'sm' ? 25 : 34} />
      )}
    </span>
  );
}

// ---------- Výběr členů (chips) ----------

export function MemberChips({
  members,
  selected,
  onToggle,
}: {
  members: AvatarLike[];
  selected: Set<string>;
  onToggle: (id: string) => void;
}) {
  return (
    <div className="chips">
      {members.map((m) => (
        <button
          key={m.id}
          type="button"
          className={`chip ${selected.has(m.id) ? 'chip--on' : ''}`}
          onClick={() => onToggle(m.id)}
        >
          <Avatar member={m} size="sm" />
          {m.name}
        </button>
      ))}
    </div>
  );
}

/**
 * Výběr profilové fotky. Obrázek se ořízne na čtverec a zmenší ještě v telefonu,
 * takže se posílá pár desítek kB místo celé fotky z foťáku.
 */
export function PhotoPicker({
  member,
  onChange,
}: {
  member: AvatarLike;
  onChange: (photo: string | null) => Promise<void> | void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const { notify } = useToast();

  const pick = async (file: File | undefined, input: HTMLInputElement) => {
    input.value = ''; // ať jde vybrat tentýž soubor znovu
    if (!file) return;
    setBusy(true);
    try {
      const dataUrl = await fileToSquareDataUrl(file);
      const { file: name } = await api.upload(dataUrl);
      await onChange(name);
      notify('Fotka nastavena.');
    } catch (err: any) {
      notify(err.message ?? 'Fotku se nepodařilo nahrát.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="photo-picker">
      <button
        type="button"
        className="photo-target"
        onClick={() => fileRef.current?.click()}
        disabled={busy}
        aria-label="Změnit fotku"
      >
        <span className="avatar avatar--xl">
          {member.photo ? (
            <img src={`/uploads/${member.photo}`} alt="" />
          ) : (
            <Face seed={member.id || member.name} size={72} />
          )}
        </span>
        <span className="photo-badge">{busy ? '…' : '📷'}</span>
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={(e) => pick(e.target.files?.[0], e.target)}
      />
      <div className="photo-actions">
        <button type="button" className="btn btn--ghost btn--sm" disabled={busy} onClick={() => fileRef.current?.click()}>
          {member.photo ? 'Změnit fotku' : 'Nahrát fotku'}
        </button>
        {member.photo && (
          <button type="button" className="btn btn--ghost btn--sm" disabled={busy} onClick={() => onChange(null)}>
            Zpět na obličej
          </button>
        )}
      </div>
    </div>
  );
}
