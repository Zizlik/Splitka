import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  load,
  save,
  flushSync,
  getState,
  findEvent,
  replaceState,
  migrate,
  DEFAULT_RATES,
  UPLOADS_DIR,
  DATA_DIR,
} from './store.mjs';
import { ocrReceipt, OcrError } from './ocr.mjs';
import { cnbRates } from './rates.mjs';
import {
  loadAuth,
  createInvite,
  revokeInvites,
  redeemInvite,
  personIdFromSession,
  endSession,
  listDevices,
  removeDevice,
  revokeEverything,
  accountStats,
  forgetPerson,
} from './auth.mjs';
import { loadActivity, logActivity, listActivity, forgetEvent, diffExpense, money } from './activity.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// .env načteme ručně, ať nepotřebujeme závislost
const envPath = path.join(__dirname, '..', '.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const PORT = Number(process.env.PORT) || 3001;
const APP_PASSWORD = process.env.APP_PASSWORD || '';
const SESSION_TOKEN = crypto.randomBytes(32).toString('hex');

load();
loadAuth();
loadActivity();
const app = express();

// ---------- jednoduché přihlášení (jen když je nastaveno APP_PASSWORD) ----------

function readCookie(req, name) {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return null;
}

/** Majitel: zná APP_PASSWORD. Bez nastaveného hesla je majitelem každý (lokální provoz). */
function isOwner(req) {
  if (!APP_PASSWORD) return true;
  const token = readCookie(req, 'splitka_session');
  if (!token || token.length !== SESSION_TOKEN.length) return false;
  return crypto.timingSafeEqual(Buffer.from(token), Buffer.from(SESSION_TOKEN));
}

/**
 * Přihlášený člen: cookie splitka_user drží token relace zařízení.
 * Ověřuje se proti data/auth.json, ne proti data.json – tokeny se tak
 * nedostanou ani do /api/state, ani do zálohy.
 */
function personFromRequest(req) {
  const token = readCookie(req, 'splitka_user');
  if (!token) return null;
  const personId = personIdFromSession(token);
  if (!personId) return null;
  return getState().people.find((p) => p.id === personId) ?? null;
}

/** Kdo právě mění data – do žurnálu se zapisuje jméno, ne token. */
function actorOf(req) {
  const person = personFromRequest(req);
  if (person) return { actorName: person.name, actorPersonId: person.id };
  return { actorName: 'Majitel', actorPersonId: null };
}

/** 'owner' | 'member' | 'none' */
function roleOf(req) {
  if (isOwner(req)) return 'owner';
  return personFromRequest(req) ? 'member' : 'none';
}

function isAuthed(req) {
  return roleOf(req) !== 'none';
}

// Ověření přihlášení musí předcházet parsování těla, jinak by nepřihlášený
// odesílatel protlačil serverem 25 MB JSONu na každý požadavek.
const PUBLIC_PATHS = new Set(['/api/login', '/api/me', '/api/join', '/api/logout']);

/**
 * Věci, které smí jen majitel: nastavení, správa adresáře a cokoli, co umí
 * nevratně zničit data. Kamarád s pozvánkou má zapisovat útraty, ne mazat akce.
 */
function isOwnerOnly(method, path) {
  if (path === '/api/settings' || path === '/api/import' || path === '/api/wipe' || path === '/api/export') return true;
  if (path.startsWith('/api/storage')) return true;
  if (path.startsWith('/api/devices')) return true;
  if (path.startsWith('/api/people')) return method !== 'GET';
  if (/^\/api\/events\/[^/]+$/.test(path) && method === 'DELETE') return true;
  return false;
}

app.use((req, res, next) => {
  if (!req.path.startsWith('/api') && !req.path.startsWith('/uploads')) return next();
  if (PUBLIC_PATHS.has(req.path)) return next();
  const role = roleOf(req);
  if (role === 'none') return res.status(401).json({ error: 'Přihlas se.' });
  if (role !== 'owner' && isOwnerOnly(req.method, req.path)) {
    return res.status(403).json({ error: 'Tohle může měnit jen majitel aplikace.', code: 'owner_only' });
  }
  req.role = role;
  next();
});

// Velké tělo potřebují jen fotky účtenek; ostatní API si vystačí s pár kilobajty.
const jsonSmall = express.json({ limit: '200kb' });
const jsonImage = express.json({ limit: '25mb' });
const BIG_BODY = new Set(['/api/ocr', '/api/upload', '/api/import']);
app.use((req, res, next) => (BIG_BODY.has(req.path) ? jsonImage(req, res, next) : jsonSmall(req, res, next)));

app.post('/api/login', (req, res) => {
  const password = String(req.body?.password ?? '');
  if (!APP_PASSWORD) return res.json({ ok: true });
  const expected = Buffer.from(APP_PASSWORD);
  const got = Buffer.from(password);
  const match = expected.length === got.length && crypto.timingSafeEqual(expected, got);
  if (!match) return res.status(401).json({ error: 'Špatné heslo.' });
  // Secure přidáme, jen když požadavek dorazil po HTTPS – na holém http v LAN by
  // prohlížeč cookie se Secure zahodil a přihlášení by nikdy neprošlo.
  const https = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.setHeader(
    'Set-Cookie',
    `splitka_session=${SESSION_TOKEN}; HttpOnly; Path=/; SameSite=Lax; Max-Age=2592000${https ? '; Secure' : ''}`,
  );
  res.json({ ok: true });
});

app.get('/api/me', (req, res) => {
  const role = roleOf(req);
  const person = role === 'member' ? personFromRequest(req) : null;
  res.json({
    authRequired: Boolean(APP_PASSWORD),
    authed: role !== 'none',
    role,
    ocrConfigured: Boolean(process.env.MISTRAL_API_KEY),
    ...(person ? { person: { id: person.id, name: person.name, color: person.color, ...(person.photo ? { photo: person.photo } : {}) } } : {}),
  });
});

/** Krátký popis zařízení pro seznam přihlášení – nic osobního, jen z User-Agentu. */
function deviceLabel(ua = '') {
  const os = /Android/i.test(ua) ? 'Android' : /iPhone|iPad|iOS/i.test(ua) ? 'iPhone' : /Windows/i.test(ua) ? 'Windows' : /Mac/i.test(ua) ? 'Mac' : 'zařízení';
  const br = /Edg/i.test(ua) ? 'Edge' : /Chrome/i.test(ua) ? 'Chrome' : /Firefox/i.test(ua) ? 'Firefox' : /Safari/i.test(ua) ? 'Safari' : 'prohlížeč';
  return `${br} na ${os}`;
}

function setSessionCookie(req, res, name, value, maxAgeSec) {
  const https = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.setHeader(
    'Set-Cookie',
    `${name}=${value}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAgeSec}${https ? '; Secure' : ''}`,
  );
}

/** Vykoupení osobní pozvánky – token dorazí z fragmentu URL, nikdy z GET dotazu. */
app.post('/api/join', (req, res) => {
  const result = redeemInvite(String(req.body?.token ?? ''), deviceLabel(req.headers['user-agent']));
  if (!result) {
    return res.status(401).json({ error: 'Pozvánka je neplatná, už použitá, nebo jí vypršela platnost. Popros o novou.' });
  }
  const person = getState().people.find((p) => p.id === result.personId);
  if (!person) return res.status(404).json({ error: 'Osoba už v adresáři není.' });
  setSessionCookie(req, res, 'splitka_user', result.sessionToken, 180 * 24 * 60 * 60);
  res.json({ ok: true, person: { id: person.id, name: person.name, color: person.color } });
});

app.post('/api/logout', (req, res) => {
  const token = readCookie(req, 'splitka_user');
  if (token) endSession(token);
  res.setHeader('Set-Cookie', [
    'splitka_user=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0',
    'splitka_session=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0',
  ]);
  res.json({ ok: true });
});

// ---------- validace ----------

const CURRENCIES = ['CZK', 'EUR', 'USD', 'GBP', 'PLN', 'HUF', 'CHF'];
const CATEGORIES = ['nakup', 'jidlo', 'doprava', 'ubytovani', 'zabava', 'jine'];
const SPLIT_TYPES = ['equal', 'percent', 'weights', 'exact', 'items'];

function bad(res, message) {
  return res.status(400).json({ error: message });
}

/**
 * Uloží stav a odpoví. Když zápis selže (plný disk, zamčený soubor),
 * klient se to dozví místo falešného „uloženo“.
 */
function saved(res, payload) {
  const err = save();
  if (err) {
    return res.status(500).json({ error: 'Změnu se nepodařilo uložit na disk: ' + err.message });
  }
  return res.json(payload);
}

function cleanString(v, maxLen = 200) {
  return String(v ?? '').trim().slice(0, maxLen);
}

/** Jen holé jméno souboru z /uploads – žádné lomítka ani cesty ven. */
function cleanPhoto(v) {
  const name = cleanString(v, 100);
  return /^[\w.-]+$/.test(name) ? name : '';
}

function isDate(v) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(v ?? ''));
}

