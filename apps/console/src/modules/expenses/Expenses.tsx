import { useEffect, useRef, useState } from 'react';
import { parseChange, maxChangeBytes, type Expense, type Ledger, type Reconciliation } from '../../../shared/expenses';
import { readJson, READ_TIMEOUT_MS } from '../../lib/read';
import { Timestamp } from '../Report';
import { Confirm } from '../Confirm';
import { Editor } from './Editor';
import { Import } from './Import';
import { Entries, Reconcile } from './Entries';
import { Timeline, Categories } from './Charts';
import { money, months } from './format';
import { byMonth, excluded, filters, matches, monthOf, summary, type Filter } from './summary';
import './expenses.css';

function Metric({ label, value, count }: { label: string; value: number | null; count: number }) {
  return (
    <div className="metric">
      <span>{label}</span>
      <strong>{money(value)}</strong>
      <small>{count ? count + (count === 1 ? ' receipt' : ' receipts') : 'No verified amount'}</small>
    </div>
  );
}

function Spending({ data, onEdit }: { data: Ledger; onEdit: (entry: Expense) => void }) {
  const years = [...new Set(data.expenses.map(row => row.date.split('-')[0]))].sort().reverse();
  const [year, setYear] = useState(years[0] ?? '');
  const [month, setMonth] = useState('');
  const [category, setCategory] = useState('');
  const [filter, setFilter] = useState<Filter>('All entries');
  const [search, setSearch] = useState('');
  const annual = data.expenses.filter(row => row.date.startsWith(year + '-'));
  const period = month ? annual.filter(row => monthOf(row) === month) : annual;
  const figures = summary(period);
  const unresolved = excluded(period);
  const categories = [...new Set(period.map(row => row.category))].sort();
  const query = search.toLowerCase().trim();
  const visible = period.filter(row => matches[filter](row) && (!category || row.category === category)
      && (!query || searchText(row).includes(query)))
    .sort((a, b) => b.date.localeCompare(a.date) || b.row - a.row);

  function reset() {
    setFilter('All entries');
    setCategory('');
    setSearch('');
  }
  function selectMonth(label: string) {
    reset();
    setMonth(label);
  }
  function selectCategory(label: string) {
    reset();
    setCategory(label);
  }

  if (!years.length) return <p className="panel">Add the first expense to the source sheet to begin tracking.</p>;
  return (
    <>
      <section className="panel stack expense-panel" aria-labelledby="spending-heading">
        <div className="section-heading">
          <h2 id="spending-heading">Paid expenses</h2>
          <div className="toolbar">
            <select aria-label="Year" value={year} onChange={event => { setYear(event.target.value); selectMonth(''); }}>
              {years.map(value => <option key={value}>{value}</option>)}
            </select>
            <select aria-label="Month" value={month} onChange={event => selectMonth(event.target.value)}>
              <option value="">All months</option>
              {months.map(label => <option key={label}>{label}</option>)}
            </select>
          </div>
        </div>
        <div className="metrics expense-metrics" aria-live="polite">
          <Metric label="Verified CAD" value={figures.total} count={figures.count} />
          <Metric label="Business-specific" value={figures.direct} count={figures.directCount} />
          <Metric label="Needs review" value={figures.review} count={figures.reviewCount} />
          <Metric label="Recorded GST/HST" value={figures.gst} count={figures.taxCount} />
        </div>
        <div className="expense-charts">
          <Timeline totals={byMonth(annual)} year={year} month={month} select={selectMonth} />
          <Categories categories={figures.categories} selected={category} select={selectCategory} />
        </div>
        {unresolved.length > 0 && (
          <details className="expense-exclusions" open>
            <summary>Excluded from verified CAD · {unresolved.reduce((count, group) => count + group.count, 0)} entries</summary>
            <dl>
              {unresolved.map(({ filter, currency, count, total }) => (
                <div key={filter + currency}>
                  <dt>{filter} · {count}</dt>
                  <dd>{money(total, currency)}</dd>
                </div>
              ))}
            </dl>
          </details>
        )}
      </section>
      <section className="panel stack" aria-labelledby="entries-heading">
        <div className="section-heading">
          <h2 id="entries-heading">Entries <span className="muted" aria-live="polite">({visible.length})</span></h2>
          <div className="toolbar expense-search">
            <input type="search" aria-label="Search entries" placeholder="Vendor, item or receipt ID"
              value={search} onChange={event => setSearch(event.target.value)} />
            <select value={category} aria-label="Category" onChange={event => setCategory(event.target.value)}>
              <option value="">All categories</option>
              {categories.map(label => <option key={label}>{label}</option>)}
            </select>
            <select value={filter} aria-label="Entry status" onChange={event => setFilter(event.target.value as Filter)}>
              {filters.map(label => <option key={label}>{label}</option>)}
            </select>
            {(category || search || filter !== 'All entries') && <button type="button" onClick={reset}>Clear filters</button>}
          </div>
        </div>
        <Entries key={JSON.stringify([year, month, category, filter, search])} rows={visible} onEdit={onEdit} />
      </section>
    </>
  );
}

