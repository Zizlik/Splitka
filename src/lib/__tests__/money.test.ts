import { describe, it, expect } from 'vitest';
import { splitByWeights, splitEqual, computeShares, computeBalances, minTransfers, convertedAmount, eventTotal } from '../money';
import type { Event, Expense } from '../../types';

const baseExpense: Omit<Expense, 'splitType' | 'amount' | 'participants'> = {
  id: 'e1',
  title: 'Test',
  category: 'jine',
  payerId: 'a',
  date: '2026-07-20',
  createdAt: '2026-07-20T10:00:00Z',
};

describe('splitEqual', () => {
  it('dělí beze zbytku', () => {
    expect(splitEqual(30000, 3)).toEqual([10000, 10000, 10000]);
  });
  it('rozdělí zbytkové haléře a součet sedí', () => {
    const parts = splitEqual(10000, 3);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(10000);
    expect(Math.max(...parts) - Math.min(...parts)).toBeLessThanOrEqual(1);
  });
  it('zvládá záporné částky (sleva)', () => {
    const parts = splitEqual(-100, 3);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(-100);
  });
});

describe('splitByWeights', () => {
  it('procenta 50/30/20', () => {
    expect(splitByWeights(10000, [50, 30, 20])).toEqual([5000, 3000, 2000]);
  });
  it('součet vždy sedí i u ošklivých vah', () => {
    const parts = splitByWeights(9999, [1, 1, 1, 2, 7]);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(9999);
  });
  it('nulové váhy nedostanou nic', () => {
    expect(splitByWeights(1000, [0, 1])).toEqual([0, 1000]);
  });
  it('prázdné/nesmyslné váhy vrátí nuly', () => {
    expect(splitByWeights(1000, [])).toEqual([]);
    expect(splitByWeights(1000, [0, 0])).toEqual([0, 0]);
  });
});

describe('computeShares', () => {
  it('items: položky jdou vlastníkům, zbytek všem účastníkům', () => {
    const e: Expense = {
      ...baseExpense,
      amount: 100000,
      splitType: 'items',
      participants: ['a', 'b'],
      items: [
        { id: 'i1', name: 'Pivo', quantity: 1, totalPrice: 40000, memberIds: ['a'] },
        { id: 'i2', name: 'Víno', quantity: 1, totalPrice: 50000, memberIds: ['a', 'b'] },
      ],
    };
    const shares = computeShares(e);
    // zbytek 10000 se dělí mezi a+b po 5000
    expect(shares.get('a')).toBe(40000 + 25000 + 5000);
    expect(shares.get('b')).toBe(25000 + 5000);
    expect([...shares.values()].reduce((x, y) => x + y, 0)).toBe(100000);
  });

  it('items: nepřiřazená položka padá na všechny účastníky', () => {
    const e: Expense = {
      ...baseExpense,
      amount: 3000,
      splitType: 'items',
      participants: ['a', 'b', 'c'],
      items: [{ id: 'i1', name: 'Chleba', quantity: 1, totalPrice: 3000, memberIds: [] }],
    };
    const shares = computeShares(e);
    expect(shares.get('a')).toBe(1000);
    expect(shares.get('c')).toBe(1000);
  });

  it('percent přes splitValues', () => {
    const e: Expense = {
      ...baseExpense,
      amount: 20000,
      splitType: 'percent',
      participants: ['a', 'b'],
      splitValues: { a: 75, b: 25 },
    };
    const shares = computeShares(e);
    expect(shares.get('a')).toBe(15000);
    expect(shares.get('b')).toBe(5000);
  });

  it('exact bere přesné částky', () => {
    const e: Expense = {
      ...baseExpense,
      amount: 20000,
      splitType: 'exact',
      participants: ['a', 'b'],
      splitValues: { a: 12300, b: 7700 },
    };
    const shares = computeShares(e);
    expect(shares.get('a')).toBe(12300);
    expect(shares.get('b')).toBe(7700);
  });
});

