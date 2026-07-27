import { useMemo, useState } from 'react';
import type { Event } from '../types';
import { eventStats, fillMissingDays, usedCurrencies } from '../lib/stats';
import { formatDate, formatMoney } from '../lib/format';
import { BarList, DayColumns, Donut, GroupedBars, StatTile, TableView } from '../charts';
import { Avatar } from '../ui';
import { CategoryGlyph } from '../icons';
import { ArtNoStats } from '../illustrations';

export function StatsTab({ event, myMemberId }: { event: Event; myMemberId?: string }) {
  const stats = useMemo(() => eventStats(event), [event]);
  const [view, setView] = useState<'kategorie' | 'lide'>('kategorie');

  if (event.expenses.length === 0) {
    return (
      <div className="content">
        <div className="empty">
          <ArtNoStats />
          Až zapíšeš první útraty, uvidíš tady, kdo nejvíc platil a za co peníze utekly.
        </div>
      </div>
    );
  }

  const currencies = usedCurrencies(event);
  const dayPoints = fillMissingDays(stats.days).map((d) => ({
    date: d.date,
    amount: d.amount,
    label: shortDate(d.date),
  }));

  return (
    <div className="content">
      {/* Graf první – celková částka je hned uprostřed prstence. */}
      <div className="card">
        <Donut
          currency={stats.currency}
          centerLabel="Celkem utraceno"
          slices={stats.categories.map((c) => ({ key: c.category, label: c.label, value: c.amount }))}
        />
      </div>

      <div className="stat-grid">
        <StatTile
          label="Na osobu"
          value={formatMoney(stats.perPerson, stats.currency)}
          sub={`${event.members.length} ${plural(event.members.length, 'člen', 'členové', 'členů')}`}
        />
        <StatTile
          label="Na den"
          value={formatMoney(stats.perDay, stats.currency)}
          sub={`${stats.dayCount} ${plural(stats.dayCount, 'den', 'dny', 'dní')}`}
        />
        <StatTile
          label="Útrat"
          value={String(stats.expenseCount)}
          sub={currencies.length > 1 ? `v měnách ${currencies.join(', ')}` : undefined}
        />
        <StatTile
          label="Největší útrata"
          value={stats.biggest ? formatMoney(stats.biggest.amount, stats.currency) : '–'}
          sub={stats.biggest?.expense.title}
        />
      </div>

      {currencies.length > 1 && (
        <div className="hint">
          Akce míchá měny – vše je přepočítané kurzem uloženým u jednotlivých útrat na {stats.currency}.
        </div>
      )}

      <div className="seg">
        <button className={view === 'kategorie' ? 'on' : ''} onClick={() => setView('kategorie')}>
          Za co
        </button>
        <button className={view === 'lide' ? 'on' : ''} onClick={() => setView('lide')}>
          Kdo
        </button>
      </div>

      {view === 'kategorie' ? (
        <div className="card">
          <BarList
            currency={stats.currency}
            rows={stats.categories.map((c) => ({
              key: c.category,
              lead: <CategoryGlyph category={c.category} />,
              label: c.label,
              value: c.amount,
              meta: `· ${Math.round(c.pct)} %`,
            }))}
          />
          <TableView
            headers={['Kategorie', 'Částka', 'Podíl']}
            rows={stats.categories.map((c) => [
              c.label,
              formatMoney(c.amount, stats.currency),
              `${c.pct.toFixed(1)} %`,
            ])}
          />
        </div>
      ) : (
        <div className="card">
          <GroupedBars
            currency={stats.currency}
            labelA="Zaplatil"
            labelB="Spotřeboval"
            rows={stats.members.map((m) => ({
              key: m.member.id,
              lead: <Avatar member={m.member} size="sm" />,
              label: m.member.id === myMemberId ? `${m.member.name} (ty)` : m.member.name,
              a: m.paid,
              b: m.share,
              mine: m.member.id === myMemberId,
            }))}
          />
          <TableView
            headers={['Člen', 'Zaplatil', 'Spotřeboval', 'Rozdíl']}
            rows={stats.members.map((m) => [
              m.member.name,
              formatMoney(m.paid, stats.currency),
              formatMoney(m.share, stats.currency),
              (m.paid - m.share > 0 ? '+' : '') + formatMoney(m.paid - m.share, stats.currency),
            ])}
          />
        </div>
      )}

      <div className="card">
        <div className="section-label" style={{ margin: '0 0 8px' }}>
          Útraty po dnech
        </div>
        <DayColumns points={dayPoints} currency={stats.currency} />
        <TableView
          headers={['Den', 'Utraceno']}
          rows={stats.days.map((d) => [formatDate(d.date), formatMoney(d.amount, stats.currency)])}
        />
      </div>
    </div>
  );
}

function shortDate(iso: string): string {
  const [, m, d] = iso.split('-').map(Number);
  return `${d}. ${m}.`;
}

function plural(n: number, one: string, few: string, many: string): string {
  if (n === 1) return one;
  if (n >= 2 && n <= 4) return few;
  return many;
}