/** Nepovinné textové pole: prázdná hodnota klíč z objektu odebere. */
function setOptional(target, key, value, maxLen) {
  const clean = cleanString(value, maxLen);
  if (clean) target[key] = clean;
  else delete target[key];
}

/** Nezáporná částka v haléřích – pro vyrovnání a ceny položek. */
function isMinor(v) {
  return Number.isSafeInteger(v) && v >= 0;
}

/** Částka útraty: smí být i záporná (refundace, vratná záloha), nikdy ale nula. */
function isAmount(v) {
  return Number.isSafeInteger(v) && v !== 0 && Math.abs(v) <= 1e12;
}

/** Zvaliduje a normalizuje útratu z requestu; vrací {expense} nebo {error}. */
function parseExpense(body, event, existingId = null) {
  const title = cleanString(body.title);
  if (!title) return { error: 'Chybí název útraty.' };
  const amount = body.amount;
  if (!isAmount(amount)) return { error: 'Zadej platnou částku (nula neprojde).' };
  const category = CATEGORIES.includes(body.category) ? body.category : 'jine';
  const memberIds = new Set(event.members.map((m) => m.id));
  if (!memberIds.has(body.payerId)) return { error: 'Neplatný plátce.' };
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(body.date ?? '')) ? body.date : new Date().toISOString().slice(0, 10);
  const splitType = SPLIT_TYPES.includes(body.splitType) ? body.splitType : 'equal';

  // měna útraty + kurz na hlavní měnu akce
  const currency = CURRENCIES.includes(body.currency) ? body.currency : event.currency;
  let rate = 1;
  if (currency !== event.currency) {
    // zaokrouhlení musí proběhnout PŘED kontrolou, jinak by se kurz 0,00004 uložil jako 0
    rate = Math.round(Number(body.rate) * 10000) / 10000;
    if (!Number.isFinite(rate) || rate <= 0 || rate > 100000) {
      return { error: 'Zadej platný kurz na hlavní měnu akce (nejméně 0,0001).' };
    }
  }

  const participants = Array.isArray(body.participants)
    ? [...new Set(body.participants.filter((id) => memberIds.has(id)))]
    : [];
  if (participants.length === 0) return { error: 'Vyber, mezi koho se útrata dělí.' };

  let splitValues;
  if (splitType === 'percent' || splitType === 'weights' || splitType === 'exact') {
    splitValues = {};
    for (const id of participants) {
      const v = Number(body.splitValues?.[id] ?? 0);
      if (!Number.isFinite(v)) return { error: 'Neplatné hodnoty rozdělení.' };
      // procenta a podíly musí být nezáporné; u přesných částek dává záporná hodnota
      // smysl (refundace), znaménko pak hlídá kontrola součtu s celkem
      if (splitType !== 'exact' && v < 0) return { error: 'Procenta ani podíly nemůžou být záporné.' };
      splitValues[id] = splitType === 'exact' ? Math.round(v) : v;
    }
    const sum = Object.values(splitValues).reduce((a, b) => a + b, 0);
    if (splitType !== 'exact' && sum <= 0) return { error: 'Rozdělení nesmí být samé nuly.' };
    if (splitType === 'exact' && sum !== amount) {
      return { error: 'Součet přesných částek nesedí s celkovou částkou.' };
    }
    if (splitType === 'percent' && Math.abs(sum - 100) > 0.01) {
      return { error: 'Procenta musí dávat dohromady 100.' };
    }
  }

  let items;
  if (splitType === 'items') {
    if (!Array.isArray(body.items) || body.items.length === 0) {
      return { error: 'Položkové rozdělení potřebuje aspoň jednu položku.' };
    }
    items = [];
    for (const raw of body.items) {
      const name = cleanString(raw?.name, 120);
      if (!name) continue;
      const totalPrice = raw?.totalPrice;
      if (!Number.isSafeInteger(totalPrice)) return { error: `Položka „${name}“ má neplatnou cenu.` };
      // v běžné útratě nedává záporná položka smysl; u refundace ano
      if (amount > 0 && totalPrice < 0) return { error: `Položka „${name}“ nemůže mít zápornou cenu.` };
      const owners = Array.isArray(raw?.memberIds) ? raw.memberIds.filter((id) => memberIds.has(id)) : [];
      items.push({
        id: cleanString(raw?.id, 40) || crypto.randomUUID(),
        name,
        quantity: Number(raw?.quantity) > 0 ? Number(raw.quantity) : 1,
        totalPrice,
        memberIds: [...new Set(owners)],
      });
    }
    if (items.length === 0) return { error: 'Položkové rozdělení potřebuje aspoň jednu položku.' };
  }

  const receiptImage = cleanString(body.receiptImage, 100);
  return {
    expense: {
      id: existingId ?? crypto.randomUUID(),
      title,
      category,
      amount,
      currency,
      rate,
      payerId: body.payerId,
      date,
      splitType,
      participants,
      ...(splitValues ? { splitValues } : {}),
      ...(items ? { items } : {}),
      ...(body.note ? { note: cleanString(body.note, 500) } : {}),
      ...(receiptImage && /^[\w.-]+$/.test(receiptImage) ? { receiptImage } : {}),
      createdAt: new Date().toISOString(),
    },
  };
}

