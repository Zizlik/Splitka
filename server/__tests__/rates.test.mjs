import { describe, it, expect } from 'vitest';
import { parseCnbList } from '../rates.mjs';

const SAMPLE = `24.07.2026 #143
země|měna|množství|kód|kurz
Austrálie|dolar|1|AUD|14,832
EMU|euro|1|EUR|24,150
Filipíny|peso|100|PHP|34,329
Maďarsko|forint|100|HUF|6,674
USA|dolar|1|USD|21,226
Velká Británie|libra|1|GBP|28,914
`;

describe('parseCnbList', () => {
  it('přečte datum platnosti a kurzy', () => {
    const r = parseCnbList(SAMPLE);
    expect(r.validFor).toBe('2026-07-24');
    expect(r.rates.EUR).toBe(24.15);
    expect(r.rates.USD).toBe(21.226);
    expect(r.rates.CZK).toBe(1);
  });

  it('kurzy kótované za 100 kusů podělí množstvím', () => {
    const r = parseCnbList(SAMPLE);
    expect(r.rates.HUF).toBeCloseTo(0.06674, 6);
    expect(r.rates.PHP).toBeCloseTo(0.34329, 6);
  });

  it('rozbité řádky přeskočí a prázdný vstup vrátí null', () => {
    const r = parseCnbList(SAMPLE + 'nesmysl|bez|kurzu\nX|y|0|EUR|abc\n');
    expect(r.rates.EUR).toBe(24.15);
    expect(parseCnbList('')).toBeNull();
    expect(parseCnbList('<html>error</html>')).toBeNull();
  });
});
