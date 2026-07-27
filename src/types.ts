// Všechny částky jsou v haléřích/centech (celá čísla), aby nevznikaly zaokrouhlovací chyby.

export type ID = string;

/** ISO kód měny (CZK, EUR, …) */
export type Currency = string;

/** Člověk v globálním adresáři – přežívá jednotlivé akce. */
export interface Person {
  id: ID;
  name: string;
  /** vlastní fotka v /uploads; bez ní se kreslí generovaný obličej */
  photo?: string;
  /** Účet tak, jak ho člověk zadal: "123456789/0800", "19-123456789/0800" nebo IBAN */
  bankAccount?: string;
  color: string;
  note?: string;
  createdAt: string;
}

export interface Member {
  id: ID;
  /** vlastní fotka v /uploads; bez ní se kreslí generovaný obličej */
  photo?: string;
  /** vazba na adresář; chybí u členů založených ručně nebo ve starých datech */
  personId?: ID;
  name: string;
  /** Účet tak, jak ho člověk zadal: "123456789/0800", "19-123456789/0800" nebo IBAN */
  bankAccount?: string;
  color: string;
}

export type Category = 'nakup' | 'jidlo' | 'doprava' | 'ubytovani' | 'zabava' | 'jine';

export const CATEGORIES: { key: Category; label: string; emoji: string }[] = [
  { key: 'nakup', label: 'Nákup', emoji: '🛒' },
  { key: 'jidlo', label: 'Jídlo a pití', emoji: '🍽️' },
  { key: 'doprava', label: 'Doprava', emoji: '⛽' },
  { key: 'ubytovani', label: 'Ubytování', emoji: '🏠' },
  { key: 'zabava', label: 'Zábava', emoji: '🎉' },
  { key: 'jine', label: 'Jiné', emoji: '📦' },
];

export type SplitType = 'equal' | 'percent' | 'weights' | 'exact' | 'items';

export interface ReceiptItem {
  id: ID;
  name: string;
  quantity: number;
  /** celková cena řádku v haléřích (po slevě) */
  totalPrice: number;
  /** komu položka patří; prázdné = všem účastníkům útraty */
  memberIds: ID[];
}

/** Komentář pod útratou – doplňuje historii změn o „proč“. */
export interface Comment {
  id: ID;
  authorName: string;
  authorPersonId?: ID;
  text: string;
  createdAt: string;
}

/**
 * Zaznamenaná platba mezi členy: „Bára poslala Adamovi 880 Kč.“
 * Není to útrata – do celkových výdajů ani do statistik kategorií nepatří,
 * jen posouvá bilanci. Proto vlastní pole, ne další splitType.
 */
export interface Settlement {
  id: ID;
  fromId: ID;
  toId: ID;
  /** vždy kladná částka v hlavní měně akce (v haléřích) */
  amount: number;
  date: string;
  note?: string;
  createdAt: string;
}

export interface Expense {
  id: ID;
  title: string;
  category: Category;
  /** celková částka v haléřích/centech měny útraty */
  amount: number;
  /** měna útraty; chybí-li, platí hlavní měna akce */
  currency?: Currency;
  /** kurz na hlavní měnu akce (1 jednotka měny útraty = rate jednotek hlavní měny); chybí-li, 1 */
  rate?: number;
  payerId: ID;
  /** ISO datum YYYY-MM-DD */
  date: string;
  splitType: SplitType;
  /** členové, mezi které se dělí (u equal přímo, u items pro nepřiřazený zbytek) */
  participants: ID[];
  /** memberId -> podíl (weights), procenta (percent) či přesná částka v haléřích (exact) */
  splitValues?: Record<ID, number>;
  items?: ReceiptItem[];
  note?: string;
  /** název souboru s fotkou účtenky v /uploads */
  receiptImage?: string;
  comments?: Comment[];
  createdAt: string;
}

export interface Event {
  id: ID;
  name: string;
  emoji: string;
  currency: Currency;
  members: Member[];
  expenses: Expense[];
  /** zaznamenané platby mezi členy (vyrovnání dluhů) */
  settlements?: Settlement[];
  createdAt: string;
  /** kde se akce odehrála (Rakousko, Salza…) */
  place?: string;
  /** termín akce, ISO YYYY-MM-DD */
  startDate?: string;
  endDate?: string;
  note?: string;
  /** vyrovnaná a odložená akce – schová se do archivu */
  archived?: boolean;
}

export interface Settings {
  /** kdo jsem já (Person.id) – zvýrazní moji bilanci a souhrn na úvodu */
  meId?: ID;
  /** předvyplněná měna nových akcí */
  defaultCurrency: Currency;
  /** kolik jednotek CZK je 1 jednotka měny; záloha pro offline a souhrny napříč akcemi */
  rates: Record<string, number>;
  /** přirážka k ČNB kurzu v % (poplatek banky za směnu), používá se jen při předvyplnění */
  rateMarkupPct?: number;
}

export interface AppState {
  events: Event[];
  people: Person[];
  settings: Settings;
}

/** Výsledek OCR účtenky ze serveru (částky ve float měně, převádí se na haléře na klientovi) */
export interface OcrReceipt {
  merchant: string;
  date: string;
  currency: string;
  total: number;
  category_guess: string;
  items: { name: string; quantity: number; total_price: number }[];
}

export interface OcrResponse {
  receipt: OcrReceipt | null;
  rawText: string;
  file: string | null;
  error?: string;
}

export interface Transfer {
  from: ID;
  to: ID;
  /** v haléřích */
  amount: number;
}