// ---------- API: akce ----------

app.get('/api/state', (req, res) => {
  const state = getState();
  if (req.role === 'owner') return res.json(state);
  // Kamarád vidí jen akce, ve kterých je – do cizí dovolené mu nic není.
  const me = personFromRequest(req);
  const events = me ? state.events.filter((ev) => ev.members.some((m) => m.personId === me.id)) : [];
  res.json({ ...state, events });
});

// ---------- API: zaznamenané platby (vyrovnání dluhů) ----------

app.post('/api/events/:id/settlements', (req, res) => {
  const event = findEvent(req.params.id);
  if (!event) return res.status(404).json({ error: 'Akce nenalezena.' });
  const ids = new Set(event.members.map((m) => m.id));
  const { fromId, toId } = req.body ?? {};
  if (!ids.has(fromId) || !ids.has(toId)) return bad(res, 'Neplatný odesílatel nebo příjemce.');
  if (fromId === toId) return bad(res, 'Sám sobě posílat nemusíš.');
  const amount = req.body?.amount;
  if (!isMinor(amount) || amount <= 0) return bad(res, 'Zadej kladnou částku.');

  const settlement = {
    id: crypto.randomUUID(),
    fromId,
    toId,
    amount,
    date: isDate(req.body?.date) ? req.body.date : new Date().toISOString().slice(0, 10),
    ...(cleanString(req.body?.note, 200) ? { note: cleanString(req.body.note, 200) } : {}),
    createdAt: new Date().toISOString(),
  };
  if (!Array.isArray(event.settlements)) event.settlements = [];
  event.settlements.unshift(settlement);

  const nameOf = (id) => event.members.find((m) => m.id === id)?.name ?? '?';
  logActivity({
    ...actorOf(req),
    action: 'settlement.add',
    subject: `${nameOf(fromId)} → ${nameOf(toId)}`,
    eventId: event.id,
    eventName: event.name,
    changes: [{ field: 'částka', from: '—', to: money(amount, event.currency) }],
  });
  return saved(res, settlement);
});

app.delete('/api/events/:id/settlements/:sid', (req, res) => {
  const event = findEvent(req.params.id);
  if (!event) return res.status(404).json({ error: 'Akce nenalezena.' });
  const removed = (event.settlements ?? []).find((x) => x.id === req.params.sid);
  if (!removed) return res.status(404).json({ error: 'Platba nenalezena.' });
  event.settlements = event.settlements.filter((x) => x.id !== req.params.sid);
  const nameOf = (id) => event.members.find((m) => m.id === id)?.name ?? '?';
  logActivity({
    ...actorOf(req),
    action: 'settlement.delete',
    subject: `${nameOf(removed.fromId)} → ${nameOf(removed.toId)}`,
    eventId: event.id,
    eventName: event.name,
    changes: [{ field: 'částka', from: money(removed.amount, event.currency), to: '—' }],
  });
  return saved(res, { ok: true });
});

