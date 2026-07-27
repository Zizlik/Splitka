import { describe, it, expect } from 'vitest';
import { parseCzAccount, czToIban, isValidIban, accountToIban, czAccountChecksumOk } from '../iban';
import { buildSpd, sanitizeSpdValue } from '../qrplatba';
import { parseAmount, formatMoney, minorToInput } from '../format';

describe('parseCzAccount', () => {
  it('účet bez předčíslí', () => {
    expect(parseCzAccount('2000145399/0800')).toEqual({ prefix: '', number: '2000145399', bank: '0800' });
  });
  it('odmítne číslo účtu delší než 10 číslic', () => {
    expect(parseCzAccount('192000145399/0800')).toBeNull();
  });
  it('účet s předčíslím a mezerami', () => {
    expect(parseCzAccount(' 19-2000145399/0800 ')).toEqual({ prefix: '19', number: '2000145399', bank: '0800' });
  });
  it('odmítne nesmysl', () => {
    expect(parseCzAccount('abc')).toBeNull();
    expect(parseCzAccount('123/08')).toBeNull();
  });
});

describe('czToIban', () => {
  it('referenční příklad ČNB: 19-2000145399/0800 -> CZ6508000000192000145399', () => {
    const acc = parseCzAccount('19-2000145399/0800')!;
    expect(czToIban(acc)).toBe('CZ6508000000192000145399');
    expect(isValidIban('CZ6508000000192000145399')).toBe(true);
  });
  it('kontrolní součet části účtu', () => {
    expect(czAccountChecksumOk(parseCzAccount('19-2000145399/0800')!)).toBe(true);
    expect(czAccountChecksumOk(parseCzAccount('19-2000145398/0800')!)).toBe(false);
  });
});

describe('accountToIban', () => {
  it('projde platný český účet', () => {
    const r = accountToIban('19-2000145399/0800');
    expect(r.iban).toBe('CZ6508000000192000145399');
    expect(r.warning).toBeNull();
  });
  it('projde platný IBAN s mezerami', () => {
    const r = accountToIban('CZ65 0800 0000 1920 0014 5399');
    expect(r.iban).toBe('CZ6508000000192000145399');
  });
  it('varuje u špatného kontrolního součtu, ale IBAN vytvoří', () => {
    const r = accountToIban('19-2000145398/0800');
    expect(r.iban).not.toBeNull();
    expect(r.warning).toContain('kontrolní součet');
  });
  it('prázdný vstup je ok (účet je nepovinný)', () => {
    expect(accountToIban('')).toEqual({ iban: null, warning: null });
  });
});

describe('buildSpd', () => {
  it('základní QR platba', () => {
    expect(
      buildSpd({ iban: 'CZ6508000000192000145399', amount: 45000, currency: 'CZK', message: 'Vyrovnání - Voda Rakousko' }),
    ).toBe('SPD*1.0*ACC:CZ6508000000192000145399*AM:450.00*CC:CZK*MSG:Vyrovnani - Voda Rakousko');
  });
  it('sanitizace odstraní diakritiku, hvězdičky i procenta', () => {
    expect(sanitizeSpdValue('Železniční *test* ěščřžýáíé')).toBe('Zeleznicni test escrzyaie');
    expect(sanitizeSpdValue('Sleva 50% *akce*')).toBe('Sleva 50 akce');
  });
  it('částka vždy se dvěma desetinnými místy', () => {
    expect(buildSpd({ iban: 'CZ6508000000192000145399', amount: 100, currency: 'CZK' })).toContain('AM:1.00');
  });
});

describe('parseAmount', () => {
  it('česká čárka i tečka', () => {
    expect(parseAmount('1 234,50')).toBe(123450);
    expect(parseAmount('1234.5')).toBe(123450);
    expect(parseAmount('89')).toBe(8900);
  });
  it('odmítne nesmysly a záporné', () => {
    expect(parseAmount('')).toBeNull();
    expect(parseAmount('abc')).toBeNull();
    expect(parseAmount('-5')).toBeNull();
    expect(parseAmount('1,234')).toBeNull();
  });
  it('roundtrip s minorToInput', () => {
    expect(parseAmount(minorToInput(123450))).toBe(123450);
    expect(parseAmount(minorToInput(8900))).toBe(8900);
  });
});

describe('formatMoney', () => {
  it('formátuje CZK', () => {
    const s = formatMoney(123450, 'CZK');
    expect(s).toContain('1');
    expect(s).toContain('234,50');
  });
});
