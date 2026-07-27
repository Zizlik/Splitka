import type { AppState, Category, Event, Expense, ID, Member } from '../types';
import { CATEGORIES } from '../types';
import { convertedAmount, convertedShares, expenseCurrency } from './money';

/**
 * Přepočet mezi měnami přes kurzovník v nastavení (1 jednotka měny = rates[kód] Kč).
 * Používá se jen pro souhrny napříč akcemi, kde má každá akce vlastní hlavní měnu;
 * uvnitř akce se počítá kurzem uloženým u konkrétní útraty.
 */
export function convertBetween(
  minor: number,
  from: string,
  to: string,
  rates: Record<string, number>,
): number {
  if (from === to) return minor;
  const a = rates[from];
  const b = rates[to];
  if (!a || !b) return minor;
  return Math.round((minor * a) / b);
}

export interface CategorySlice {
  category: Category;
  label: string;
  emoji: string;
  amount: number;
  /** 0–100 */
  pct: number;
}

export interface MemberSpend {
  member: Member;
  /** kolik zaplatil ze své kapsy */
  paid: number;
  /** kolik na něj reálně připadlo */
  share: number;
}

export interface DaySpend {
  date: string;
  amount: number;
}

export interface EventStats {
  currency: string;
  total: number;
  expenseCount: number;
  /** kalendářních dnů, po které se utrácelo (od první do poslední útraty) */
  dayCount: number;
  perPerson: number;
  perDay: number;
  categories: CategorySlice[];
  members: MemberSpend[];
  days: DaySpend[];
  biggest: { expense: Expense; amount: number } | null;
}

/** Statistiky jedné akce; všechny částky v hlavní měně akce (v haléřích). */
export function eventStats(event: Event): EventStats {
  const currency = event.currency;
  const byCategory = new Map<Category, number>();
  const paid = new Map<ID, number>();
  const share = new Map<ID, number>();
  const byDay = new Map<string, number>();
  let total = 0;
  let biggest: { expense: Expense; amount: number } | null = null;

  for (const e of event.expenses) {
    const amount = convertedAmount(e, currency);
    total += amount;
    byCategory.set(e.category, (byCategory.get(e.category) ?? 0) + amount);
    paid.set(e.payerId, (paid.get(e.payerId) ?? 0) + amount);
    byDay.set(e.date, (byDay.get(e.date) ?? 0) + amount);
    if (!biggest || amount > biggest.amount) biggest = { expense: e, amount };
    for (const [id, v] of convertedShares(e, currency)) share.set(id, (share.get(id) ?? 0) + v);
  }

  const categories: CategorySlice[] = CATEGORIES.map((c) => ({
    category: c.key,
    label: c.label,
    emoji: c.emoji,
    amount: byCategory.get(c.key) ?? 0,
    pct: total > 0 ? ((byCategory.get(c.key) ?? 0) / total) * 100 : 0,
  }))
    .filter((c) => c.amount > 0)
    .sort((a, b) => b.amount - a.amount);

  const members: MemberSpend[] = event.members
    .map((m) => ({ member: m, paid: paid.get(m.id) ?? 0, share: share.get(m.id) ?? 0 }))
    .sort((a, b) => b.paid - a.paid || b.share - a.share);

  const days: DaySpend[] = [...byDay.entries()]
    .map(([date, amount]) => ({ date, amount }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const dayCount = days.length > 0 ? daysBetween(days[0].date, days[days.length - 1].date) + 1 : 0;

  return {
    currency,
    total,
    expenseCount: event.expenses.length,
    dayCount,
    perPerson: event.members.length > 0 ? Math.round(total / event.members.length) : 0,
    perDay: dayCount > 0 ? Math.round(total / dayCount) : 0,
    categories,
    members,
    days,
    biggest,
  };
}

/** Doplní dny bez útraty, ať sloupcový graf nelže o rozestupech. */
export function fillMissingDays(days: DaySpend[]): DaySpend[] {
  if (days.length === 0) return [];
  const out: DaySpend[] = [];
  const known = new Map(days.map((d) => [d.date, d.amount]));
  let cursor = days[0].date;
  const last = days[days.length - 1].date;
  // pojistka proti nesmyslně dlouhému rozsahu (překlep v datu)
  for (let i = 0; i < 400 && cursor <= last; i++) {
    out.push({ date: cursor, amount: known.get(cursor) ?? 0 });
    cursor = addDays(cursor, 1);
  }
  return out;
}

export function addDays(iso: string, delta: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + delta));
  return date.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  const [y1, m1, d1] = from.split('-').map(Number);
  const [y2, m2, d2] = to.split('-').map(Number);
  const a = Date.UTC(y1, m1 - 1, d1);
  const b = Date.UTC(y2, m2 - 1, d2);
  return Math.round((b - a) / 86400000);
}

