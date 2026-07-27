/**
 * Čtení účtenek přes Mistral OCR (https://docs.mistral.ai – Document AI).
 * Primárně: POST /v1/ocr s document_annotation_format (strukturovaný JSON přímo z OCR).
 * Záloha: když anotace nedorazí, pošle se markdown z OCR do chat modelu.
 */

const OCR_URL = 'https://api.mistral.ai/v1/ocr';
const CHAT_URL = 'https://api.mistral.ai/v1/chat/completions';

const RECEIPT_SCHEMA = {
  type: 'object',
  title: 'Receipt',
  additionalProperties: false,
  properties: {
    merchant: {
      type: 'string',
      description: 'Nazev obchodu / prodejce / cerpaci stanice, kratce (napr. "Tesco", "Billa", "OMV"). Prazdny retezec, pokud neni videt.',
    },
    date: {
      type: 'string',
      description: 'Datum nakupu ve formatu YYYY-MM-DD. Prazdny retezec, pokud nelze urcit.',
    },
    currency: {
      type: 'string',
      description: 'Mena uctenky jako ISO kod: CZK, EUR, ... Kc znamena CZK.',
    },
    total: {
      type: 'number',
      description: 'Celkova zaplacena castka (po vsech slevach), jako desetinne cislo.',
    },
    category_guess: {
      type: 'string',
      description: 'Odhad kategorie, prave jedna z hodnot: nakup, jidlo, doprava, ubytovani, zabava, jine. Cerpaci stanice a jizdenky = doprava, restaurace = jidlo, supermarket = nakup.',
    },
    items: {
      type: 'array',
      description: 'Jednotlive polozky uctenky. Slevy k polozce zapocitej do jeji ceny. Vynech mezisoucty, DPH rekapitulace a platebni radky.',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          name: { type: 'string', description: 'Nazev polozky z uctenky.' },
          quantity: { type: 'number', description: 'Pocet kusu, vychozi 1.' },
          total_price: { type: 'number', description: 'Celkova cena radku po sleve (quantity krat jednotkova cena).' },
        },
        required: ['name', 'quantity', 'total_price'],
      },
    },
  },
  required: ['merchant', 'date', 'currency', 'total', 'category_guess', 'items'],
};

const SYMBOL_TO_ISO = {
  'KČ': 'CZK', KC: 'CZK', 'CZK': 'CZK',
  '€': 'EUR', EUR: 'EUR',
  $: 'USD', USD: 'USD',
  '£': 'GBP', GBP: 'GBP',
  'ZŁ': 'PLN', ZL: 'PLN', PLN: 'PLN',
  FT: 'HUF', HUF: 'HUF',
  CHF: 'CHF',
};

/**
 * Vrátí ISO kód měny, nebo prázdný řetězec, když ho nejde určit – klient pak
 * uživatele upozorní místo toho, aby tiše počítal s korunami.
 */
function normalizeCurrency(cur) {
  const c = String(cur ?? '').trim().toUpperCase();
  if (c === '') return '';
  return SYMBOL_TO_ISO[c] ?? (/^[A-Z]{3}$/.test(c) ? c : '');
}

/**
 * Model občas vrátí částku jako řetězec ("45,50", "1 234.50", "58,- Kč").
 * Vytáhneme z ní číslo; desetinný oddělovač poznáme podle posledního , nebo .
 */
function toNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value !== 'string') return 0;
  let s = value.replace(/[^\d.,-]/g, '');
  if (s === '') return 0;
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  const decimalAt = Math.max(lastComma, lastDot);
  if (decimalAt === -1) {
    const n = parseFloat(s);
    return Number.isFinite(n) ? n : 0;
  }
  // vše před desetinným oddělovačem jsou oddělovače tisíců
  const intPart = s.slice(0, decimalAt).replace(/[.,]/g, '');
  const fracPart = s.slice(decimalAt + 1).replace(/[.,]/g, '');
  const n = parseFloat(`${intPart}.${fracPart || '0'}`);
  return Number.isFinite(n) ? n : 0;
}

