import { useState } from 'react';
import { money } from './format';
import type { byMonth, summary } from './summary';

type ChartProps = {
  totals: ReturnType<typeof byMonth>;
  year: string;
  month: string;
  select: (label: string) => void;
};

const percent = 100;
export function Timeline({ totals, year, month, select }: ChartProps) {
  const [focus, setFocus] = useState('');
  const positive = Math.max(0, ...totals.map(row => row.value ?? 0));
  const negative = Math.min(0, ...totals.map(row => row.value ?? 0));
  const range = positive - negative;
  const baseline = range ? percent * positive / range : percent;
  const current = totals.find(row => row.label === (focus || month));
  const reading = (value: number | null) => value == null ? 'No verified CAD' : money(value);
  return (
    <section className="expense-trend" aria-label="Monthly spending">
      <div className="section-heading">
        <h3>Monthly spending · {year}</h3>
        <span className="caption">{current ? current.label + ' · ' + reading(current.value) : 'Select a month'}</span>
      </div>
      <div className="expense-columns">
        {totals.map(({label, value}) => {
          const height = range ? percent * Math.abs(value ?? 0) / range : 0;
          const refund = value !== null && value < 0;
          return (
            <button type="button" key={label} aria-pressed={month === label}
              aria-label={label + ' · ' + reading(value)}
              onClick={() => select(label === month ? '' : label)}
              onFocus={() => setFocus(label)} onBlur={() => setFocus('')}
              onPointerEnter={() => setFocus(label)} onPointerLeave={() => setFocus('')}>
              <svg width="100%" aria-hidden="true">
                <line x1="0" x2="100%" y1={baseline + '%'} y2={baseline + '%'} />
                {height > 0 && <rect width="100%" height={height + '%'} data-refund={refund}
                  y={(refund ? baseline : baseline - height) + '%'} />}
              </svg>
              <span>{label}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

export function Categories({ categories, selected, select }: {
  categories: ReturnType<typeof summary>['categories'];
  selected: string;
  select: (category: string) => void;
}) {
  const peak = Math.max(0, ...categories.map(row => Math.abs(row.value)));
  return (
    <section className="expense-breakdown" aria-label="Spending by category">
      <h3>By category</h3>
      {categories.length ? (
        <div className="expense-rank">
          {categories.map(({ label, value }) => (
            <button type="button" key={label} aria-pressed={selected === label}
              aria-label={`Filter entries by ${label}, ${money(value)}`}
              onClick={() => select(selected === label ? '' : label)}>
              <span>{label}</span><strong>{money(value)}</strong>
              {peak > 0 && <meter aria-hidden="true" value={Math.abs(value)} max={peak} data-refund={value < 0} />}
            </button>
          ))}
        </div>
      ) : <p>No verified CAD charges in this period.</p>}
    </section>
  );
}
