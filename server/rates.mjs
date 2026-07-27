/**
 * Denní kurzy ČNB (kurzovní lístek, bez API klíče).
 * https://www.cnb.cz/cs/financni-trhy/devizovy-trh/kurzy-devizoveho-trhu/kurzy-devizoveho-trhu/
 * Formát: "země|měna|množství|kód|kurz" s desetinnou čárkou; množství je třeba
 * podělit (HUF se kótuje za 100). Pro nepracovní den vrací ČNB poslední vyhlášený lístek.
 */

const CNB_URL =
  'https://www.cnb.cz/cs/financni-trhy/devizovy-trh/kurzy-devizoveho-trhu/kurzy-devizoveho-trhu/denni_kurz.txt';

/** dateIso (YYYY-MM-DD) -> { validFor, rates } */
const cache = new Map();
const CACHE_MAX = 200;

export function parseCnbList(text) {
  const rates = { CZK: 1 };
  let validFor = null;
  for (const line of text.split(/\r?\n/)) {
    const dateMatch = line.match(/^(\d{2})\.(\d{2})\.(\d{4})\s*#/);
    if (dateMatch) {
      validFor = `${dateMatch[3]}-${dateMatch[2]}-${dateMatch[1]}`;
      continue;
    }
    const parts = line.split('|');
    if (parts.length !== 5) continue;
    const amount = Number(parts[2]);
    const code = parts[3].trim().toUpperCase();
    const rate = Number(parts[4].replace(/\s+/g, '').replace(',', '.'));
    if (!/^[A-Z]{3}$/.test(code) || !Number.isFinite(amount) || amount <= 0 || !Number.isFinite(rate) || rate <= 0) {
      continue;
    }
    rates[code] = Math.round((rate / amount) * 1000000) / 1000000;
  }
  return Object.keys(rates).length > 1 ? { validFor, rates } : null;
}

/**
 * @param {string} dateIso YYYY-MM-DD
 * @returns {Promise<{validFor: string|null, rates: Record<string, number>}>}
 * @throws při nedostupnosti ČNB (volající spadne na kurzovník v nastavení)
 */
export async function cnbRates(dateIso) {
  const hit = cache.get(dateIso);
  if (hit) return hit;

  const [y, m, d] = dateIso.split('-');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  let res;
  try {
    res = await fetch(`${CNB_URL}?date=${d}.${m}.${y}`, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) throw new Error(`ČNB vrátila ${res.status}`);
  const parsed = parseCnbList(await res.text());
  if (!parsed) throw new Error('Kurzovní lístek ČNB se nepodařilo přečíst.');

  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
  cache.set(dateIso, parsed);
  return parsed;
}