/** Datum z účtenky: přijmeme YYYY-MM-DD i české D.M.YYYY / DD.MM.YY. */
function normalizeDate(value) {
  const s = String(value ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = s.match(/^(\d{1,2})\s*\.\s*(\d{1,2})\s*\.\s*(\d{2,4})$/);
  if (!m) return '';
  const day = Number(m[1]);
  const month = Number(m[2]);
  let year = Number(m[3]);
  if (year < 100) year += 2000;
  if (day < 1 || day > 31 || month < 1 || month > 12) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${year}-${pad(month)}-${pad(day)}`;
}

function normalizeReceipt(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const items = Array.isArray(raw.items) ? raw.items : [];
  const norm = {
    merchant: String(raw.merchant ?? '').trim().slice(0, 80),
    date: normalizeDate(raw.date),
    currency: normalizeCurrency(raw.currency),
    total: Math.max(0, toNumber(raw.total)),
    category_guess: ['nakup', 'jidlo', 'doprava', 'ubytovani', 'zabava', 'jine'].includes(raw.category_guess)
      ? raw.category_guess
      : 'jine',
    items: items
      .map((it) => ({
        name: String(it?.name ?? '').trim().slice(0, 120),
        quantity: toNumber(it?.quantity) > 0 ? toNumber(it.quantity) : 1,
        total_price: Math.max(0, toNumber(it?.total_price)),
      }))
      .filter((it) => it.name !== ''),
  };
  return norm;
}

class OcrError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

async function mistralFetch(url, apiKey, body) {
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
    });
  } catch (err) {
    throw new OcrError('Nepodařilo se spojit s Mistral API: ' + err.message, 'network');
  }
  if (res.status === 401) throw new OcrError('Mistral API klíč je neplatný.', 'invalid_key');
  if (res.status === 429) throw new OcrError('Mistral API hlásí překročení limitu, zkus to za chvíli.', 'rate_limit');
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new OcrError(`Mistral API vrátilo chybu ${res.status}: ${text.slice(0, 300)}`, 'api');
  }
  return res.json();
}

/** Záložní cesta: markdown z OCR -> strukturovaný JSON přes chat model. */
async function annotateViaChat(markdown, apiKey) {
  const prompt = [
    'Z následujícího textu účtenky (výstup OCR) vytáhni strukturovaná data.',
    'Odpověz POUZE platným JSON objektem s klíči: merchant (string), date (YYYY-MM-DD nebo ""),',
    'currency (ISO kód, Kč = CZK), total (number, celková zaplacená částka),',
    'category_guess (jedna z: nakup, jidlo, doprava, ubytovani, zabava, jine),',
    'items (pole objektů {name, quantity, total_price}; slevy započítej do cen, vynech mezisoučty a DPH).',
    '',
    '--- TEXT ÚČTENKY ---',
    markdown.slice(0, 15000),
  ].join('\n');

  const json = await mistralFetch(CHAT_URL, apiKey, {
    model: 'mistral-small-latest',
    temperature: 0,
    response_format: { type: 'json_object' },
    messages: [{ role: 'user', content: prompt }],
  });
  const content = json?.choices?.[0]?.message?.content;
  try {
    return JSON.parse(content);
  } catch {
    return null;
  }
}

/**
 * @param {string} dataUrl - obrázek jako data URL (data:image/jpeg;base64,...)
 * @param {string} apiKey
 * @returns {Promise<{receipt: object|null, rawText: string}>}
 */
export async function ocrReceipt(dataUrl, apiKey) {
  const body = {
    model: 'mistral-ocr-latest',
    document: { type: 'image_url', image_url: dataUrl },
    document_annotation_format: {
      type: 'json_schema',
      json_schema: { name: 'receipt', strict: true, schema: RECEIPT_SCHEMA },
    },
  };
  const json = await mistralFetch(OCR_URL, apiKey, body);
  const rawText = (json?.pages ?? []).map((p) => p?.markdown ?? '').join('\n').trim();

  let annotation = json?.document_annotation;
  if (typeof annotation === 'string') {
    try {
      annotation = JSON.parse(annotation);
    } catch {
      annotation = null;
    }
  }
  let receipt = normalizeReceipt(annotation);
  if ((!receipt || (receipt.total === 0 && receipt.items.length === 0)) && rawText) {
    receipt = normalizeReceipt(await annotateViaChat(rawText, apiKey));
  }
  return { receipt, rawText };
}

export { OcrError };