// ---------- API: komentáře u útraty ----------

app.post('/api/events/:id/expenses/:eid/comments', (req, res) => {
  const event = findEvent(req.params.id);
  const expense = event?.expenses.find((e) => e.id === req.params.eid);
  if (!expense) return res.status(404).json({ error: 'Útrata nenalezena.' });
  const text = cleanString(req.body?.text, 800);
  if (!text) return bad(res, 'Napiš text komentáře.');
  const actor = actorOf(req);
  const comment = {
    id: crypto.randomUUID(),
    authorName: actor.actorName,
    ...(actor.actorPersonId ? { authorPersonId: actor.actorPersonId } : {}),
    text,
    createdAt: new Date().toISOString(),
  };
  if (!Array.isArray(expense.comments)) expense.comments = [];
  expense.comments.push(comment);
  logActivity({
    ...actor,
    action: 'comment.add',
    subject: expense.title,
    eventId: event.id,
    eventName: event.name,
    expenseId: expense.id,
    changes: [{ field: 'komentář', from: '—', to: text.slice(0, 80) }],
  });
  return saved(res, comment);
});

app.delete('/api/events/:id/expenses/:eid/comments/:cid', (req, res) => {
  const event = findEvent(req.params.id);
  const expense = event?.expenses.find((e) => e.id === req.params.eid);
  if (!expense) return res.status(404).json({ error: 'Útrata nenalezena.' });
  const before = (expense.comments ?? []).length;
  expense.comments = (expense.comments ?? []).filter((c) => c.id !== req.params.cid);
  if (expense.comments.length === before) return res.status(404).json({ error: 'Komentář nenalezen.' });
  return saved(res, { ok: true });
});

// ---------- API: historie změn ----------

app.get('/api/activity', (req, res) => {
  const state = getState();
  let eventIds = null;
  if (req.role !== 'owner') {
    // kamarád vidí jen dění ve svých akcích
    const me = personFromRequest(req);
    eventIds = me
      ? state.events.filter((ev) => ev.members.some((m) => m.personId === me.id)).map((ev) => ev.id)
      : [];
  }
  const eventId = typeof req.query.eventId === 'string' ? req.query.eventId : undefined;
  const expenseId = typeof req.query.expenseId === 'string' ? req.query.expenseId : undefined;
  res.json({ entries: listActivity({ eventIds, eventId, expenseId, limit: 120 }) });
});

// ---------- API: účty kamarádů ----------

app.post('/api/people/:pid/invite', (req, res) => {
  const person = getState().people.find((p) => p.id === req.params.pid);
  if (!person) return res.status(404).json({ error: 'Osoba nenalezena.' });
  const invite = createInvite(person.id);
  if (!invite) return res.status(500).json({ error: 'Pozvánku se nepodařilo uložit.' });
  // token se vrací jedinkrát; uložený je jen jeho otisk
  res.json({ token: invite.token, expiresAt: invite.expiresAt, person: { id: person.id, name: person.name } });
});

app.delete('/api/people/:pid/invite', (req, res) => {
  res.json({ revoked: revokeInvites(req.params.pid) });
});

app.get('/api/devices', (req, res) => {
  res.json({ devices: listDevices(), stats: accountStats() });
});

app.delete('/api/devices/:id', (req, res) => {
  if (!removeDevice(req.params.id)) return res.status(404).json({ error: 'Zařízení nenalezeno.' });
  res.json({ ok: true });
});

app.post('/api/devices/revoke-all', (req, res) => {
  res.json({ epoch: revokeEverything() });
});

app.post('/api/events', (req, res) => {
  const name = cleanString(req.body?.name, 80);
  if (!name) return bad(res, 'Zadej název akce.');
  const state = getState();
  const event = {
    id: crypto.randomUUID(),
    name,
    emoji: cleanString(req.body?.emoji, 8) || '🎒',
    currency: CURRENCIES.includes(req.body?.currency) ? req.body.currency : state.settings.defaultCurrency,
    members: [],
    expenses: [],
    createdAt: new Date().toISOString(),
    ...(cleanString(req.body?.place, 80) ? { place: cleanString(req.body.place, 80) } : {}),
    ...(isDate(req.body?.startDate) ? { startDate: req.body.startDate } : {}),
    ...(isDate(req.body?.endDate) ? { endDate: req.body.endDate } : {}),
  };
  state.events.unshift(event);
  logActivity({ ...actorOf(req), action: 'event.add', subject: event.name, eventId: event.id, eventName: event.name });
  return saved(res, event);
});

