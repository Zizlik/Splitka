import type { Currency } from '../types';

const formatters = new Map<string, Intl.NumberFormat>();

/** Naformátuje haléře jako částku, např. 123450 -> "1 234,50 Kč" */
export function formatMoney(minor: number, currency: Currency | string): string {
  const key = String(currency);
  let f = formatters.get(key);
  if (!f) {
    f = new Intl.NumberFormat('cs-CZ', {
      style: 'currency',
      currency: key,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    formatters.set(key, f);
  }
  return f.format(minor / 100);
}

/**
 * Parsuje českou i tečkovou částku ("1 234,50", "1234.5", "89") na haléře.
 * Vrací null, když vstup není platná nezáporná částka.
 */
export function parseAmount(input: string): number | null {
  const cleaned = input.replace(/\s+/g, '').replace(',', '.');
  if (cleaned === '' || !/^\d+(\.\d{0,2})?$/.test(cleaned)) return null;
  const value = Math.round(parseFloat(cleaned) * 100);
  return Number.isSafeInteger(value) ? value : null;
}

/** Haléře -> řetězec do inputu ("1234,50"), bez oddělovačů tisíců. */
export function minorToInput(minor: number): string {
  if (minor % 100 === 0) return String(minor / 100);
  return (minor / 100).toFixed(2).replace('.', ',');
}

export function formatDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return `${d}. ${m}. ${y}`;
}

export function todayIso(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/**
 * Barvy členů. Všechny jsou dost tmavé na to, aby bílé iniciály v avataru
 * držely kontrast aspoň 4.5:1 – proto tu nejsou světlé odstíny (žlutá, limetka).
 */
export const MEMBER_COLORS = [
  '#0e7490', '#9a3412', '#6d28d9', '#be185d', '#15803d',
  '#b91c1c', '#1d4ed8', '#854d0e', '#0f766e', '#a21caf',
];

export function nextMemberColor(existingCount: number): string {
  return MEMBER_COLORS[existingCount % MEMBER_COLORS.length];
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
}
