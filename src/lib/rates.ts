/**
 * Přibližné kurzy k CZK jen pro předvyplnění – u útraty jde kurz vždy ručně upravit.
 */
const TO_CZK: Record<string, number> = {
  CZK: 1,
  EUR: 24.7,
  USD: 22.8,
  GBP: 29.0,
  PLN: 5.8,
  HUF: 0.062,
  CHF: 25.9,
};

export const CURRENCY_LIST = Object.keys(TO_CZK);

export const CURRENCY_SYMBOL: Record<string, string> = {
  CZK: 'Kč',
  EUR: '€',
  USD: '$',
  GBP: '£',
  PLN: 'zł',
  HUF: 'Ft',
  CHF: 'CHF',
};

/** Orientační kurz from -> to (kolik jednotek "to" je 1 jednotka "from"). */
export function defaultRate(from: string, to: string): number | null {
  const a = TO_CZK[from];
  const b = TO_CZK[to];
  if (!a || !b) return null;
  return Math.round((a / b) * 10000) / 10000;
}

/** Kurz jako string do inputu. */
export function rateToInput(rate: number): string {
  return String(Math.round(rate * 10000) / 10000).replace('.', ',');
}

export function parseRate(input: string): number | null {
  const v = parseFloat(input.replace(/\s+/g, '').replace(',', '.'));
  if (!Number.isFinite(v) || v <= 0 || v > 100000) return null;
  return v;
}