app.patch('/api/events/:id', (req, res) => {
  const event = findEvent(req.params.id);
  if (!event) return res.status(404).json({ error: 'Akce nenalezena.' });
  if (req.body?.name !== undefined) {
    const name = cleanString(req.body.name, 80);
    if (!name) return bad(res, 'Zadej název akce.');
    event.name = name;
  }
  if (req.body?.emoji !== undefined) event.emoji = cleanString(req.body.emoji, 8) || event.emoji;
  if (req.body?.place !== undefined) setOptional(event, 'place', req.body.place, 80);
  if (req.body?.note !== undefined) setOptional(event, 'note', req.body.note, 1000);
  for (const key of ['startDate', 'endDate']) {
    if (req.body?.[key] === undefined) continue;
    if (isDate(req.body[key])) event[key] = req.body[key];
    else if (cleanString(req.body[key]) === '') delete event[key];
    else return bad(res, 'Neplatné datum.');
  }
  if (event.startDate && event.endDate && event.startDate > event.endDate) {
    return bad(res, 'Konec akce nemůže být dřív než začátek.');
  }
  if (req.body?.archived !== undefined) {
    if (req.body.archived) event.archived = true;
    else delete event.archived;
  }
  if (req.body?.currency !== undefined && req.body.currency !== event.currency) {
    if (!CURRENCIES.includes(req.body.currency)) return bad(res, 'Neznámá měna.');
    // Kurzy jsou uložené u jednotlivých útrat vůči hlavní měně; její změna by je
    // tiše znehodnotila (útrata 1 000 Kč by se počítala jako 1 000 EUR).
    if (event.expenses.length > 0) {
      return bad(res, 'Hlavní měnu akce už nejde změnit – jsou v ní zapsané útraty. Založ novou akci.');
    }
    event.currency = req.body.currency;
  }
  return saved(res, event);
});