function makeEvent(expenses: Expense[]): Event {
  return {
    id: 'ev1',
    name: 'Voda Rakousko',
    emoji: '🛶',
    currency: 'CZK',
    createdAt: '2026-07-01T00:00:00Z',
    members: [
      { id: 'a', name: 'Adam', color: '#000' },
      { id: 'b', name: 'Bára', color: '#000' },
      { id: 'c', name: 'Cyril', color: '#000' },
    ],
    expenses,
  };
}

describe('computeBalances + minTransfers', () => {
  it('bilance se sečtou na nulu a převody vyrovnají dluhy', () => {
    const e1: Expense = {
      ...baseExpense,
      id: 'e1',
      amount: 90000,
      splitType: 'equal',
      participants: ['a', 'b', 'c'],
      payerId: 'a',
    };
    const e2: Expense = {
      ...baseExpense,
      id: 'e2',
      amount: 30000,
      splitType: 'equal',
      participants: ['a', 'b', 'c'],
      payerId: 'b',
    };
    const event = makeEvent([e1, e2]);
    const balances = computeBalances(event);
    expect([...balances.values()].reduce((x, y) => x + y, 0)).toBe(0);
    expect(balances.get('a')).toBe(90000 - 40000);
    expect(balances.get('b')).toBe(30000 - 40000);
    expect(balances.get('c')).toBe(-40000);

    const transfers = minTransfers(balances);
    // po provedení převodů jsou všichni na nule
    const after = new Map(balances);
    for (const t of transfers) {
      after.set(t.from, (after.get(t.from) ?? 0) + t.amount);
      after.set(t.to, (after.get(t.to) ?? 0) - t.amount);
    }
    for (const v of after.values()) expect(v).toBe(0);
    // 2 dlužníci, 1 věřitel -> max 2 převody
    expect(transfers.length).toBeLessThanOrEqual(2);
  });

  it('vyrovnaná akce nemá žádné převody', () => {
    const event = makeEvent([]);
    expect(minTransfers(computeBalances(event))).toEqual([]);
  });
});

describe('cizí měna (kurz na hlavní měnu)', () => {
  it('convertedAmount přepočítá kurzem, domácí měna beze změny', () => {
    const eur: Expense = {
      ...baseExpense,
      amount: 10000, // 100 EUR
      currency: 'EUR',
      rate: 24.7,
      splitType: 'equal',
      participants: ['a', 'b'],
    };
    expect(convertedAmount(eur, 'CZK')).toBe(247000); // 2470 Kč
    const czk: Expense = { ...baseExpense, amount: 5000, splitType: 'equal', participants: ['a'] };
    expect(convertedAmount(czk, 'CZK')).toBe(5000);
  });

  it('bilance v hlavní měně sedí na nulu i s EUR útratou', () => {
    const eur: Expense = {
      ...baseExpense,
      amount: 9999, // 99,99 EUR na 3 lidi
      currency: 'EUR',
      rate: 24.7,
      splitType: 'equal',
      participants: ['a', 'b', 'c'],
      payerId: 'a',
    };
    const event = makeEvent([eur]);
    const balances = computeBalances(event);
    expect([...balances.values()].reduce((x, y) => x + y, 0)).toBe(0);
    // 99,99 EUR * 24,7 = 2469,753 Kč -> 246975 haléřů; podíly 3333 centů se převedou na 82325 haléřů
    const total = convertedAmount(eur, 'CZK');
    expect(total).toBe(246975);
    expect(balances.get('a')).toBe(total - 82325);
    expect(balances.get('b')).toBe(-82325);
    expect(balances.get('c')).toBe(-82325);
    expect(eventTotal(event)).toBe(total);
  });

  it('podíly v cizí měně se převedou proporčně a součet sedí', () => {
    const eur: Expense = {
      ...baseExpense,
      amount: 301, // 3,01 EUR – schválně neokrouhlé
      currency: 'EUR',
      rate: 24.685,
      splitType: 'equal',
      participants: ['a', 'b', 'c'],
      payerId: 'b',
    };
    const event = makeEvent([eur]);
    const balances = computeBalances(event);
    expect([...balances.values()].reduce((x, y) => x + y, 0)).toBe(0);
    // věřitel = plátce, dlužníci mají záporné hodnoty odpovídající převedeným podílům
    expect(balances.get('b')! > 0).toBe(true);
    expect(balances.get('a')! < 0).toBe(true);
  });
});

