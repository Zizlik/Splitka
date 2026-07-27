import { describe, it, expect } from 'vitest';
import { convertedShares } from '../money';
import { convertBetween, daysBetween, eventStats, fillMissingDays, globalStats } from '../stats';
import type { AppState, Event, Expense } from '../../types';

const base: Omit<Expense, 'splitType' | 'amount' | 'participants'> = {
  id: 'e1',
  title: 'Test',
  category: 'jidlo',
  payerId: 'a',
  date: '2026-07-20',
  createdAt: '2026-07-20T10:00:00Z',
};

function makeEvent(expenses: Expense[]): Event {
  return {
    id: 'ev1',
    name: 'Voda',
    emoji: '🛶',
    currency: 'CZK',
    createdAt: '2026-07-01T00:00:00Z',
    members: [
      { id: 'a', name: 'Adam', color: '#000' },
      { id: 'b', name: 'Bára', color: '#000', personId: 'p-b' },
    ],
    expenses,
  };
}

describe('convertedShares', () => {
  it('domácí měna vrací podíly beze změny', () => {
    const e: Expense = { ...base, amount: 1001, splitType: 'equal', participants: ['a', 'b'] };
    const shares = convertedShares(e, 'CZK');
    expect([...shares.values()].reduce((x, y) => x + y, 0)).toBe(1001);
  });
  it('cizí měna: součet podílů přesně sedí s přepočteným celkem', () => {
    const e: Expense = {
      ...base,
      amount: 301,
      currency: 'EUR',
      rate: 24.685,
      splitType: 'equal',
      participants: ['a', 'b'],
    };
    const total = Math.round(301 * 24.685);
    const shares = convertedShares(e, 'CZK');
    expect([...shares.values()].reduce((x, y) => x + y, 0)).toBe(total);
  });
});

describe('eventStats', () => {
  it('kategorie, členové i dny sedí na celek', () => {
    const e1: Expense = { ...base, id: 'x1', amount: 10000, splitType: 'equal', participants: ['a', 'b'] };
    const e2: Expense = {
      ...base,
      id: 'x2',
      amount: 5000,
      category: 'doprava',
      date: '2026-07-22',
      payerId: 'b',
      splitType: 'equal',
      participants: ['a', 'b'],
    };
    const s = eventStats(makeEvent([e1, e2]));
    expect(s.total).toBe(15000);
    expect(s.categories.map((c) => c.category)).toEqual(['jidlo', 'doprava']);
    expect(s.categories[0].pct).toBeCloseTo(66.67, 1);
    expect(s.members[0].member.id).toBe('a'); // platil víc
    expect(s.members[0].paid).toBe(10000);
    expect(s.members[0].share).toBe(7500);
    expect(s.dayCount).toBe(3); // 20.–22. 7.
    expect(s.perDay).toBe(5000);
    expect(s.biggest?.expense.id).toBe('x1');
    // suma podílů členů == celek (nikdo se neztratil)
    expect(s.members.reduce((x, m) => x + m.share, 0)).toBe(15000);
  });

  it('fillMissingDays doplní nulové dny', () => {
    const days = fillMissingDays([
      { date: '2026-07-20', amount: 100 },
      { date: '2026-07-23', amount: 200 },
    ]);
    expect(days.map((d) => d.date)).toEqual(['2026-07-20', '2026-07-21', '2026-07-22', '2026-07-23']);
    expect(days[1].amount).toBe(0);
  });

  it('daysBetween počítá přes přelom měsíce', () => {
    expect(daysBetween('2026-07-30', '2026-08-02')).toBe(3);
  });
});

describe('convertBetween + globalStats', () => {
  const rates = { CZK: 1, EUR: 25, USD: 20 };

  it('převádí přes CZK jako pivot', () => {
    expect(convertBetween(10000, 'EUR', 'CZK', rates)).toBe(250000);
    expect(convertBetween(250000, 'CZK', 'EUR', rates)).toBe(10000);
    expect(convertBetween(10000, 'EUR', 'USD', rates)).toBe(12500);
    expect(convertBetween(5000, 'CZK', 'CZK', rates)).toBe(5000);
  });

  it('neznámá měna se nepřevádí (radši původní číslo než nesmysl)', () => {
    expect(convertBetween(5000, 'XXX', 'CZK', rates)).toBe(5000);
  });

  it('globalStats sečte akce v různých měnách a najde moji bilanci', () => {
    const czk = makeEvent([{ ...base, amount: 10000, splitType: 'equal', participants: ['a', 'b'] }]);
    const eur: Event = {
      ...makeEvent([{ ...base, id: 'y1', amount: 2000, splitType: 'equal', participants: ['a', 'b'] }]),
      id: 'ev2',
      currency: 'EUR',
    };
    const state: AppState = {
      events: [czk, eur],
      people: [{ id: 'p-b', name: 'Bára', color: '#000', createdAt: '' }],
      settings: { defaultCurrency: 'CZK', rates, meId: 'p-b' },
    };
    const balances = new Map([
      ['ev1', new Map([['a', 5000], ['b', -5000]])],
      ['ev2', new Map([['a', 1000], ['b', -1000]])],
    ]);
    const g = globalStats(state, 'CZK', balances);
    expect(g.total).toBe(10000 + 2000 * 25);
    expect(g.eventCount).toBe(2);
    // moje bilance: -5000 CZK a -1000 EUR (= -25000 CZK) → celkem -30000
    expect(g.myTotalBalance).toBe(-30000);
    expect(g.myBalances).toHaveLength(2);
    expect(g.years).toEqual([{ year: '2026', amount: g.total }]);
  });
});
