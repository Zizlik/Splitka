import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { setActivityFile, loadActivity, logActivity, listActivity, forgetEvent, diffExpense } from '../activity.mjs';

const FILE = path.join(os.tmpdir(), 'splitka-activity-test.json');
setActivityFile(FILE);

beforeEach(() => {
  try {
    fs.unlinkSync(FILE);
  } catch {}
  loadActivity();
});

const members = [
  { id: 'a', name: 'Adam' },
  { id: 'b', name: 'Bára' },
  { id: 'c', name: 'Cyril' },
];

const base = {
  title: 'Nákup',
  amount: 10000,
  category: 'nakup',
  date: '2026-07-20',
  payerId: 'a',
  splitType: 'equal',
  participants: ['a', 'b'],
};

describe('žurnál', () => {
  it('zapíše záznam a vrátí ho od nejnovějšího', () => {
    logActivity({ actorName: 'Adam', actorPersonId: 'p1', action: 'expense.add', subject: 'První', eventId: 'e1', eventName: 'Voda' });
    logActivity({ actorName: 'Bára', actorPersonId: 'p2', action: 'expense.add', subject: 'Druhá', eventId: 'e1', eventName: 'Voda' });
    const list = listActivity();
    expect(list).toHaveLength(2);
    expect(list[0].subject).toBe('Druhá');
    expect(list[0].actorName).toBe('Bára');
    expect(list[0].id).toBeTruthy();
  });

  it('filtruje na jednu akci', () => {
    logActivity({ actorName: 'A', action: 'expense.add', subject: 'X', eventId: 'e1', eventName: 'Voda' });
    logActivity({ actorName: 'A', action: 'expense.add', subject: 'Y', eventId: 'e2', eventName: 'Chata' });
    expect(listActivity({ eventId: 'e1' })).toHaveLength(1);
    expect(listActivity({ eventId: 'e1' })[0].subject).toBe('X');
  });

  it('kamarád nevidí dění v cizích akcích ani záznamy bez akce', () => {
    logActivity({ actorName: 'A', action: 'expense.add', subject: 'Moje', eventId: 'e1', eventName: 'Voda' });
    logActivity({ actorName: 'A', action: 'expense.add', subject: 'Cizí', eventId: 'e9', eventName: 'Tajná' });
    logActivity({ actorName: 'Majitel', action: 'event.delete', subject: 'Smazaná' }); // bez eventId
    const mine = listActivity({ eventIds: ['e1'] });
    expect(mine.map((e) => e.subject)).toEqual(['Moje']);
  });

  it('majitel vidí i záznamy bez akce', () => {
    logActivity({ actorName: 'Majitel', action: 'event.delete', subject: 'Smazaná' });
    expect(listActivity({ eventIds: null })).toHaveLength(1);
  });

  it('smazání akce zahodí i její historii', () => {
    logActivity({ actorName: 'A', action: 'expense.add', subject: 'X', eventId: 'e1', eventName: 'Voda' });
    logActivity({ actorName: 'A', action: 'expense.add', subject: 'Y', eventId: 'e2', eventName: 'Chata' });
    forgetEvent('e1');
    expect(listActivity().map((e) => e.subject)).toEqual(['Y']);
  });

  it('přežije restart (načte se ze souboru)', () => {
    logActivity({ actorName: 'A', action: 'expense.add', subject: 'X', eventId: 'e1', eventName: 'Voda' });
    loadActivity();
    expect(listActivity()).toHaveLength(1);
  });

  it('drží se limitu a nepřeteče', () => {
    for (let i = 0; i < 520; i++) {
      logActivity({ actorName: 'A', action: 'expense.add', subject: 'z' + i, eventId: 'e1', eventName: 'Voda' });
    }
    const all = listActivity({ limit: 1000 });
    expect(all.length).toBeLessThanOrEqual(500);
    expect(all[0].subject).toBe('z519'); // nejnovější zůstal
  });
});

describe('diffExpense', () => {
  it('beze změny nevrátí nic', () => {
    expect(diffExpense(base, { ...base }, members, 'CZK')).toEqual([]);
  });

  it('zachytí změnu částky, plátce i názvu', () => {
    const after = { ...base, title: 'Velký nákup', amount: 25000, payerId: 'b' };
    const d = diffExpense(base, after, members, 'CZK');
    const fields = d.map((c) => c.field);
    expect(fields).toContain('název');
    expect(fields).toContain('částka');
    expect(fields).toContain('platil');
    const payer = d.find((c) => c.field === 'platil');
    expect(payer.from).toBe('Adam');
    expect(payer.to).toBe('Bára');
  });

  it('změnu účastníků hlásí jmény, nezávisle na pořadí', () => {
    const after = { ...base, participants: ['b', 'a', 'c'] };
    const d = diffExpense(base, after, members, 'CZK');
    const p = d.find((c) => c.field === 'mezi koho');
    expect(p.from).toBe('Adam, Bára');
    expect(p.to).toBe('Adam, Bára, Cyril');
    // pouhé přeházení pořadí není změna
    expect(diffExpense(base, { ...base, participants: ['b', 'a'] }, members, 'CZK')).toEqual([]);
  });

  it('rozdělení překládá do češtiny', () => {
    const d = diffExpense(base, { ...base, splitType: 'items' }, members, 'CZK');
    const s = d.find((c) => c.field === 'rozdělení');
    expect(s.from).toBe('rovným dílem');
    expect(s.to).toBe('po položkách');
  });

  it('kurz hlásí jen u útraty v cizí měně', () => {
    const eurBefore = { ...base, currency: 'EUR', rate: 24.7 };
    const eurAfter = { ...base, currency: 'EUR', rate: 25.1 };
    expect(diffExpense(eurBefore, eurAfter, members, 'CZK').map((c) => c.field)).toContain('kurz');
    // u domácí měny se kurz neřeší
    expect(diffExpense(base, { ...base, rate: 1 }, members, 'CZK')).toEqual([]);
  });
});
