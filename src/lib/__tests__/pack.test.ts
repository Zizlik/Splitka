import { describe, it, expect } from 'vitest';
import { packCircles, radiusFor } from '../pack';

describe('radiusFor', () => {
  it('plocha roste úměrně hodnotě, ne poloměr', () => {
    const rMax = 60;
    const rMin = 0;
    const r1 = radiusFor(100, 400, rMax, rMin);
    const r4 = radiusFor(400, 400, rMax, rMin);
    // čtyřnásobná hodnota = dvojnásobný poloměr = čtyřnásobná plocha
    expect(r4 / r1).toBeCloseTo(2, 5);
    const a1 = Math.PI * r1 * r1;
    const a4 = Math.PI * r4 * r4;
    expect(a4 / a1).toBeCloseTo(4, 5);
  });

  it('nula dostane minimální poloměr', () => {
    expect(radiusFor(0, 100, 60, 20)).toBe(20);
    expect(radiusFor(50, 0, 60, 20)).toBe(20);
  });
});

describe('packCircles', () => {
  const items = [
    { id: 'a', value: 1000 },
    { id: 'b', value: 800 },
    { id: 'c', value: 500 },
    { id: 'd', value: 120 },
    { id: 'e', value: 60 },
  ];

  it('žádné dva kroužky se nepřekrývají', () => {
    const { circles } = packCircles(items);
    for (let i = 0; i < circles.length; i++) {
      for (let j = i + 1; j < circles.length; j++) {
        const a = circles[i];
        const b = circles[j];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        expect(dist).toBeGreaterThanOrEqual(a.r + b.r - 0.5);
      }
    }
  });

  it('největší kroužek je uprostřed', () => {
    const { circles } = packCircles(items);
    const biggest = circles.reduce((m, c) => (c.r > m.r ? c : m));
    expect(biggest.id).toBe('a');
    expect(biggest.x).toBe(0);
    expect(biggest.y).toBe(0);
  });

  it('je deterministický – stejný vstup dá stejné rozmístění', () => {
    const a = packCircles(items);
    const b = packCircles(items);
    expect(a.circles).toEqual(b.circles);
  });

  it('viewBox obsahuje všechny kroužky', () => {
    const p = packCircles(items);
    for (const c of p.circles) {
      expect(c.x - c.r).toBeGreaterThanOrEqual(p.minX - 0.01);
      expect(c.x + c.r).toBeLessThanOrEqual(p.minX + p.width + 0.01);
      expect(c.y - c.r).toBeGreaterThanOrEqual(p.minY - 0.01);
      expect(c.y + c.r).toBeLessThanOrEqual(p.minY + p.height + 0.01);
    }
  });

  it('zvládne prázdný vstup i jediný prvek', () => {
    expect(packCircles([]).circles).toEqual([]);
    const one = packCircles([{ id: 'x', value: 5 }]);
    expect(one.circles).toHaveLength(1);
    expect(one.circles[0]).toMatchObject({ x: 0, y: 0 });
  });

  it('stejné hodnoty se rozmístí bez kolize', () => {
    const same = Array.from({ length: 8 }, (_, i) => ({ id: `p${i}`, value: 100 }));
    const { circles } = packCircles(same);
    expect(circles).toHaveLength(8);
    for (let i = 0; i < circles.length; i++) {
      for (let j = i + 1; j < circles.length; j++) {
        const d = Math.hypot(circles[i].x - circles[j].x, circles[i].y - circles[j].y);
        expect(d).toBeGreaterThanOrEqual(circles[i].r + circles[j].r - 0.5);
      }
    }
  });
});
