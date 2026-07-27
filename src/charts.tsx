import { useId, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { formatMoney } from './lib/format';
import { packCircles } from './lib/pack';

/**
 * Grafy jsou inline SVG bez knihovny – appka musí fungovat offline a bundle zůstat malý.
 * Barvy jdou přes CSS proměnné (--chart-*), aby světlý i tmavý režim měl vlastní odstíny.
 * Hodnoty jsou vždy čitelné i bez barev: každý řádek nese jméno i částku textem.
 */

const BAR_H = 14; // ≤24px, tenká marka
const RADIUS = 4; // zaoblený konec u dat, hranatý u základny

/** Vodorovný pruh s 4px zaoblením jen na konci s daty. */
function Bar({ x, y, w, h, fill }: { x: number; y: number; w: number; h: number; fill: string }) {
  const r = Math.min(RADIUS, Math.max(0, w));
  if (w <= 0.5) return null;
  return (
    <path
      className="bar-grow"
      d={`M${x},${y} H${x + w - r} a${r},${r} 0 0 1 ${r},${r} V${y + h - r} a${r},${r} 0 0 1 ${-r},${r} H${x} Z`}
      fill={fill}
    />
  );
}

/** Svislý sloupec se zaoblenou hlavou. */
function Column({ x, y, w, h, fill }: { x: number; y: number; w: number; h: number; fill: string }) {
  if (h <= 0.5) return null;
  const r = Math.min(RADIUS, w / 2, h);
  return (
    <path
      className="col-grow"
      d={`M${x},${y + h} V${y + r} a${r},${r} 0 0 1 ${r},${-r} H${x + w - r} a${r},${r} 0 0 1 ${r},${r} V${y + h} Z`}
      fill={fill}
    />
  );
}

export interface BarRow {
  key: string;
  /** vlevo před jménem (emoji kategorie nebo avatar člena) */
  lead?: ReactNode;
  label: string;
  value: number;
  /** doplňkový text vpravo pod částkou (např. procenta) */
  meta?: string;
}

/**
 * Žebříček „kdo/co nejvíc“ – porovnání velikostí, takže jeden odstín pro všechny
 * pruhy. Identitu nese text, ne barva.
 */
export function BarList({
  rows,
  currency,
  emptyText = 'Zatím není co ukázat.',
}: {
  rows: BarRow[];
  currency: string;
  emptyText?: string;
}) {
  if (rows.length === 0) return <div className="hint">{emptyText}</div>;
  const max = Math.max(...rows.map((r) => r.value), 1);

  return (
    <div className="barlist">
      {rows.map((r) => (
        <div className="barlist-row" key={r.key}>
          <div className="barlist-head">
            {r.lead && <span className="barlist-lead">{r.lead}</span>}
            <span className="barlist-label">{r.label}</span>
            <span className="barlist-value">
              {formatMoney(r.value, currency)}
              {r.meta && <span className="barlist-meta"> {r.meta}</span>}
            </span>
          </div>
          <svg
            className="barlist-track"
            viewBox={`0 0 100 ${BAR_H}`}
            preserveAspectRatio="none"
            height={BAR_H}
            role="presentation"
          >
            <rect x="0" y="0" width="100" height={BAR_H} rx="3" className="chart-track" />
            <Bar x={0} y={0} w={(r.value / max) * 100} h={BAR_H} fill="var(--chart-series-1)" />
          </svg>
        </div>
      ))}
    </div>
  );
}

export interface GroupedRow {
  key: string;
  lead?: ReactNode;
  label: string;
  a: number;
  b: number;
  /** muj radek – zvyrazni se, at je hned jasne, ktery jsem ja */
  mine?: boolean;
}

/**
 * Dvě série na osobu (zaplatil vs. spotřeboval). Legenda je vždy přítomná,
 * mezi pruhy je 2px mezera v barvě povrchu.
 */
export function GroupedBars({
  rows,
  currency,
  labelA,
  labelB,
}: {
  rows: GroupedRow[];
  currency: string;
  labelA: string;
  labelB: string;
}) {
  if (rows.length === 0) return <div className="hint">Zatím není co ukázat.</div>;
  const max = Math.max(...rows.flatMap((r) => [r.a, r.b]), 1);

  return (
    <div>
      <div className="chart-legend">
        <span className="chart-legend-item">
          <span className="chart-swatch" style={{ background: 'var(--chart-series-1)' }} />
          {labelA}
        </span>
        <span className="chart-legend-item">
          <span className="chart-swatch" style={{ background: 'var(--chart-series-2)' }} />
          {labelB}
        </span>
      </div>
      <div className="barlist">
        {rows.map((r) => (
          <div className={`barlist-row ${r.mine ? 'barlist-row--mine' : ''}`} key={r.key}>
            <div className="barlist-head">
              {r.lead && <span className="barlist-lead">{r.lead}</span>}
              <span className="barlist-label">{r.label}</span>
              <span className="barlist-value">{formatMoney(r.a, currency)}</span>
            </div>
            <svg
              className="barlist-track"
              viewBox={`0 0 100 ${BAR_H * 2 + 2}`}
              preserveAspectRatio="none"
              height={BAR_H * 2 + 2}
              role="presentation"
            >
              <Bar x={0} y={0} w={(r.a / max) * 100} h={BAR_H} fill="var(--chart-series-1)" />
              <Bar x={0} y={BAR_H + 2} w={(r.b / max) * 100} h={BAR_H} fill="var(--chart-series-2)" />
            </svg>
            <div className="barlist-sub">
              {labelB}: {formatMoney(r.b, currency)}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export interface DayPoint {
  date: string;
  amount: number;
  label: string;
}

/**
 * Útraty po dnech. Sloupce, ne spojnice – jde o velikost v jednotlivých dnech,
 * ne o spojitý trend. Ťuknutí na sloupec ukáže hodnotu; všechny hodnoty jsou
 * navíc dostupné v tabulce pod grafem.
 */
export function DayColumns({ points, currency }: { points: DayPoint[]; currency: string }) {
  const [active, setActive] = useState<number | null>(null);
  const titleId = useId();
  if (points.length === 0) return <div className="hint">Zatím není co ukázat.</div>;

  const max = Math.max(...points.map((p) => p.amount), 1);
  const W = 100;
  const H = 64;
  const gap = points.length > 1 ? 2 : 0;
  const slot = W / points.length;
  const barW = Math.max(1.5, Math.min(slot - gap, 10));
  const shown = active !== null ? points[active] : null;
  // popisek dne uvádíme jen u krajů a u maxima, ať se na mobilu nepřekrývají
  const maxIndex = points.reduce((best, p, i) => (p.amount > points[best].amount ? i : best), 0);

  return (
    <div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        className="daychart"
        aria-labelledby={titleId}
        role="img"
      >
        <title id={titleId}>Útraty po dnech</title>
        <line x1="0" y1={H - 0.5} x2={W} y2={H - 0.5} className="chart-axis" vectorEffect="non-scaling-stroke" />
        {points.map((p, i) => {
          const h = (p.amount / max) * (H - 6);
          const x = i * slot + (slot - barW) / 2;
          return (
            <g key={p.date} onPointerEnter={() => setActive(i)} onPointerLeave={() => setActive(null)}>
              {/* širší neviditelný terč, ať se na mobilu dá trefit */}
              <rect x={i * slot} y={0} width={slot} height={H} fill="transparent" onPointerDown={() => setActive(i)} />
              <Column
                x={x}
                y={H - h}
                w={barW}
                h={h}
                fill={active === i ? 'var(--chart-series-2)' : 'var(--chart-series-1)'}
              />
            </g>
          );
        })}
      </svg>
      <div className="daychart-labels">
        <span>{points[0].label}</span>
        {points.length > 2 && <span className="daychart-peak">max {points[maxIndex].label}</span>}
        <span>{points[points.length - 1].label}</span>
      </div>
      <div className="hint" style={{ minHeight: 18 }}>
        {shown
          ? `${shown.label}: ${formatMoney(shown.amount, currency)}`
          : `Nejvíc ${points[maxIndex].label}: ${formatMoney(points[maxIndex].amount, currency)}`}
      </div>
    </div>
  );
}

export interface DonutSlice {
  key: string;
  label: string;
  value: number;
  lead?: ReactNode;
}

/**
 * Prstenec s celkem uprostřed. V kroužku jsou jen 4 největší položky a zbytek
 * se slévá do „Ostatní“ – víc než 4 barvy nejde odlišit spolehlivě ani pro
 * barvoslepé (ověřeno validátorem palety). Přesné hodnoty všech položek nese
 * seznam pod grafem, takže se žádné číslo neztratí.
 */
export function Donut({
  slices,
  currency,
  centerLabel = 'Celkem',
  maxSlices = 4,
}: {
  slices: DonutSlice[];
  currency: string;
  centerLabel?: string;
  maxSlices?: number;
}) {
  const [active, setActive] = useState<string | null>(null);
  const titleId = useId();

  const positive = slices.filter((s) => s.value > 0);
  const total = positive.reduce((a, s) => a + s.value, 0);
  if (positive.length === 0 || total <= 0) return null;

  const sorted = [...positive].sort((a, b) => b.value - a.value);
  const head = sorted.slice(0, maxSlices);
  const tail = sorted.slice(maxSlices);
  const ring: (DonutSlice & { slot: number })[] = head.map((s, i) => ({ ...s, slot: i + 1 }));
  if (tail.length > 0) {
    ring.push({
      key: '__rest__',
      label: `Ostatní (${tail.length})`,
      value: tail.reduce((a, s) => a + s.value, 0),
      slot: 0, // neutrální šedá – „není to samostatná kategorie“
    });
  }

  // Kruh o poloměru R: obvod rozdělíme přes stroke-dasharray, mezera 2 px v barvě povrchu.
  const R = 54;
  const C = 2 * Math.PI * R;
  const GAP = 2;
  let offset = 0;
  const arcs = ring.map((s) => {
    const frac = s.value / total;
    const len = Math.max(0, C * frac - GAP);
    const arc = { ...s, len, offset, frac };
    offset += C * frac;
    return arc;
  });

  const shown = active ? arcs.find((a) => a.key === active) : null;

  return (
    <div className="donut-wrap">
      <div className="donut-figure">
        <svg viewBox="0 0 140 140" className="donut" aria-labelledby={titleId} role="img">
          <title id={titleId}>Rozdělení podle kategorií</title>
          <g transform="rotate(-90 70 70)">
            {arcs.map((a) => (
              <circle
                key={a.key}
                cx="70"
                cy="70"
                r={R}
                className={`donut-arc donut-slot-${a.slot} ${active === a.key ? 'donut-arc--active' : ''}`}
                strokeDasharray={`${a.len} ${C - a.len}`}
                strokeDashoffset={-a.offset}
                onPointerEnter={() => setActive(a.key)}
                onPointerLeave={() => setActive(null)}
                onPointerDown={() => setActive((k) => (k === a.key ? null : a.key))}
              />
            ))}
          </g>
        </svg>
        <div className="donut-center">
          <div className="donut-center-label">{shown ? shown.label : centerLabel}</div>
          <div className="donut-center-value">{formatMoney(shown ? shown.value : total, currency)}</div>
          {shown && <div className="donut-center-sub">{Math.round(shown.frac * 100)} %</div>}
        </div>
      </div>
      <div className="donut-legend">
        {arcs.map((a) => (
          <button
            key={a.key}
            className={`donut-key ${active === a.key ? 'donut-key--on' : ''}`}
            onClick={() => setActive((k) => (k === a.key ? null : a.key))}
          >
            <span className={`donut-dot donut-slot-${a.slot}`} />
            {a.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export interface BalanceBubble {
  id: string;
  name: string;
  /** kladná = ostatní mu dluží, záporná = dluží on */
  balance: number;
}

/**
 * Bublinový přehled bilancí – na první pohled je vidět, kolik lidí ve skupině je
 * a kdo je nejvíc v plusu či minusu. Plocha kroužku odpovídá částce (viz pack.ts),
 * znaménko nese vždy i text, takže význam nestojí jen na barvě.
 */
export function BalanceBubbles({
  people,
  currency,
  myId,
  maxBubbles = 9,
}: {
  people: BalanceBubble[];
  currency: string;
  /** moje bublina dostane výrazný prstenec */
  myId?: string;
  maxBubbles?: number;
}) {
  const [active, setActive] = useState<string | null>(null);

  const nonZero = people.filter((p) => p.balance !== 0);
  const shown = nonZero.slice(0, maxBubbles);
  const rest = nonZero.length - shown.length;

  const packed = useMemo(() => {
    const items = shown.map((p) => ({ id: p.id, value: Math.abs(p.balance) }));
    if (rest > 0) items.push({ id: '__rest__', value: 0 });
    return packCircles(items);
  }, [shown.map((p) => p.id + ':' + p.balance).join('|'), rest]);

  if (nonZero.length === 0) return null;

  const byId = new Map(shown.map((p) => [p.id, p]));
  const pad = 4;

  return (
    <div>
      <svg
        className="bubbles"
        viewBox={`${packed.minX - pad} ${packed.minY - pad} ${packed.width + pad * 2} ${packed.height + pad * 2}`}
        role="img"
        aria-label="Přehled bilancí členů"
      >
        {packed.circles.map((c) => {
          const person = byId.get(c.id);
          if (!person) {
            // shrnutí zbytku, když se všichni nevejdou
            return (
              <g key={c.id} className="bubble bubble--rest">
                <circle cx={c.x} cy={c.y} r={c.r} />
                <text x={c.x} y={c.y} className="bubble-rest-label">
                  +{rest}
                </text>
              </g>
            );
          }
          const positive = person.balance > 0;
          const isActive = active === c.id;
          // popisek jen tam, kde se vejde – malé bubliny by ho ořízly
          const showLabel = c.r >= 30;
          const showAmount = c.r >= 38;
          return (
            <g
              key={c.id}
              className={`bubble ${positive ? 'bubble--pos' : 'bubble--neg'} ${isActive ? 'bubble--active' : ''} ${c.id === myId ? 'bubble--mine' : ''}`}
              onPointerEnter={() => setActive(c.id)}
              onPointerLeave={() => setActive(null)}
              onPointerDown={() => setActive(c.id)}
            >
              <circle cx={c.x} cy={c.y} r={c.r} />
              {showLabel && (
                <text x={c.x} y={c.y - (showAmount ? 7 : 0)} className="bubble-name">
                  {c.id === myId ? 'TY' : clip(person.name, Math.floor(c.r / 4.4))}
                </text>
              )}
              {showAmount && (
                <text x={c.x} y={c.y + 12} className="bubble-amount">
                  {formatMoney(person.balance, currency)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <div className="hint bubbles-caption">
        {active && byId.has(active)
          ? `${byId.get(active)!.name}: ${
              byId.get(active)!.balance > 0 ? 'dostane zpátky' : 'má poslat'
            } ${formatMoney(Math.abs(byId.get(active)!.balance), currency)}`
          : `${nonZero.length} ${plural(nonZero.length, 'člověk', 'lidé', 'lidí')} má co vyrovnávat · velikost kroužku = velikost částky`}
      </div>
    </div>
  );
}

function clip(name: string, max: number): string {
  if (max < 3) return name.slice(0, 1);
  return name.length > max ? name.slice(0, Math.max(1, max - 1)) + '…' : name;
}

function plural(n: number, one: string, few: string, many: string): string {
  if (n === 1) return one;
  if (n >= 2 && n <= 4) return few;
  return many;
}

/** Souhrnné číslo – tady je „grafem“ samotná hodnota. */
export function StatTile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="stat-tile">
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  );
}

/** Rozbalovací tabulka s přesnými hodnotami – graf nikdy není jediná cesta k číslu. */
export function TableView({ headers, rows }: { headers: string[]; rows: string[][] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="tableview">
      <button className="tableview-toggle" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        {open ? '▾' : '▸'} Tabulka s čísly
      </button>
      {open && (
        <div className="tableview-scroll">
          <table>
            <thead>
              <tr>
                {headers.map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  {r.map((c, j) => (
                    <td key={j}>{c}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