export interface EventSummary {
  event: Event;
  /** celkem v cílové měně */
  total: number;
}

export interface GlobalStats {
  currency: string;
  total: number;
  eventCount: number;
  expenseCount: number;
  categories: CategorySlice[];
  events: EventSummary[];
  /** rok -> celkem */
  years: { year: string; amount: number }[];
  /** kolik mi lidé dluží (kladné) a kolik dlužím já (záporné), po akcích */
  myBalances: { event: Event; balance: number }[];
  myTotalBalance: number;
}

/**
 * Souhrn přes všechny akce. Každá akce má vlastní hlavní měnu, proto se všechno
 * převádí kurzovníkem z nastavení do jedné cílové měny.
 */
export function globalStats(
  state: AppState,
  targetCurrency: string,
  balancesByEvent: Map<ID, Map<ID, number>>,
): GlobalStats {
  const rates = state.settings.rates;
  const byCategory = new Map<Category, number>();
  const byYear = new Map<string, number>();
  const events: EventSummary[] = [];
  const myBalances: { event: Event; balance: number }[] = [];
  let total = 0;
  let expenseCount = 0;
  let myTotalBalance = 0;

  for (const ev of state.events) {
    let eventTotal = 0;
    for (const e of ev.expenses) {
      const amount = convertBetween(convertedAmount(e, ev.currency), ev.currency, targetCurrency, rates);
      eventTotal += amount;
      byCategory.set(e.category, (byCategory.get(e.category) ?? 0) + amount);
      const year = e.date.slice(0, 4);
      byYear.set(year, (byYear.get(year) ?? 0) + amount);
      expenseCount++;
    }
    total += eventTotal;
    events.push({ event: ev, total: eventTotal });

    // moje bilance v akci – členy spáruju přes personId
    const meId = state.settings.meId;
    if (meId) {
      const myMember = ev.members.find((m) => m.personId === meId);
      const balances = balancesByEvent.get(ev.id);
      if (myMember && balances) {
        const raw = balances.get(myMember.id) ?? 0;
        if (raw !== 0) {
          const converted = convertBetween(raw, ev.currency, targetCurrency, rates);
          myBalances.push({ event: ev, balance: converted });
          myTotalBalance += converted;
        }
      }
    }
  }

  const categories: CategorySlice[] = CATEGORIES.map((c) => ({
    category: c.key,
    label: c.label,
    emoji: c.emoji,
    amount: byCategory.get(c.key) ?? 0,
    pct: total > 0 ? ((byCategory.get(c.key) ?? 0) / total) * 100 : 0,
  }))
    .filter((c) => c.amount > 0)
    .sort((a, b) => b.amount - a.amount);

  return {
    currency: targetCurrency,
    total,
    eventCount: state.events.length,
    expenseCount,
    categories,
    events: events.sort((a, b) => b.total - a.total),
    years: [...byYear.entries()]
      .map(([year, amount]) => ({ year, amount }))
      .sort((a, b) => b.year.localeCompare(a.year)),
    myBalances: myBalances.sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance)),
    myTotalBalance,
  };
}

/** Zjistí, jestli akce míchá víc měn – statistiky pak potřebují poznámku o kurzu. */
export function usedCurrencies(event: Event): string[] {
  const set = new Set<string>();
  for (const e of event.expenses) set.add(expenseCurrency(e, event.currency));
  return [...set];
}