app.delete('/api/events/:id', (req, res) => {
  const state = getState();
  const idx = state.events.findIndex((e) => e.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Akce nenalezena.' });
  const removedEvent = state.events[idx];
  state.events.splice(idx, 1);
  forgetEvent(removedEvent.id);
  logActivity({ ...actorOf(req), action: 'event.delete', subject: removedEvent.name });
  return saved(res, { ok: true });
});

// ---------- API: členové ----------

app.post('/api/events/:id/members', (req, res) => {
  const state = getState();
  const event = findEvent(req.params.id);
  if (!event) return res.status(404).json({ error: 'Akce nenalezena.' });

  // Člena lze převzít z adresáře (personId) nebo zadat ručně.
  const person = req.body?.personId ? state.people.find((p) => p.id === req.body.personId) : null;
  if (req.body?.personId && !person) return bad(res, 'Osoba v adresáři nenalezena.');
  if (person && event.members.some((m) => m.personId === person.id)) {
    return bad(res, `${person.name} už je v této akci.`);
  }

  const name = cleanString(req.body?.name, 60) || person?.name || '';
  if (!name) return bad(res, 'Zadej jméno.');
  const member = {
    id: crypto.randomUUID(),
    ...(person ? { personId: person.id } : {}),
    name,
    // Účet se do akce kopíruje, ne odkazuje: pozdější změna v adresáři nesmí
    // přepsat účet, na který se v už vyrovnané akci posílaly peníze.
    bankAccount: cleanString(req.body?.bankAccount ?? person?.bankAccount, 60),
    color: cleanString(req.body?.color, 20) || person?.color || '#0e7490',
    ...(cleanPhoto(req.body?.photo ?? person?.photo) ? { photo: cleanPhoto(req.body?.photo ?? person?.photo) } : {}),
  };
  event.members.push(member);

  logActivity({
    ...actorOf(req),
    action: 'member.add',
    subject: member.name,
    eventId: event.id,
    eventName: event.name,
  });

  // Nový člověk se na přání rovnou zapíše do adresáře, ať ho příště jen vybereš.
  if (!person && req.body?.saveToDirectory) {
    const created = {
      id: crypto.randomUUID(),
      name: member.name,
      bankAccount: member.bankAccount,
      color: member.color,
      createdAt: new Date().toISOString(),
    };
    state.people.push(created);
    member.personId = created.id;
  }
  return saved(res, member);
});

app.patch('/api/events/:id/members/:mid', (req, res) => {
  const event = findEvent(req.params.id);
  const member = event?.members.find((m) => m.id === req.params.mid);
  if (!member) return res.status(404).json({ error: 'Člen nenalezen.' });
  const nameBefore = member.name;
  if (req.body?.name !== undefined) {
    const name = cleanString(req.body.name, 60);
    if (!name) return bad(res, 'Zadej jméno.');
    member.name = name;
  }
  const accountBefore = member.bankAccount ?? '';
  if (req.body?.bankAccount !== undefined) member.bankAccount = cleanString(req.body.bankAccount, 60);
  if (req.body?.photo !== undefined) {
    const photo = cleanPhoto(req.body.photo);
    if (photo) member.photo = photo;
    else delete member.photo;
  }
  const memberChanges = [];
  if (nameBefore !== member.name) memberChanges.push({ field: 'jméno', from: nameBefore, to: member.name });
  if (accountBefore !== (member.bankAccount ?? ''))
    memberChanges.push({ field: 'účet', from: accountBefore || '—', to: member.bankAccount || '—' });
  if (memberChanges.length) {
    logActivity({
      ...actorOf(req),
      action: 'member.edit',
      subject: member.name,
      eventId: event.id,
      eventName: event.name,
      changes: memberChanges,
    });
  }
  return saved(res, member);
});

app.delete('/api/events/:id/members/:mid', (req, res) => {
  const event = findEvent(req.params.id);
  if (!event) return res.status(404).json({ error: 'Akce nenalezena.' });
  const member = event.members.find((m) => m.id === req.params.mid);
  if (!member) return res.status(404).json({ error: 'Člen nenalezen.' });
  const used = event.expenses.some(
    (e) =>
      e.payerId === member.id ||
      e.participants.includes(member.id) ||
      (e.items ?? []).some((it) => it.memberIds.includes(member.id)),
  );
  if (used) {
    return res.status(409).json({ error: 'Člen má útraty, nejde smazat. Nejdřív uprav jeho útraty.' });
  }
  event.members = event.members.filter((m) => m.id !== member.id);
  logActivity({
    ...actorOf(req),
    action: 'member.remove',
    subject: member.name,
    eventId: event.id,
    eventName: event.name,
  });
  return saved(res, { ok: true });
});

// ---------- API: adresář lidí ----------

app.post('/api/people', (req, res) => {
  const state = getState();
  const name = cleanString(req.body?.name, 60);
  if (!name) return bad(res, 'Zadej jméno.');
  const person = {
    id: crypto.randomUUID(),
    name,
    bankAccount: cleanString(req.body?.bankAccount, 60),
    color: cleanString(req.body?.color, 20) || '#0e7490',
    ...(cleanPhoto(req.body?.photo) ? { photo: cleanPhoto(req.body.photo) } : {}),
    ...(cleanString(req.body?.note, 300) ? { note: cleanString(req.body.note, 300) } : {}),
    createdAt: new Date().toISOString(),
  };
  state.people.push(person);
  return saved(res, person);
});

app.patch('/api/people/:pid', (req, res) => {
  const state = getState();
  const person = state.people.find((p) => p.id === req.params.pid);
  if (!person) return res.status(404).json({ error: 'Osoba nenalezena.' });
  if (req.body?.name !== undefined) {
    const name = cleanString(req.body.name, 60);
    if (!name) return bad(res, 'Zadej jméno.');
    person.name = name;
  }
  if (req.body?.bankAccount !== undefined) person.bankAccount = cleanString(req.body.bankAccount, 60);
  if (req.body?.color !== undefined) person.color = cleanString(req.body.color, 20) || person.color;
  if (req.body?.note !== undefined) setOptional(person, 'note', req.body.note, 300);
  if (req.body?.photo !== undefined) {
    const photo = cleanPhoto(req.body.photo);
    if (photo) person.photo = photo;
    else delete person.photo;
  }

  // Do akcí se změna promítne, jen když si o to uživatel řekne – jinak by se
  // přepsal účet, na který se ve staré akci už poslaly peníze.
  let updatedEvents = 0;
  if (req.body?.applyToEvents) {
    for (const ev of state.events) {
      for (const m of ev.members) {
        if (m.personId !== person.id) continue;
        m.name = person.name;
        m.bankAccount = person.bankAccount;
        if (person.photo) m.photo = person.photo;
        else delete m.photo;
        updatedEvents++;
      }
    }
  }
  return saved(res, { person, updatedMembers: updatedEvents });
});

app.delete('/api/people/:pid', (req, res) => {
  const state = getState();
  const person = state.people.find((p) => p.id === req.params.pid);
  if (!person) return res.status(404).json({ error: 'Osoba nenalezena.' });
  const usedIn = state.events.filter((ev) => ev.members.some((m) => m.personId === person.id));
  if (usedIn.length > 0 && !req.body?.force) {
    return res.status(409).json({
      error: `${person.name} je v ${usedIn.length}× akci (${usedIn.map((e) => e.name).join(', ')}). Smazáním z adresáře se akce nezmění.`,
      code: 'in_use',
      events: usedIn.map((e) => e.name),
    });
  }
  // Členové v akcích zůstanou i s účtem, jen ztratí vazbu na adresář.
  for (const ev of state.events) {
    for (const m of ev.members) if (m.personId === person.id) delete m.personId;
  }
  state.people = state.people.filter((p) => p.id !== person.id);
  if (state.settings.meId === person.id) delete state.settings.meId;
  // se smazanou osobou musí zmizet i její přihlášení a nevykoupené pozvánky
  forgetPerson(person.id);
  return saved(res, { ok: true });
});

// ---------- API: kurzy ČNB ----------

app.get('/api/rates', async (req, res) => {
  const date = isDate(req.query.date) ? req.query.date : new Date().toISOString().slice(0, 10);
  try {
    const { validFor, rates } = await cnbRates(date);
    res.json({ source: 'cnb', requested: date, validFor, rates });
  } catch (err) {
    // offline / ČNB nedostupná -> záložní kurzovník z nastavení
    res.json({ source: 'fallback', requested: date, validFor: null, rates: getState().settings.rates });
  }
});

// ---------- API: nastavení ----------

app.patch('/api/settings', (req, res) => {
  const state = getState();
  const s = state.settings;
  if (req.body?.meId !== undefined) {
    if (req.body.meId === null || req.body.meId === '') delete s.meId;
    else if (state.people.some((p) => p.id === req.body.meId)) s.meId = req.body.meId;
    else return bad(res, 'Osoba v adresáři nenalezena.');
  }
  if (req.body?.defaultCurrency !== undefined) {
    if (!CURRENCIES.includes(req.body.defaultCurrency)) return bad(res, 'Neznámá měna.');
    s.defaultCurrency = req.body.defaultCurrency;
  }
  if (req.body?.rateMarkupPct !== undefined) {
    const v = Math.round(Number(req.body.rateMarkupPct) * 100) / 100;
    if (!Number.isFinite(v) || v < 0 || v > 20) return bad(res, 'Přirážka musí být 0–20 %.');
    s.rateMarkupPct = v;
  }
  if (req.body?.rates !== undefined) {
    if (typeof req.body.rates !== 'object' || req.body.rates === null) return bad(res, 'Neplatné kurzy.');
    const next = { ...s.rates };
    for (const [code, value] of Object.entries(req.body.rates)) {
      if (!CURRENCIES.includes(code)) return bad(res, `Neznámá měna ${code}.`);
      const v = Math.round(Number(value) * 10000) / 10000;
      if (!Number.isFinite(v) || v <= 0 || v > 100000) return bad(res, `Neplatný kurz u ${code}.`);
      next[code] = v;
    }
    if (next.CZK !== 1) return bad(res, 'Kurz CZK musí zůstat 1 – je to referenční měna kurzovníku.');
    s.rates = next;
  }
  return saved(res, s);
});

// ---------- API: správa dat ----------

/** Ochranné okno: čerstvě nahraná fotka může patřit k rozdělanému formuláři. */
const ORPHAN_GRACE_MS = 24 * 60 * 60 * 1000;

/** Fotky účtenek, na které už neodkazuje žádná útrata a jsou starší než ochranné okno. */
function orphanedUploads() {
  const referenced = new Set();
  const state = getState();
  for (const ev of state.events) {
    for (const e of ev.expenses) if (e.receiptImage) referenced.add(e.receiptImage);
    // profilové fotky členů nejsou účtenky – úklid je musí nechat být
    for (const m of ev.members) if (m.photo) referenced.add(m.photo);
  }
  for (const p of state.people) if (p.photo) referenced.add(p.photo);
  let files = [];
  try {
    files = fs.readdirSync(UPLOADS_DIR);
  } catch {
    return [];
  }
  const cutoff = Date.now() - ORPHAN_GRACE_MS;
  return files.filter((f) => {
    if (referenced.has(f)) return false;
    try {
      // podle mtime, ne podle jména v souboru – jméno se dá podvrhnout
      return fs.statSync(path.join(UPLOADS_DIR, f)).mtimeMs < cutoff;
    } catch {
      return false;
    }
  });
}

/** Zálohy před importem/smazáním se hromadí – necháváme jen pár posledních. */
function pruneBackups(keep = 5) {
  try {
    const backups = fs
      .readdirSync(DATA_DIR)
      .filter((f) => /^data\.(before-import|before-wipe|corrupt)-\d+\.json$/.test(f))
      .sort();
    for (const f of backups.slice(0, Math.max(0, backups.length - keep))) {
      try {
        fs.unlinkSync(path.join(DATA_DIR, f));
      } catch {}
    }
  } catch {}
}

/** Odloží stranou aktuální data.json, ať jde omyl vzít zpět. */
function backupData(tag) {
  try {
    fs.copyFileSync(path.join(DATA_DIR, 'data.json'), path.join(DATA_DIR, `data.${tag}-${Date.now()}.json`));
    pruneBackups();
  } catch (err) {
    if (err.code !== 'ENOENT') console.error(`Záloha (${tag}) selhala:`, err.message);
  }
}

function dirSize(dir) {
  let total = 0;
  try {
    for (const f of fs.readdirSync(dir)) {
      try {
        total += fs.statSync(path.join(dir, f)).size;
      } catch {}
    }
  } catch {}
  return total;
}

app.get('/api/storage', (req, res) => {
  const state = getState();
  let dataBytes = 0;
  try {
    dataBytes = fs.statSync(path.join(DATA_DIR, 'data.json')).size;
  } catch {}
  const orphans = orphanedUploads();
  res.json({
    events: state.events.length,
    expenses: state.events.reduce((a, e) => a + e.expenses.length, 0),
    people: state.people.length,
    dataBytes,
    uploadsBytes: dirSize(UPLOADS_DIR),
    orphanCount: orphans.length,
    orphanBytes: orphans.reduce((a, f) => {
      try {
        return a + fs.statSync(path.join(UPLOADS_DIR, f)).size;
      } catch {
        return a;
      }
    }, 0),
  });
});

app.post('/api/storage/cleanup', (req, res) => {
  const orphans = orphanedUploads();
  let removed = 0;
  for (const f of orphans) {
    try {
      fs.unlinkSync(path.join(UPLOADS_DIR, f));
      removed++;
    } catch (err) {
      console.error('Nepodařilo se smazat', f, err.message);
    }
  }
  res.json({ removed, failed: orphans.length - removed });
});

app.get('/api/export', (req, res) => {
  const stamp = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="splitka-zaloha-${stamp}.json"`);
  res.send(JSON.stringify(getState(), null, 2));
});

/**
 * Projede útraty importovaného souboru a vyhodí ty, které by rozbily výpočty
 * (chybí částka, plátce mimo členy, neznámý typ dělení). Vrací počet vyhozených –
 * tiché zahození by z rozbité zálohy udělalo nesmyslné bilance.
 */
function sanitizeImported(state) {
  let dropped = 0;
  for (const ev of state.events) {
    const memberIds = new Set(ev.members.map((m) => m.id));
    ev.expenses = ev.expenses.filter((e) => {
      const ok =
        e &&
        typeof e === 'object' &&
        isMinor(e.amount) &&
        e.amount > 0 &&
        memberIds.has(e.payerId) &&
        SPLIT_TYPES.includes(e.splitType) &&
        Array.isArray(e.participants) &&
        e.participants.some((id) => memberIds.has(id));
      if (!ok) dropped++;
      return ok;
    });
    // účastníci, kteří v akci už nejsou, by zkreslili podíly
    for (const e of ev.expenses) e.participants = e.participants.filter((id) => memberIds.has(id));
  }
  return dropped;
}

app.post('/api/import', (req, res) => {
  const incoming = req.body?.data;
  if (!incoming || typeof incoming !== 'object' || !Array.isArray(incoming.events)) {
    return bad(res, 'Tohle nevypadá jako záloha Splitky (chybí seznam akcí).');
  }
  backupData('before-import');
  const next = replaceState(incoming);
  const dropped = sanitizeImported(next);
  return saved(res, { events: next.events.length, people: next.people.length, dropped });
});

app.post('/api/wipe', (req, res) => {
  if (req.body?.confirm !== 'SMAZAT VŠE') {
    return bad(res, 'Pro smazání všech dat je potřeba potvrzení.');
  }
  const keep = getState().settings;
  backupData('before-wipe');
  // Kurzy a volba „kdo jsem já“ nejsou data akcí – po vyčištění dávají dál smysl,
  // až na odkaz na osobu, kterou právě mažeme.
  replaceState({ events: [], people: [], settings: { ...keep, meId: undefined } });
  return saved(res, { ok: true });
});

// ---------- API: útraty ----------

app.post('/api/events/:id/expenses', (req, res) => {
  const event = findEvent(req.params.id);
  if (!event) return res.status(404).json({ error: 'Akce nenalezena.' });
  const parsed = parseExpense(req.body ?? {}, event);
  if (parsed.error) return bad(res, parsed.error);
  event.expenses.unshift(parsed.expense);
  logActivity({
    ...actorOf(req),
    action: 'expense.add',
    subject: parsed.expense.title,
    eventId: event.id,
    eventName: event.name,
    expenseId: parsed.expense.id,
  });
  return saved(res, parsed.expense);
});

app.put('/api/events/:id/expenses/:eid', (req, res) => {
  const event = findEvent(req.params.id);
  if (!event) return res.status(404).json({ error: 'Akce nenalezena.' });
  const idx = event.expenses.findIndex((e) => e.id === req.params.eid);
  if (idx === -1) return res.status(404).json({ error: 'Útrata nenalezena.' });
  const parsed = parseExpense(req.body ?? {}, event, req.params.eid);
  if (parsed.error) return bad(res, parsed.error);
  const previous = event.expenses[idx];
  parsed.expense.createdAt = previous.createdAt;
  // komentáře nejsou součástí formuláře – úprava útraty je nesmí smazat
  if (previous.comments?.length) parsed.expense.comments = previous.comments;
  if (!parsed.expense.receiptImage && previous.receiptImage) {
    parsed.expense.receiptImage = previous.receiptImage;
  }
  const changes = diffExpense(previous, parsed.expense, event.members, event.currency);
  event.expenses[idx] = parsed.expense;
  // úpravu bez skutečné změny do historie nepíšeme, jen by ji zaplevelila
  if (changes.length > 0) {
    logActivity({
      ...actorOf(req),
      action: 'expense.edit',
      subject: parsed.expense.title,
      eventId: event.id,
      eventName: event.name,
      expenseId: parsed.expense.id,
      changes,
    });
  }
  return saved(res, parsed.expense);
});

app.delete('/api/events/:id/expenses/:eid', (req, res) => {
  const event = findEvent(req.params.id);
  if (!event) return res.status(404).json({ error: 'Akce nenalezena.' });
  const removed = event.expenses.find((e) => e.id === req.params.eid);
  if (!removed) return res.status(404).json({ error: 'Útrata nenalezena.' });
  event.expenses = event.expenses.filter((e) => e.id !== req.params.eid);
  logActivity({
    ...actorOf(req),
    action: 'expense.delete',
    subject: removed.title,
    eventId: event.id,
    eventName: event.name,
    changes: [{ field: 'částka', from: money(removed.amount, removed.currency ?? event.currency), to: '—' }],
  });
  return saved(res, { ok: true });
});

// ---------- API: upload fotky bez OCR ----------

function saveImageFromDataUrl(dataUrl) {
  const m = String(dataUrl).match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!m) return null;
  const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
  const file = `r_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(UPLOADS_DIR, file), Buffer.from(m[2], 'base64'));
  return file;
}

app.post('/api/upload', (req, res) => {
  try {
    const file = saveImageFromDataUrl(req.body?.image);
    if (!file) return bad(res, 'Očekávám obrázek jako data URL (jpeg/png/webp).');
    res.json({ file });
  } catch (err) {
    console.error('Upload selhal:', err.message);
    res.status(500).json({ error: 'Uložení fotky selhalo.' });
  }
});

// ---------- API: OCR účtenky ----------

app.post('/api/ocr', async (req, res) => {
  const apiKey = process.env.MISTRAL_API_KEY;
  if (!apiKey) {
    return res.status(503).json({
      error: 'Mistral OCR není nastavené. Doplň MISTRAL_API_KEY do souboru .env a restartuj server.',
      code: 'not_configured',
    });
  }
  const dataUrl = String(req.body?.image ?? '');
  const m = dataUrl.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!m) return bad(res, 'Očekávám obrázek jako data URL (jpeg/png/webp).');

  // uložíme fotku účtenky
  let file = null;
  try {
    file = saveImageFromDataUrl(dataUrl);
  } catch (err) {
    console.error('Uložení účtenky selhalo:', err.message);
    file = null;
  }

  try {
    const { receipt, rawText } = await ocrReceipt(dataUrl, apiKey);
    res.json({ receipt, rawText, file });
  } catch (err) {
    if (err instanceof OcrError) {
      return res.status(502).json({ error: err.message, code: err.code, file });
    }
    console.error('OCR selhalo:', err);
    res.status(500).json({ error: 'Čtení účtenky selhalo, zkus to znovu nebo zadej položky ručně.', file });
  }
});

// ---------- statické soubory ----------

app.use('/uploads', express.static(UPLOADS_DIR, { maxAge: '30d' }));

const distDir = path.join(__dirname, '..', 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get(/^\/(?!api|uploads).*/, (req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

process.on('SIGINT', () => {
  flushSync();
  process.exit(0);
});
process.on('SIGTERM', () => {
  flushSync();
  process.exit(0);
});

app.listen(PORT, () => {
  console.log(`Splitka běží na http://localhost:${PORT}`);
  if (!process.env.MISTRAL_API_KEY) {
    console.log('Pozn.: MISTRAL_API_KEY není nastaven – skenování účtenek bude vypnuté.');
  }
});