function searchText(row: Expense) {
  return [row.vendor, row.item, row.category, row.receiptId, row.currency, row.notes, row.classification]
    .join(' ').toLowerCase();
}

type Dialog = 'expense' | 'task' | 'import' | { edit: Expense } | { resolve: Reconciliation };

function Dashboard({ data, reload, saved, reconcile, setReconcile }: {
  data: Ledger;
  reload: (saved: boolean) => void;
  saved: boolean;
  reconcile: boolean;
  setReconcile: (active: boolean) => void;
}) {
  const [dialog, setDialog] = useState<Dialog>();
  const lastRequest = useRef<{ body: string; key: string } | null>(null);
  const resolve = typeof dialog === 'object' && 'resolve' in dialog ? dialog.resolve : undefined;
  const entry = typeof dialog === 'object' && 'edit' in dialog ? dialog.edit : undefined;

  function close() {
    setDialog(undefined);
  }

  async function save(change: unknown) {
    parseChange(change);
    const body = JSON.stringify(change);
    if (new TextEncoder().encode(body).length > maxChangeBytes) throw Error('Split these entries into smaller batches.');
    if (lastRequest.current?.body !== body) lastRequest.current = { body, key: crypto.randomUUID() };
    const response = await fetch('/api/expenses', {
      method: 'POST', body, mode: 'same-origin', cache: 'no-store', redirect: 'error',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': lastRequest.current.key },
      signal: AbortSignal.timeout(READ_TIMEOUT_MS)
    }).catch(() => { throw Error('Could not confirm the save. Retry to check it safely.'); });
    if (response.status === 409) throw Error('This entry already exists or changed. Reload before editing it.');
    const result = response.ok && response.headers.get('content-type')?.includes('application/json')
      ? await response.json().catch(() => null) : null;
    if (!result || typeof result !== 'object' || !('ok' in result) || result.ok !== true)
      throw Error('Could not confirm the save. Check your owner session and retry.');
    close();
    reload(true);
  }

  return (
    <>
      <div className="section-heading expense-controls">
        <div className="toolbar expense-switch" role="group" aria-label="Expense views">
          <button type="button" aria-pressed={!reconcile} onClick={() => setReconcile(false)}>Ledger</button>
          <button type="button" aria-pressed={reconcile} onClick={() => setReconcile(true)}>
            To reconcile ({data.reconciliation.length})
          </button>
        </div>
        <div className="toolbar">
          <button type="button" onClick={() => reload(false)}>Reload</button>
          <button type="button" onClick={() => setDialog('import')}>Import from Dot</button>
          <button type="button" className="primary" onClick={() => setDialog(reconcile ? 'task' : 'expense')}>
            {reconcile ? 'Add task' : 'Add expense'}
          </button>
        </div>
      </div>
      {saved && <p role="status" className="badge positive">Changes saved.</p>}
      {reconcile ? (
        <section className="panel stack">
          <div>
            <h2>To reconcile</h2>
            <p>Open items across all years. Confirm the evidence and update the related expense before resolving a task.</p>
          </div>
          <Reconcile rows={data.reconciliation} onResolve={task => setDialog({ resolve: task })} />
        </section>
      ) : <Spending data={data} onEdit={expense => setDialog({ edit: expense })} />}
      <div className="section-heading caption">
        <p>Totals include verified paid CAD amounts. Missing charges and taxes appear as dashes.</p>
        <span>Loaded <Timestamp value={data.syncedAt} /></span>
      </div>
      {(dialog === 'expense' || dialog === 'task' || entry) && (
        <Editor entry={entry} task={dialog === 'task'} save={save} onClose={close} />
      )}
      {dialog === 'import' && <Import data={data} save={save} onClose={close} />}
      {resolve && <Confirm open title="Resolve this task?" variant="primary"
        message={resolve.merchant + ' · ' + resolve.missing + '. This closes the task and leaves expense amounts unchanged.'}
        confirmLabel="Resolve task" onCancel={close}
        onConfirm={() => save({ action: 'resolve', row: resolve.row, revision: resolve.revision })} />}
    </>
  );
}

export default function Expenses() {
  const [attempt, setAttempt] = useState(0);
  const [reconcile, setReconcile] = useState(false);
  const [data, setData] = useState<Ledger>();
  const [saved, setSaved] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void readJson<Ledger>('/api/expenses', controller.signal).then(result => {
      if (result.schemaVersion !== 1 || !Array.isArray(result.expenses) || !Array.isArray(result.reconciliation)) throw Error();
      if (!controller.signal.aborted) setData(result);
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [attempt]);
  function reload(didSave: boolean) {
    setSaved(didSave);
    setFailed(false);
    setData(undefined);
    setAttempt(value => value + 1);
  }
  if (failed) return <section className="panel section-heading">
    <p role="alert">{saved && 'Changes saved. '}The ledger is unavailable. Check your owner session and the ledger connection.</p>
    <button type="button" onClick={() => reload(false)}>Try again</button>
  </section>;
  return data ? <Dashboard data={data} reload={reload} saved={saved} reconcile={reconcile} setReconcile={setReconcile} />
    : <p role="status">Loading expenses…</p>;
}
