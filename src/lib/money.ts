import type { Expense, Event, ID, Transfer } from '../types';

/**
 * Rozdělí částku (v haléřích) podle vah tak, aby součet přesně seděl.
 * Používá metodu největšího zbytku; funguje i pro záporné částky.
 */
export function splitByWeights(total: number, weights: number[]): number[] {
  if (!Number.isInteger(total)) throw new Error('Částka musí být v haléřích (celé číslo)');
  const sum = weights.reduce((a, b) => a + b, 0);
  if (weights.length === 0 || sum <= 0) return weights.map(() => 0);
  if (total < 0) return splitByWeights(-total, weights).map((x) => -x);

  const raw = weights.map((w) => (total * w) / sum);
  const floors = raw.map(Math.floor);
  let remainder = total - floors.reduce((a, b) => a + b, 0);
  // indexy seřazené podle velikosti desetinného zbytku (stabilně)
  const order = raw
    .map((r, i) => ({ frac: r - Math.floor(r), i }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i);
  const result = [...floors];
  for (let k = 0; k < order.length && remainder > 0; k++) {
    result[order[k].i] += 1;
    remainder -= 1;
  }
  return result;
}

/** Rovným dílem mezi n lidí. */
export function splitEqual(total: number, parts: number): number[] {
  return splitByWeights(total, Array(parts).fill(1));
}

/**
 * Spočítá podíl každého člena na útratě (v haléřích). Součet podílů == amount.
 */
export function computeShares(expense: Expense): Map<ID, number> {
  const shares = new Map<ID, number>();
  const add = (id: ID, v: number) => shares.set(id, (shares.get(id) ?? 0) + v);
  const participants = expense.participants.length > 0 ? expense.participants : [expense.payerId];

  switch (expense.splitType) {
    case 'equal': {
      const parts = splitEqual(expense.amount, participants.length);
      participants.forEach((id, i) => add(id, parts[i]));
      break;
    }
    case 'percent':
    case 'weights': {
      const values = participants.map((id) => Math.max(0, expense.splitValues?.[id] ?? 0));
      const parts = splitByWeights(expense.amount, values);
      participants.forEach((id, i) => add(id, parts[i]));
      break;
    }
    case 'exact': {
      participants.forEach((id) => add(id, expense.splitValues?.[id] ?? 0));
      break;
    }
    case 'items': {
      const items = expense.items ?? [];
      let itemsSum = 0;
      for (const item of items) {
        itemsSum += item.totalPrice;
        const owners = item.memberIds.length > 0 ? item.memberIds : participants;
        const parts = splitEqual(item.totalPrice, owners.length);
        owners.forEach((id, i) => add(id, parts[i]));
      }
      // Zbytek (zaokrouhlení, sleva, spropitné, položka mimo účtenku) mezi všechny účastníky
      const leftover = expense.amount - itemsSum;
      if (leftover !== 0) {
        const parts = splitEqual(leftover, participants.length);
        participants.forEach((id, i) => add(id, parts[i]));
      }
      break;
    }
  }
  return shares;
}

/** Měna útraty (fallback na hlavní měnu akce u starých záznamů). */
export function expenseCurrency(e: Expense, eventCurrency: string): string {
  return e.currency ?? eventCurrency;
}

/** Částka útraty přepočtená kurzem do hlavní měny akce (v haléřích hlavní měny). */
export function convertedAmount(e: Expense, eventCurrency: string): number {
  if (expenseCurrency(e, eventCurrency) === eventCurrency) return e.amount;
  const rate = Number.isFinite(e.rate) && (e.rate as number) > 0 ? (e.rate as number) : 1;
  return Math.round(e.amount * rate);
}

/**
 * Podíly útraty přepočtené do hlavní měny akce. Součet vždy přesně odpovídá
 * convertedAmount(), takže bilance i statistiky počítají „spotřeboval“ stejně.
 */
export function convertedShares(e: Expense, eventCurrency: string): Map<ID, number> {
  const shares = [...computeShares(e)];
  const total = convertedAmount(e, eventCurrency);
  if (total === e.amount) return new Map(shares);
  const converted = splitByWeights(
    total,
    shares.map(([, v]) => v),
  );
  return new Map(shares.map(([id], i) => [id, converted[i]] as const));
}

/**
 * Bilance členů akce v hlavní měně: kladná = ostatní mu dluží, záporná = dluží on.
 * Zaznamenaná platba dluh umazává: kdo poslal, tomu bilance stoupne, příjemci klesne.
 */
export function computeBalances(event: Event): Map<ID, number> {
  const balances = new Map<ID, number>();
  for (const m of event.members) balances.set(m.id, 0);
  const add = (id: ID, v: number) => balances.set(id, (balances.get(id) ?? 0) + v);
  for (const e of event.expenses) {
    add(e.payerId, convertedAmount(e, event.currency));
    for (const [id, share] of convertedShares(e, event.currency)) add(id, -share);
  }
  for (const s of event.settlements ?? []) {
    add(s.fromId, s.amount);
    add(s.toId, -s.amount);
  }
  return balances;
}

/**
 * Minimalizace počtu převodů: největší dlužník platí největšímu věřiteli.
 * Deterministické (řazení podle částky, pak podle id).
 */
export function minTransfers(balances: Map<ID, number>): Transfer[] {
  const creditors = [...balances.entries()]
    .filter(([, v]) => v > 0)
    .map(([id, v]) => ({ id, v }));
  const debtors = [...balances.entries()]
    .filter(([, v]) => v < 0)
    .map(([id, v]) => ({ id, v: -v }));
  const byAmount = (a: { id: ID; v: number }, b: { id: ID; v: number }) =>
    b.v - a.v || a.id.localeCompare(b.id);
  creditors.sort(byAmount);
  debtors.sort(byAmount);

  const transfers: Transfer[] = [];
  let ci = 0;
  let di = 0;
  while (ci < creditors.length && di < debtors.length) {
    const c = creditors[ci];
    const d = debtors[di];
    const x = Math.min(c.v, d.v);
    if (x > 0) transfers.push({ from: d.id, to: c.id, amount: x });
    c.v -= x;
    d.v -= x;
    if (c.v === 0) ci++;
    if (d.v === 0) di++;
  }
  return transfers;
}

/**
 * Celkem utraceno na akci, v hlavní měně (v haléřích).
 * Vyrovnání se sem záměrně nepočítá – přesun peněz mezi kamarády není výdaj.
 * Refundace (záporná útrata) naopak celkovou útratu snižuje.
 */
export function eventTotal(event: Event): number {
  return event.expenses.reduce((a, e) => a + convertedAmount(e, event.currency), 0);
}
