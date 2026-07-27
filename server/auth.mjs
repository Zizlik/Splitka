import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './store.mjs';

/**
 * Účty kamarádů: osobní pozvánka → dlouhodobá relace zařízení.
 *
 * Autentizační materiál žije ZÁMĚRNĚ mimo data.json. Kdyby byl ve `state`,
 * odtekl by přes GET /api/state (klient si tahá celý stav) i do zálohy z
 * /api/export, a podvržený import by dovolil vyrobit si cizí relaci.
 *
 * Ukládají se jen otisky (sha256). Token má tvar `<selector>.<verifier>`:
 * selector slouží k vyhledání záznamu, verifier je vlastní tajemství.
 */

let AUTH_FILE = path.join(DATA_DIR, 'auth.json');

/** Testy si přepnou úložiště jinam, ať nesahají na data běžícího serveru. */
export function setAuthFile(p) {
  AUTH_FILE = p;
}

const INVITE_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const SESSION_TTL_MS = 180 * 24 * 60 * 60 * 1000;
const MAX_SESSIONS_PER_PERSON = 10;

function empty() {
  return { version: 1, epoch: 1, invites: [], sessions: [] };
}

let auth = empty();

export function loadAuth() {
  try {
    const parsed = JSON.parse(fs.readFileSync(AUTH_FILE, 'utf8'));
    auth = {
      version: 1,
      epoch: Number(parsed?.epoch) > 0 ? Number(parsed.epoch) : 1,
      invites: Array.isArray(parsed?.invites) ? parsed.invites.filter((i) => i && typeof i.id === 'string') : [],
      sessions: Array.isArray(parsed?.sessions) ? parsed.sessions.filter((s) => s && typeof s.id === 'string') : [],
    };
  } catch (err) {
    if (err.code !== 'ENOENT') console.error('auth.json se nepodařilo načíst:', err.message);
    auth = empty();
  }
  return auth;
}

function persist() {
  try {
    const tmp = AUTH_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(auth, null, 2), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmp, AUTH_FILE);
    return null;
  } catch (err) {
    console.error('Uložení auth.json selhalo:', err.message);
    return err;
  }
}

const b64 = (buf) => buf.toString('base64url');
const hashOf = (verifier) => crypto.createHash('sha256').update(verifier).digest();

function newToken() {
  const selector = b64(crypto.randomBytes(9));
  const verifier = b64(crypto.randomBytes(32));
  return { selector, verifier, token: `${selector}.${verifier}` };
}

function splitToken(token) {
  if (typeof token !== 'string') return null;
  const dot = token.indexOf('.');
  if (dot < 1 || dot === token.length - 1) return null;
  return { selector: token.slice(0, dot), verifier: token.slice(dot + 1) };
}

/** Porovnání otisků odolné vůči měření času. */
function verifierMatches(verifier, storedHashB64) {
  let stored;
  try {
    stored = Buffer.from(storedHashB64, 'base64');
  } catch {
    return false;
  }
  const got = hashOf(verifier);
  return stored.length === got.length && crypto.timingSafeEqual(stored, got);
}

/** Zahodí prošlé a dávno vykoupené záznamy, ať soubor neroste donekonečna. */
function prune() {
  const now = Date.now();
  const keepUsed = now - 30 * 24 * 60 * 60 * 1000;
  auth.invites = auth.invites.filter((i) => {
    if (i.revokedAt) return false;
    if (i.usedAt) return Date.parse(i.usedAt) > keepUsed;
    return Date.parse(i.expiresAt) > now;
  });
  auth.sessions = auth.sessions.filter((s) => s.epoch === auth.epoch && Date.parse(s.expiresAt) > now);
}

/* ---------------------------------------------------------------- pozvánky */

/** Vytvoří jednorázovou pozvánku. Plaintext token se vrací JEDINKRÁT. */
export function createInvite(personId, ttlMs = INVITE_TTL_MS) {
  prune();
  // starší nevykoupené pozvánky pro tutéž osobu zneplatníme
  for (const i of auth.invites) if (i.personId === personId && !i.usedAt) i.revokedAt = new Date().toISOString();
  const { selector, verifier, token } = newToken();
  const expiresAt = new Date(Date.now() + ttlMs).toISOString();
  auth.invites.push({
    id: selector,
    personId,
    hash: b64(hashOf(verifier)),
    createdAt: new Date().toISOString(),
    expiresAt,
  });
  const err = persist();
  return err ? null : { token, expiresAt };
}

