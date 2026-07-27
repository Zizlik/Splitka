import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  setAuthFile,
  loadAuth,
  createInvite,
  redeemInvite,
  revokeInvites,
  personIdFromSession,
  endSession,
  listDevices,
  removeDevice,
  revokeEverything,
  forgetPerson,
} from '../auth.mjs';

// vlastni soubor v temp – testy nesmi zasahovat do dat beziciho serveru
const AUTH_FILE = path.join(os.tmpdir(), 'splitka-auth-test.json');
setAuthFile(AUTH_FILE);

/** Každý test začíná s čistým auth.json, ať na sebe nenavazují. */
beforeEach(() => {
  try {
    fs.unlinkSync(AUTH_FILE);
  } catch {}
  loadAuth();
});

describe('pozvánky', () => {
  it('vykoupení pozvánky vytvoří relaci pro správnou osobu', () => {
    const inv = createInvite('p1');
    expect(inv.token).toMatch(/^[\w-]+\.[\w-]+$/);
    const r = redeemInvite(inv.token, 'Chrome na Androidu');
    expect(r).not.toBeNull();
    expect(r.personId).toBe('p1');
    expect(personIdFromSession(r.sessionToken)).toBe('p1');
  });

  it('pozvánka je jednorázová', () => {
    const inv = createInvite('p1');
    expect(redeemInvite(inv.token)).not.toBeNull();
    expect(redeemInvite(inv.token)).toBeNull();
  });

  it('prošlá pozvánka neprojde', () => {
    const inv = createInvite('p1', -1000);
    expect(redeemInvite(inv.token)).toBeNull();
  });

  it('nová pozvánka zneplatní starou nevykoupenou', () => {
    const first = createInvite('p1');
    const second = createInvite('p1');
    expect(redeemInvite(first.token)).toBeNull();
    expect(redeemInvite(second.token)).not.toBeNull();
  });

  it('odvolání pozvánky funguje', () => {
    const inv = createInvite('p1');
    expect(revokeInvites('p1')).toBe(1);
    expect(redeemInvite(inv.token)).toBeNull();
  });

  it('podvržený token neprojde', () => {
    const inv = createInvite('p1');
    const [sel] = inv.token.split('.');
    expect(redeemInvite(sel + '.podvrh')).toBeNull();
    expect(redeemInvite('neznamy.token')).toBeNull();
    expect(redeemInvite('bezvteckyzato')).toBeNull();
    expect(redeemInvite('')).toBeNull();
    expect(redeemInvite(null)).toBeNull();
  });
});

describe('relace zařízení', () => {
  it('token relace jde odhlásit a pak už neplatí', () => {
    const r = redeemInvite(createInvite('p1').token);
    expect(personIdFromSession(r.sessionToken)).toBe('p1');
    expect(endSession(r.sessionToken)).toBe(true);
    expect(personIdFromSession(r.sessionToken)).toBeNull();
  });

  it('podvržená cookie neprojde', () => {
    const r = redeemInvite(createInvite('p1').token);
    const [sel] = r.sessionToken.split('.');
    expect(personIdFromSession(sel + '.spatnyverifier')).toBeNull();
    expect(personIdFromSession('uplne.jiny')).toBeNull();
    expect(personIdFromSession('')).toBeNull();
  });

  it('relace přežije restart serveru (načte se ze souboru)', () => {
    const r = redeemInvite(createInvite('p1').token);
    loadAuth(); // simulace restartu
    expect(personIdFromSession(r.sessionToken)).toBe('p1');
  });

  it('seznam zařízení a odebrání jednoho', () => {
    const a = redeemInvite(createInvite('p1').token, 'Chrome na Androidu');
    const b = redeemInvite(createInvite('p2').token, 'Safari na iPhone');
    const devices = listDevices();
    expect(devices).toHaveLength(2);
    expect(devices.map((d) => d.label)).toContain('Safari na iPhone');
    expect(removeDevice(devices.find((d) => d.personId === 'p1').id)).toBe(true);
    expect(personIdFromSession(a.sessionToken)).toBeNull();
    expect(personIdFromSession(b.sessionToken)).toBe('p2');
  });

  it('nouzová brzda odhlásí všechny naráz', () => {
    const a = redeemInvite(createInvite('p1').token);
    const b = redeemInvite(createInvite('p2').token);
    revokeEverything();
    expect(personIdFromSession(a.sessionToken)).toBeNull();
    expect(personIdFromSession(b.sessionToken)).toBeNull();
    // po brzdě se dá znovu pozvat
    const c = redeemInvite(createInvite('p1').token);
    expect(personIdFromSession(c.sessionToken)).toBe('p1');
  });

  it('smazání osoby zruší její přístup', () => {
    const r = redeemInvite(createInvite('p1').token);
    forgetPerson('p1');
    expect(personIdFromSession(r.sessionToken)).toBeNull();
  });
});

describe('úložiště tokenů', () => {
  it('v souboru není nikde plaintext tokenu', () => {
    const inv = createInvite('p1');
    const r = redeemInvite(inv.token);
    const raw = fs.readFileSync(AUTH_FILE, 'utf8');
    const [, inviteVerifier] = inv.token.split('.');
    const [, sessionVerifier] = r.sessionToken.split('.');
    expect(raw).not.toContain(inviteVerifier);
    expect(raw).not.toContain(sessionVerifier);
    // selektory tam být smí, ty tajné nejsou
    expect(raw).toContain(inv.token.split('.')[0]);
  });
});
