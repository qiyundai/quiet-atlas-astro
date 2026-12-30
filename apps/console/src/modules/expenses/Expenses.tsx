import { useEffect, useRef, useState } from 'react';
import { parseChange, type Expense, type Ledger, type Reconciliation } from '../../../shared/expenses';
import type { Proposal } from '../../../shared/proposals';
import { readJson } from '../../lib/read';
import { expenseWriter, proposalsPath } from './request';
import { Approvals } from './Approvals';
import { Submit } from './Submit';
import { Connections } from './Connections';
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

  if (!years.length) return <p className="panel">Add an expense or approve a submission to begin tracking.</p>;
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

function Dashboard({ data, reload, saved, view, pending }: {
  data: Ledger;
  reload: (saved: boolean) => void;
  saved: boolean;
  view: string;
  pending: Proposal[] | null | undefined;
}) {
  const reconcile = view === '#reconcile';
  const connecting = view.startsWith('#connect=');
  const approving = view === '#approvals' || connecting;
  const [dialog, setDialog] = useState<Dialog>();
  const write = useRef(expenseWriter()).current;
  const resolve = typeof dialog === 'object' && 'resolve' in dialog ? dialog.resolve : undefined;
  const entry = typeof dialog === 'object' && 'edit' in dialog ? dialog.edit : undefined;

  function close() {
    setDialog(undefined);
  }

  async function save(change: unknown) {
    parseChange(change);
    await write('/api/expenses', change);
    close();
    reload(true);
  }

  async function decide(action: 'approve' | 'dismiss', ids: number[]) {
    await write(proposalsPath, { action, ids });
    reload(true);
  }

  return (
    <>
      <div className="section-heading expense-controls">
        <div className="toolbar expense-switch" role="group" aria-label="Expense views">
          <button type="button" aria-pressed={!reconcile && !approving} onClick={() => location.hash = 'ledger'}>Ledger</button>
          <button type="button" aria-pressed={approving} onClick={() => location.hash = 'approvals'}>
            Approvals{pending && <span className={pending.length ? 'pending-count' : ''}> ({pending.length})</span>}
          </button>
          <button type="button" aria-pressed={reconcile} onClick={() => location.hash = 'reconcile'}>
            To reconcile ({data.reconciliation.length})
          </button>
        </div>
        <div className="toolbar">
          <button type="button" onClick={() => reload(false)}>Reload</button>
          {approving ? <>
            <a className="button" href="#submit">Submit for review</a>
            <button type="button" className="primary" onClick={() => location.hash = 'connect='}>Dot access</button>
          </> : <>
          <button type="button" onClick={() => setDialog('import')}>Import from Dot</button>
          <button type="button" className="primary" onClick={() => setDialog(reconcile ? 'task' : 'expense')}>
            {reconcile ? 'Add task' : 'Add expense'}
          </button>
          </>}
        </div>
      </div>
      {saved && <p role="status" className="badge positive">Changes saved.</p>}
      {approving ? pending === null ? <p role="alert" className="notice">Approvals are unavailable. Reload to try again.</p>
        : pending ? <Approvals pending={pending} ledger={data} decide={decide} />
        : <p role="status">Loading approvals…</p>
      : reconcile ? (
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
      {connecting && <Connections key={view} code={view.slice('#connect='.length)} onClose={() => location.replace('#approvals')} />}
      {resolve && <Confirm open title="Resolve this task?" variant="primary"
        message={resolve.merchant + ' · ' + resolve.missing + '. This closes the task and leaves expense amounts unchanged.'}
        confirmLabel="Resolve task" onCancel={close}
        onConfirm={() => save({ action: 'resolve', row: resolve.row, revision: resolve.revision })} />}
    </>
  );
}

function LedgerView({ view }: { view: string }) {
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState<Proposal[] | null>();
  const [data, setData] = useState<Ledger>();
  const [saved, setSaved] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void readJson<{ pending: Proposal[] }>(proposalsPath, controller.signal).then(result => {
      if (!Array.isArray(result.pending)) throw Error();
      if (!controller.signal.aborted) setPending(result.pending);
    }).catch(() => { if (!controller.signal.aborted) setPending(null); });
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
    setPending(undefined);
    setAttempt(value => value + 1);
  }
  if (failed) return <section className="panel section-heading">
    <p role="alert">{saved && 'Changes saved. '}The ledger is unavailable. Check your owner session and the ledger connection.</p>
    <button type="button" onClick={() => reload(false)}>Try again</button>
  </section>;
  return data ? <Dashboard data={data} reload={reload} saved={saved} view={view} pending={pending} />
    : <p role="status">Loading expenses…</p>;
}

export default function Expenses() {
  const [view, setView] = useState(location.hash);
  useEffect(() => {
    const navigate = () => setView(location.hash);
    window.addEventListener('hashchange', navigate);
    return () => window.removeEventListener('hashchange', navigate);
  }, []);
  return view === '#submit' ? <Submit /> : <LedgerView view={view} />;
}
