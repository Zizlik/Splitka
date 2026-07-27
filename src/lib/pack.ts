/**
 * Rozmístění kroužků do shluku (bublinový přehled bilancí).
 * Plocha kroužku odpovídá částce, takže poloměr roste s odmocninou –
 * jinak by dvojnásobná částka vypadala jako čtyřnásobná.
 * Výpočet je čistě deterministický, žádné náhodné čísla: stejná data = stejný obrázek.
 */

export interface PackInput {
  id: string;
  /** nezáporná velikost (např. |bilance| v haléřích) */
  value: number;
}

export interface PackedCircle {
  id: string;
  x: number;
  y: number;
  r: number;
}

export interface PackResult {
  circles: PackedCircle[];
  /** viewBox, do kterého se shluk přesně vejde */
  minX: number;
  minY: number;
  width: number;
  height: number;
}

/** Poloměr z hodnoty: plocha ∝ hodnota. */
export function radiusFor(value: number, maxValue: number, rMax: number, rMin: number): number {
  if (maxValue <= 0) return rMin;
  const ratio = Math.sqrt(Math.max(0, value) / maxValue);
  return rMin + (rMax - rMin) * ratio;
}

/**
 * Největší kroužek doprostřed, ostatní se přisadí co nejblíž po spirále.
 * Kroužky se nepřekrývají – překryv by zkreslil porovnání ploch.
 */
export function packCircles(items: PackInput[], rMax = 62, rMin = 20, gap = 3): PackResult {
  if (items.length === 0) return { circles: [], minX: 0, minY: 0, width: 0, height: 0 };

  const maxValue = Math.max(...items.map((i) => i.value), 0);
  const sorted = [...items]
    .map((i) => ({ ...i, r: radiusFor(i.value, maxValue, rMax, rMin) }))
    .sort((a, b) => b.r - a.r || a.id.localeCompare(b.id));

  const placed: PackedCircle[] = [];
  const fits = (x: number, y: number, r: number) =>
    placed.every((p) => Math.hypot(p.x - x, p.y - y) >= p.r + r + gap - 0.01);

  for (const item of sorted) {
    if (placed.length === 0) {
      placed.push({ id: item.id, x: 0, y: 0, r: item.r });
      continue;
    }
    let best: PackedCircle | null = null;
    // spirála od středu ven; krok po úhlu je jemný, ať shluk drží pohromadě
    outer: for (let dist = item.r; dist < rMax * 8; dist += 3) {
      const steps = Math.max(12, Math.round((2 * Math.PI * dist) / 6));
      for (let s = 0; s < steps; s++) {
        // střídavě po i proti směru, ať shluk neroste jen na jednu stranu
        const angle = (2 * Math.PI * s) / steps + (placed.length % 2 ? Math.PI / steps : 0);
        const x = Math.cos(angle) * dist;
        const y = Math.sin(angle) * dist;
        if (fits(x, y, item.r)) {
          best = { id: item.id, x, y, r: item.r };
          break outer;
        }
      }
    }
    placed.push(best ?? { id: item.id, x: 0, y: (placed.length + 1) * (rMax * 2), r: item.r });
  }

  const minX = Math.min(...placed.map((c) => c.x - c.r));
  const maxX = Math.max(...placed.map((c) => c.x + c.r));
  const minY = Math.min(...placed.map((c) => c.y - c.r));
  const maxY = Math.max(...placed.map((c) => c.y + c.r));

  return { circles: placed, minX, minY, width: maxX - minX, height: maxY - minY };
}
