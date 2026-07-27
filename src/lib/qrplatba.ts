/**
 * QR Platba – formát SPD (Short Payment Descriptor) podle českého standardu,
 * který čtou bankovní aplikace (ČS, ČSOB, KB, Fio, Air, Raiffeisen, …).
 * Příklad: SPD*1.0*ACC:CZ6508000000192000145399*AM:450.00*CC:CZK*MSG:VYROVNANI VODA
 */

export interface SpdParams {
  iban: string;
  /** částka v haléřích/centech */
  amount: number;
  currency: string;
  message?: string;
  /** variabilní symbol, max 10 číslic */
  vs?: string;
}

/**
 * Odstraní diakritiku a znaky, které SPD nepovoluje v hodnotách.
 * Hvězdička odděluje pole; procento uvozuje escape sekvenci (%2A) – obojí musí pryč,
 * jinak čtečka hodnotu rozseká nebo přeloží na jiný znak.
 */
export function sanitizeSpdValue(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[*%]/g, ' ')
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildSpd(params: SpdParams): string {
  const parts = ['SPD*1.0'];
  parts.push('ACC:' + params.iban.replace(/\s+/g, '').toUpperCase());
  const units = (params.amount / 100).toFixed(2);
  parts.push('AM:' + units);
  parts.push('CC:' + params.currency.toUpperCase());
  if (params.vs && /^\d{1,10}$/.test(params.vs)) parts.push('X-VS:' + params.vs);
  const msg = params.message ? sanitizeSpdValue(params.message).slice(0, 60) : '';
  if (msg) parts.push('MSG:' + msg);
  return parts.join('*');
}