describe('zaznamenane vyrovnani', () => {
  const equalExpense: Expense = {
    ...baseExpense,
    id: 'x1',
    amount: 90000,
    splitType: 'equal',
    participants: ['a', 'b', 'c'],
    payerId: 'a',
  };

  it('platba umaze dluh a bilance zustanou v nule', () => {
    const ev = makeEvent([equalExpense]);
    const before = computeBalances(ev);
    expect(before.get('b')).toBe(-30000);

    ev.settlements = [
      { id: 's1', fromId: 'b', toId: 'a', amount: 30000, date: '2026-07-25', createdAt: '' },
    ];
    const after = computeBalances(ev);
    expect(after.get('b')).toBe(0);
    expect(after.get('a')).toBe(60000 - 30000);
    expect([...after.values()].reduce((x, y) => x + y, 0)).toBe(0);
    expect(minTransfers(after).some((t) => t.from === 'b')).toBe(false);
  });

  it('uplne vyrovnana akce nema zadne prevody', () => {
    const ev = makeEvent([equalExpense]);
    ev.settlements = [
      { id: 's1', fromId: 'b', toId: 'a', amount: 30000, date: '2026-07-25', createdAt: '' },
      { id: 's2', fromId: 'c', toId: 'a', amount: 30000, date: '2026-07-25', createdAt: '' },
    ];
    const bal = computeBalances(ev);
    for (const v of bal.values()) expect(v).toBe(0);
    expect(minTransfers(bal)).toEqual([]);
  });

  it('vyrovnani se nepocita do celkovych utrat', () => {
    const ev = makeEvent([equalExpense]);
    ev.settlements = [
      { id: 's1', fromId: 'b', toId: 'a', amount: 30000, date: '2026-07-25', createdAt: '' },
    ];
    expect(eventTotal(ev)).toBe(90000);
  });

  it('castecna platba snizi dluh jen o poslanou cast', () => {
    const ev = makeEvent([equalExpense]);
    ev.settlements = [
      { id: 's1', fromId: 'b', toId: 'a', amount: 10000, date: '2026-07-25', createdAt: '' },
    ];
    expect(computeBalances(ev).get('b')).toBe(-20000);
  });
});

describe('zaporne utraty (refundace)', () => {
  it('vratka se rozpocita opacne a soucet sedi', () => {
    const refund: Expense = {
      ...baseExpense,
      id: 'r1',
      amount: -30000,
      splitType: 'equal',
      participants: ['a', 'b', 'c'],
      payerId: 'a',
    };
    const shares = computeShares(refund);
    expect([...shares.values()].reduce((x, y) => x + y, 0)).toBe(-30000);
    const ev = makeEvent([refund]);
    const bal = computeBalances(ev);
    // Adam vratku prijal, takze ostatnim dluzi
    expect(bal.get('a')).toBe(-30000 + 10000);
    expect(bal.get('b')).toBe(10000);
    expect([...bal.values()].reduce((x, y) => x + y, 0)).toBe(0);
  });

  it('refundace snizuje celkovou utratu', () => {
    const spend: Expense = { ...baseExpense, id: 'p1', amount: 50000, splitType: 'equal', participants: ['a', 'b'] };
    const refund: Expense = { ...baseExpense, id: 'p2', amount: -20000, splitType: 'equal', participants: ['a', 'b'] };
    expect(eventTotal(makeEvent([spend, refund]))).toBe(30000);
  });

  it('zaporna vratka s nedelitelnou castkou porad sedi na cent', () => {
    const refund: Expense = {
      ...baseExpense,
      id: 'r2',
      amount: -10000,
      splitType: 'equal',
      participants: ['a', 'b', 'c'],
    };
    const shares = [...computeShares(refund).values()];
    expect(shares.reduce((x, y) => x + y, 0)).toBe(-10000);
  });
});
