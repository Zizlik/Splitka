/**
 * Práce s českými čísly účtů a IBAN.
 * Podporované vstupy: "123456789/0800", "19-123456789/0800", "CZ65 0800 0000 1920 0014 5399"
 */

export interface CzAccount {
  prefix: string; // max 6 číslic
  number: string; // max 10 číslic
  bank: string; // právě 4 číslice
}

export function parseCzAccount(input: string): CzAccount | null {
  const cleaned = input.replace(/\s+/g, '');
  const m = cleaned.match(/^(?:(\d{1,6})-)?(\d{2,10})\/(\d{4})$/);
  if (!m) return null;
  return { prefix: m[1] ?? '', number: m[2], bank: m[3] };
}

/** mod 97 pro velká čísla zadaná jako řetězec číslic */
function mod97(numeric: string): number {
  let rem = 0;
  for (let i = 0; i < numeric.length; i += 7) {
    rem = Number(String(rem) + numeric.slice(i, i + 7)) % 97;
  }
  return rem;
}

/** Převede písmena na číslice dle IBAN (A=10 … Z=35). */
function ibanToNumeric(iban: string): string {
  let out = '';
  for (const ch of iban) {
    const code = ch.charCodeAt(0);
    if (code >= 65 && code <= 90) out += String(code - 55);
    else out += ch;
  }
  return out;
}

export function isValidIban(input: string): boolean {
  const iban = input.replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(iban)) return false;
  return mod97(ibanToNumeric(iban.slice(4) + iban.slice(0, 4))) === 1;
}

/** Kontrola českého čísla účtu (mod 11 s váhami 2^i). Vrací false u neplatného čísla. */
export function czPartChecksumOk(digits: string): boolean {
  const weights = [1, 2, 4, 8, 5, 10, 9, 7, 3, 6]; // váhy zprava
  let sum = 0;
  const rev = [...digits].reverse();
  for (let i = 0; i < rev.length; i++) sum += Number(rev[i]) * weights[i];
  return sum % 11 === 0;
}

export function czAccountChecksumOk(acc: CzAccount): boolean {
  const prefixOk = acc.prefix === '' || czPartChecksumOk(acc.prefix.padStart(6, '0'));
  return prefixOk && czPartChecksumOk(acc.number.padStart(10, '0'));
}

export function czToIban(acc: CzAccount): string {
  const bban = acc.bank + acc.prefix.padStart(6, '0') + acc.number.padStart(10, '0');
  const check = 98 - mod97(ibanToNumeric(bban + 'CZ00'));
  return 'CZ' + String(check).padStart(2, '0') + bban;
}

export interface AccountResult {
  iban: string | null;
  /** Nezablokuje uložení, jen upozorní (kontrolní součet čísla účtu nesedí apod.) */
  warning: string | null;
}

/**
 * Z libovolného podporovaného vstupu udělá IBAN pro QR platbu.
 */
export function accountToIban(input: string): AccountResult {
  const cleaned = input.trim();
  if (cleaned === '') return { iban: null, warning: null };
  if (/^[A-Za-z]{2}/.test(cleaned)) {
    const iban = cleaned.replace(/\s+/g, '').toUpperCase();
    if (isValidIban(iban)) return { iban, warning: null };
    return { iban: null, warning: 'IBAN nevypadá platně (nesedí kontrolní součet).' };
  }
  const acc = parseCzAccount(cleaned);
  if (!acc) {
    return { iban: null, warning: 'Zadej účet ve tvaru 123456789/0800, případně s předčíslím 19-123456789/0800.' };
  }
  const iban = czToIban(acc);
  if (!czAccountChecksumOk(acc)) {
    return { iban, warning: 'Pozor: kontrolní součet čísla účtu nesedí, zkontroluj překlepy.' };
  }
  return { iban, warning: null };
}

/** Hezky naformátuje IBAN po čtveřicích. */
export function formatIban(iban: string): string {
  return iban.replace(/(.{4})/g, '$1 ').trim();
}