export function revokeInvites(personId) {
  const now = new Date().toISOString();
  let n = 0;
  for (const i of auth.invites) {
    if (i.personId === personId && !i.usedAt && !i.revokedAt) {
      i.revokedAt = now;
      n++;
    }
  }
  if (n) persist();
  return n;
}

/**
 * Vymění pozvánku za relaci zařízení.
 * @returns {{personId: string, sessionToken: string} | null}
 */
export function redeemInvite(token, label = '') {
  const parts = splitToken(token);
  if (!parts) return null;
  prune();
  const invite = auth.invites.find((i) => i.id === parts.selector);
  if (!invite || invite.usedAt || invite.revokedAt) return null;
  if (Date.parse(invite.expiresAt) <= Date.now()) return null;
  if (!verifierMatches(parts.verifier, invite.hash)) return null;

  invite.usedAt = new Date().toISOString();
  const session = newToken();
  const now = new Date();
  auth.sessions.push({
    id: session.selector,
    personId: invite.personId,
    hash: b64(hashOf(session.verifier)),
    epoch: auth.epoch,
    createdAt: now.toISOString(),
    lastSeenAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + SESSION_TTL_MS).toISOString(),
    label: String(label).slice(0, 80),
  });
  // víc než pár zařízení na osobu nedává smysl a soubor by rostl
  const mine = auth.sessions.filter((s) => s.personId === invite.personId);
  if (mine.length > MAX_SESSIONS_PER_PERSON) {
    const oldest = mine.sort((a, b) => a.createdAt.localeCompare(b.createdAt)).slice(0, mine.length - MAX_SESSIONS_PER_PERSON);
    auth.sessions = auth.sessions.filter((s) => !oldest.includes(s));
  }
  const err = persist();
  return err ? null : { personId: invite.personId, sessionToken: session.token };
}

/* ---------------------------------------------------------------- relace */

/** Ověří cookie a vrátí personId, nebo null. */
export function personIdFromSession(token) {
  const parts = splitToken(token);
  if (!parts) return null;
  const s = auth.sessions.find((x) => x.id === parts.selector);
  if (!s || s.epoch !== auth.epoch) return null;
  if (Date.parse(s.expiresAt) <= Date.now()) return null;
  if (!verifierMatches(parts.verifier, s.hash)) return null;
  // lastSeenAt aktualizujeme nejvýš jednou denně, ať se nezapisuje při každém requestu
  if (Date.now() - Date.parse(s.lastSeenAt) > 24 * 60 * 60 * 1000) {
    s.lastSeenAt = new Date().toISOString();
    persist();
  }
  return s.personId;
}

export function endSession(token) {
  const parts = splitToken(token);
  if (!parts) return false;
  const before = auth.sessions.length;
  auth.sessions = auth.sessions.filter((s) => s.id !== parts.selector);
  if (auth.sessions.length !== before) {
    persist();
    return true;
  }
  return false;
}

export function listDevices() {
  prune();
  return auth.sessions.map((s) => ({
    id: s.id,
    personId: s.personId,
    label: s.label,
    createdAt: s.createdAt,
    lastSeenAt: s.lastSeenAt,
  }));
}

export function removeDevice(id) {
  const before = auth.sessions.length;
  auth.sessions = auth.sessions.filter((s) => s.id !== id);
  if (auth.sessions.length === before) return false;
  persist();
  return true;
}

/** Nouzová brzda: odhlásí úplně všechny a zneplatní nevykoupené pozvánky. */
export function revokeEverything() {
  auth.epoch += 1;
  auth.sessions = [];
  auth.invites = [];
  persist();
  return auth.epoch;
}

/** Kolik lidí má aspoň jedno přihlášené zařízení – pro info v nastavení. */
export function accountStats() {
  prune();
  return {
    devices: auth.sessions.length,
    people: new Set(auth.sessions.map((s) => s.personId)).size,
    pendingInvites: auth.invites.filter((i) => !i.usedAt && !i.revokedAt).length,
  };
}

/** Když se osoba smaže z adresáře, musí zmizet i její přístup. */
export function forgetPerson(personId) {
  const before = auth.sessions.length + auth.invites.length;
  auth.sessions = auth.sessions.filter((s) => s.personId !== personId);
  auth.invites = auth.invites.filter((i) => i.personId !== personId);
  if (before !== auth.sessions.length + auth.invites.length) persist();
}
