import { describe, it, expect } from 'vitest';
import { migrate, DEFAULT_RATES } from '../store.mjs';

describe('migrate', () => {
  it('prázdný/rozbitý vstup vrátí použitelný stav', () => {
    for (const input of [null, undefined, 'text', 42, [], {}]) {
      const s = migrate(input);
      expect(Array.isArray(s.events)).toBe(true);
      expect(Array.isArray(s.people)).toBe(true);
      expect(s.settings.defaultCurrency).toBe('CZK');
      expect(s.settings.rates.EUR).toBe(DEFAULT_RATES.EUR);
    }
  });

  it('stará data bez people/settings dostanou doplněné části', () => {
    const s = migrate({ events: [{ id: 'e1', name: 'Salza', members: [{ id: 'm1', name: 'A' }], expenses: [] }] });
    expect(s.events).toHaveLength(1);
    expect(s.people).toEqual([]);
    expect(s.settings.rates.CZK).toBe(1);
  });

  it('null v polích a záznamy bez id nesloží server', () => {
    const s = migrate({
      events: [null, { id: 'e1', members: [null, { id: 'm1', name: 'A' }], expenses: [null] }, { name: 'bez id' }],
      people: [null, { id: 'p1', name: 'B' }, 'nesmysl'],
    });
    expect(s.events).toHaveLength(1);
    expect(s.events[0].members).toHaveLength(1);
    expect(s.events[0].expenses).toHaveLength(0);
    expect(s.people).toHaveLength(1);
  });

  it('meId na neexistující osobu se odstraní', () => {
    const s = migrate({ events: [], people: [], settings: { meId: 'neexistuje' } });
    expect(s.settings.meId).toBeUndefined();
  });

  it('duplicitní personId v jedné akci se rozpojí', () => {
    const s = migrate({
      events: [
        {
          id: 'e1',
          members: [
            { id: 'm1', name: 'A', personId: 'p1' },
            { id: 'm2', name: 'B', personId: 'p1' },
          ],
          expenses: [],
        },
      ],
      people: [{ id: 'p1', name: 'A' }],
    });
    const withLink = s.events[0].members.filter((m) => m.personId === 'p1');
    expect(withLink).toHaveLength(1);
  });

  it('nesmyslné kurzy se vrátí na výchozí a CZK zůstane 1', () => {
    const s = migrate({ events: [], people: [], settings: { rates: { EUR: -5, CZK: 30, USD: 'x' } } });
    expect(s.settings.rates.EUR).toBe(DEFAULT_RATES.EUR);
    expect(s.settings.rates.USD).toBe(DEFAULT_RATES.USD);
    expect(s.settings.rates.CZK).toBe(1);
  });
});
