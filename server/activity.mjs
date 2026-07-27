import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './store.mjs';

/**
 * Žurnál změn: kdo, kdy a co změnil.
 *
 * Leží ve vlastním souboru, ne ve `state` – jinak by rostl každou odpovědí
 * /api/state a zbytečně se tahal do telefonu při každém načtení.
 * Drží se posledních MAX záznamů, starší se zahazují.
 */

let FILE = path.join(DATA_DIR, 'activity.json');

/** Testy si přepnou úložiště jinam, ať nesahají na data běžícího serveru. */
export function setActivityFile(p) {
  FILE = p;
}
const MAX = 500;

let log = { version: 1, entries: [] };

export function loadActivity() {
  try {
    const parsed = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    log = { version: 1, entries: Array.isArray(parsed?.entries) ? parsed.entries.filter((e) => e && e.id) : [] };
  } catch (err) {
    if (err.code !== 'ENOENT') console.error('activity.json se nepodařilo načíst:', err.message);
    log = { version: 1, entries: [] };
  }
  return log;
}

function persist() {
  try {
    const tmp = FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(log), 'utf8');
    fs.renameSync(tmp, FILE);
  } catch (err) {
    console.error('Uložení activity.json selhalo:', err.message);
  }
}

/**
 * @param {object} e
 * @param {string} e.actorName    kdo změnu udělal
 * @param {string|null} e.actorPersonId
 * @param {string} e.action       'expense.add' | 'expense.edit' | ...
 * @param {string} e.subject      čeho se to týká (název útraty, jméno člena)
 * @param {string} [e.eventId]
 * @param {string} [e.eventName]
 * @param {{field:string, from:string, to:string}[]} [e.changes]
 */
export function logActivity(e) {
  log.entries.unshift({
    id: crypto.randomUUID(),
    ts: new Date().toISOString(),
    actorName: String(e.actorName ?? 'někdo').slice(0, 60),
    actorPersonId: e.actorPersonId ?? null,
    action: e.action,
    subject: String(e.subject ?? '').slice(0, 120),
    ...(e.eventId ? { eventId: e.eventId, eventName: String(e.eventName ?? '').slice(0, 80) } : {}),
    ...(e.expenseId ? { expenseId: e.expenseId } : {}),
    ...(e.changes?.length ? { changes: e.changes.slice(0, 12) } : {}),
  });
  if (log.entries.length > MAX) log.entries.length = MAX;
  persist();
}

/**
 * @param {object} opts
 * @param {string[]|null} opts.eventIds  null = bez omezení (majitel)
 * @param {string} [opts.eventId]        filtr na jednu akci
 * @param {number} [opts.limit]
 */
export function listActivity({ eventIds = null, eventId, expenseId, limit = 100 } = {}) {
  let out = log.entries;
  if (eventId) out = out.filter((e) => e.eventId === eventId);
  if (expenseId) out = out.filter((e) => e.expenseId === expenseId);
  // kamarád vidí jen dění ve svých akcích; záznamy bez akce (nastavení, adresář) jsou jen pro majitele
  if (eventIds) {
    const allowed = new Set(eventIds);
    out = out.filter((e) => e.eventId && allowed.has(e.eventId));
  }
  return out.slice(0, Math.min(limit, MAX));
}

/** Po smazání akce nemá smysl držet její historii. */
export function forgetEvent(eventId) {
  const before = log.entries.length;
  log.entries = log.entries.filter((e) => e.eventId !== eventId);
  if (before !== log.entries.length) persist();
}

export const money = (minor, currency) =>
  `${(minor / 100).toLocaleString('cs-CZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;

const SPLIT_NAMES = {
  equal: 'rovným dílem',
  percent: 'procenty',
  weights: 'podíly',
  exact: 'přesnými částkami',
  items: 'po položkách',
};

/**
 * Porovná dvě verze útraty a vrátí jen to, co se opravdu změnilo –
 * ať je v historii vidět důvod úpravy, ne jen že „někdo něco uložil“.
 */
export function diffExpense(before, after, members, eventCurrency) {
  const nameOf = (id) => members.find((m) => m.id === id)?.name ?? '?';
  const curB = before.currency ?? eventCurrency;
  const curA = after.currency ?? eventCurrency;
  const changes = [];
  const push = (field, from, to) => {
    if (from !== to) changes.push({ field, from, to });
  };

  push('název', before.title, after.title);
  push('částka', money(before.amount, curB), money(after.amount, curA));
  push('kategorie', before.category, after.category);
  push('datum', before.date, after.date);
  push('platil', nameOf(before.payerId), nameOf(after.payerId));
  push('rozdělení', SPLIT_NAMES[before.splitType] ?? before.splitType, SPLIT_NAMES[after.splitType] ?? after.splitType);
  if (before.rate !== after.rate && (curB !== eventCurrency || curA !== eventCurrency)) {
    push('kurz', String(before.rate ?? 1), String(after.rate ?? 1));
  }
  const namesOf = (ids) => [...ids].map(nameOf).sort().join(', ');
  push('mezi koho', namesOf(before.participants ?? []), namesOf(after.participants ?? []));
  push('počet položek', String((before.items ?? []).length), String((after.items ?? []).length));
  push('poznámka', before.note ?? '', after.note ?? '');
  return changes;
}
