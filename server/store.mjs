import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = path.join(__dirname, '..', 'data');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const DATA_FILE = path.join(DATA_DIR, 'data.json');

fs.mkdirSync(UPLOADS_DIR, { recursive: true });

/** Kurzy k CZK – jen předvyplnění, u každé útraty jde kurz přepsat. */
export const DEFAULT_RATES = {
  CZK: 1,
  EUR: 24.7,
  USD: 22.8,
  GBP: 29.0,
  PLN: 5.8,
  HUF: 0.062,
  CHF: 25.9,
};

function emptyState() {
  return {
    events: [],
    people: [],
    settings: { defaultCurrency: 'CZK', rates: { ...DEFAULT_RATES }, rateMarkupPct: 0 },
  };
}

let state = emptyState();

/** Doplní části, které starší data.json ještě nemají, ať se nikdy nenačte rozbitý stav. */
const isRecord = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const withId = (v) => isRecord(v) && typeof v.id === 'string' && v.id !== '';

/**
 * Doplní části, které starší data.json ještě nemají, a vyhodí nesmysly.
 * Musí ustát i ručně upravený soubor – jediný `null` v poli nesmí shodit start.
 */
export function migrate(s) {
  if (!isRecord(s)) return emptyState();
  s.events = (Array.isArray(s.events) ? s.events : []).filter(withId);
  s.people = (Array.isArray(s.people) ? s.people : []).filter(withId);
  if (!isRecord(s.settings)) s.settings = {};
  if (typeof s.settings.defaultCurrency !== 'string') s.settings.defaultCurrency = 'CZK';
  s.settings.rates = { ...DEFAULT_RATES, ...(isRecord(s.settings.rates) ? s.settings.rates : {}) };
  for (const [code, value] of Object.entries(s.settings.rates)) {
    const v = Number(value);
    if (!Number.isFinite(v) || v <= 0) s.settings.rates[code] = DEFAULT_RATES[code] ?? 1;
  }
  s.settings.rates.CZK = 1;
  const markup = Number(s.settings.rateMarkupPct);
  s.settings.rateMarkupPct = Number.isFinite(markup) && markup >= 0 && markup <= 20 ? markup : 0;
  for (const ev of s.events) {
    ev.members = (Array.isArray(ev.members) ? ev.members : []).filter(withId);
    ev.expenses = (Array.isArray(ev.expenses) ? ev.expenses : []).filter(withId);
    // zaznamenané platby: přibyly později, staré soubory je nemají
    const memberIds = new Set(ev.members.map((m) => m.id));
    ev.settlements = (Array.isArray(ev.settlements) ? ev.settlements : [])
      .filter(withId)
      .filter(
        (s) =>
          memberIds.has(s.fromId) &&
          memberIds.has(s.toId) &&
          s.fromId !== s.toId &&
          Number.isSafeInteger(s.amount) &&
          s.amount > 0,
      );
    if (typeof ev.currency !== 'string') ev.currency = 'CZK';
    const personIds = new Set();
    for (const m of ev.members) {
      // dvě vazby na stejnou osobu v jedné akci by rozbily párování „to jsem já“
      if (m.personId && personIds.has(m.personId)) delete m.personId;
      else if (m.personId) personIds.add(m.personId);
    }
  }
  // "já" ukazující na neexistující osobu je horší než nevyplněné
  if (s.settings.meId && !s.people.some((p) => p.id === s.settings.meId)) delete s.settings.meId;
  return s;
}

export function load() {
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    state = migrate(JSON.parse(raw));
  } catch (err) {
    if (err.code !== 'ENOENT') {
      // Poškozený soubor neztrácíme – odložíme ho stranou a začneme znovu
      const backup = DATA_FILE + '.corrupt-' + Date.now();
      try { fs.copyFileSync(DATA_FILE, backup); } catch {}
      console.error('data.json se nepodařilo načíst, záloha v', backup, err.message);
    }
    state = emptyState();
  }
  return state;
}

/** Nahradí celý stav (import zálohy). */
export function replaceState(next) {
  state = migrate(next);
  return state;
}

/** Atomický zápis: temp soubor + rename, ať OneDrive/pád aplikace nerozbije data. */
function writeNow() {
  const tmp = DATA_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmp, DATA_FILE);
}

/**
 * Zapisuje hned a synchronně – soubor má jednotky kilobajtů a odpověď 200
 * tak nikdy netvrdí víc, než co je na disku. Vrací chybu, aby ji volající uměl ohlásit.
 */
export function save() {
  try {
    writeNow();
    return null;
  } catch (err) {
    console.error('Uložení data.json selhalo:', err.message);
    return err;
  }
}

export function flushSync() {
  save();
}

export function getState() {
  return state;
}

export function findEvent(id) {
  return state.events.find((e) => e.id === id) ?? null;
}
