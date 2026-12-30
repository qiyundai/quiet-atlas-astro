import { useId, useState } from 'react';
import { expenseKey, type ExpenseData, type Ledger } from '../../../shared/expenses';
import { taskKey, type Proposal } from '../../../shared/proposals';
import { Confirm } from '../Confirm';
import { Timestamp } from '../Report';
import { Evidence } from './Entries';
import { money } from './format';
import './approvals.css';

type Decision = 'approve' | 'dismiss';
type Decide = (decision: Decision, ids: number[]) => Promise<void>;

function count(items: number, singular: string) {
  return items + ' ' + singular + (items === 1 ? '' : 's');
}

function ExpenseBreakdown({ entry }: { entry: ExpenseData }) {
  return (
    <div className="approval-breakdown">
      <dl>
        <div><dt>Category</dt><dd>{entry.category}</dd></div>
        <div><dt>Receipt or invoice ID</dt><dd>{entry.receiptId || '—'}</dd></div>
        <div><dt>Currency</dt><dd>{entry.currency}</dd></div>
        <div><dt>GST/HST</dt><dd>{money(entry.gst, entry.currency)}</dd></div>
        <div><dt>PST</dt><dd>{money(entry.pst, entry.currency)}</dd></div>
        <div><dt>Explicit GST/HST in CAD</dt><dd>{money(entry.gstCad)}</dd></div>
        {entry.status !== 'Paid receipt' && entry.cad !== null &&
          <div><dt>Unconfirmed CAD</dt><dd>{money(entry.cad)}</dd></div>}
      </dl>
      {entry.taxDetail && <p>{entry.taxDetail}</p>}
      {entry.notes && <p>{entry.notes}</p>}
    </div>
  );
}

function ProposalItem({ row, duplicate, checked, toggle }: {
  row: Proposal; duplicate: boolean; checked: boolean; toggle: () => void;
}) {
  const expense = row.kind === 'expense' ? row.data : undefined;
  const task = row.kind === 'task' ? row.data : undefined;
  const title = row.kind === 'expense' ? row.data.vendor : row.data.merchant;
  const match = expense ? 'Already in ledger' : 'Task already open';
  return (
    <li className="approval-row" data-selected={checked}>
      <label>
        <input type="checkbox" checked={checked} onChange={toggle}
          aria-label={'Select ' + title + ' · ' + (expense?.date ?? task?.missing) + (duplicate ? ' · ' + match : '')} />
      </label>
      <details>
        <summary>
          <span>
            <strong>{title}</strong>
            <span>{expense?.item ?? task?.missing}</span>
          </span>
          <span className="approval-status">
            {duplicate && <strong>{match}</strong>}
            {expense && <><span>{expense.status}</span><span>{expense.classification}</span></>}
            {task && <span>Reconciliation task</span>}
          </span>
          <span className="approval-amount">
            {expense && <>
              <strong>{money(expense.gross, expense.currency)}</strong>
              <time dateTime={expense.date}>{expense.date}</time>
            </>}
            {task && <strong>{task.priority} priority</strong>}
          </span>
        </summary>
        {expense && <ExpenseBreakdown entry={expense} />}
        {task && <p>{task.action || 'No next action provided.'}</p>}
      </details>
      <div className="approval-evidence">
        {row.data.evidence ? <Evidence url={row.data.evidence} /> : <span>No evidence link</span>}
        {expense && expense.status === 'Paid receipt' &&
          <span>{expense.cad === null ? 'CAD unverified' : money(expense.cad) + ' verified'}</span>}
      </div>
    </li>
  );
}

function DecisionPanel({ rows, matches, decide }: { rows: Proposal[]; matches: Set<number>; decide: Decide }) {
  const title = useId();
  const [ids, setIds] = useState<number[]>([]);
  const [decision, setDecision] = useState<Decision>();
  const selected = rows.filter(row => ids.includes(row.id));
  const expenses = selected.filter(row => row.kind === 'expense');
  const tasks = selected.length - expenses.length;
  const items = [expenses.length && count(expenses.length, 'expense'), tasks && count(tasks, 'task')]
    .filter(Boolean).join(' and ');
  const paid = expenses.flatMap(({ data }) => data.status === 'Paid receipt' && data.cad !== null ? [data.cad] : []);
  const amount = paid.length ? ' Verified charges total ' + money(paid.reduce((sum, value) => sum + value)) + '.' : '';
  const duplicates = rows.filter(row => matches.has(row.id));
  const newRows = rows.filter(row => !matches.has(row.id));
  const hasMatch = ids.some(id => matches.has(id));
  const approving = decision === 'approve';

  return (
    <section className="panel approval-batch" aria-labelledby={title}>
      <div className="section-heading">
        <div id={title}>
          <h3>{rows[0].source}</h3>
          <p><Timestamp value={rows[0].submittedAt} /></p>
        </div>
        <div className="toolbar">
          {newRows.length > 0 && <button type="button" onClick={() => setIds(newRows.map(row => row.id))}>
            Select new ({newRows.length})
          </button>}
          {duplicates.length > 0 && <button type="button" onClick={() => setIds(duplicates.map(row => row.id))}>
            Select matches ({duplicates.length})
          </button>}
        </div>
      </div>
      <ul>
        {rows.map(row => (
          <ProposalItem key={row.id} row={row} duplicate={matches.has(row.id)} checked={ids.includes(row.id)}
            toggle={() => setIds(current => current.includes(row.id)
              ? current.filter(id => id !== row.id) : [...current, row.id])} />
        ))}
      </ul>
      <div className="approval-actions">
        {hasMatch && <p className="notice">You can only dismiss matches. Update any existing invoices in the ledger first.</p>}
        <div className="section-heading">
          <div className="toolbar">
            <strong role="status">{selected.length} selected</strong>
            {ids.length > 0 && <button type="button" onClick={() => setIds([])}>Clear</button>}
          </div>
          <div className="toolbar">
            <button type="button" aria-haspopup="dialog" disabled={!ids.length} onClick={() => setDecision('dismiss')}>Dismiss</button>
            <button type="button" aria-haspopup="dialog" className="primary" disabled={!ids.length || hasMatch}
              onClick={() => setDecision('approve')}>Approve</button>
          </div>
        </div>
      </div>
      {decision && <Confirm open variant={approving ? 'primary' : 'danger'}
        title={(approving ? 'Approve ' : 'Dismiss ') + items + '?'}
        message={approving ? 'Add the selected items to Expenses.' + amount :
          'Remove these items from the approval queue. Your ledger and open tasks will stay unchanged.'}
        confirmLabel={approving ? 'Approve' : 'Dismiss'} onCancel={() => setDecision(undefined)}
        onConfirm={() => decide(decision, ids)} />}
    </section>
  );
}

export function Approvals({ pending, ledger, decide }: { pending: Proposal[]; ledger: Ledger; decide: Decide }) {
  if (!pending.length) return <p role="status" className="panel">No pending approvals. New submissions will appear here.</p>;

  const expenses = new Set(ledger.expenses.map(expenseKey));
  const tasks = new Set(ledger.reconciliation.map(taskKey));
  const matches = new Set<number>();
  const batches = new Map<string, Proposal[]>();
  for (const row of [...pending].sort((a, b) => b.submittedAt.localeCompare(a.submittedAt) || b.id - a.id)) {
    if (row.kind === 'expense' ? expenses.has(expenseKey(row.data)) : tasks.has(taskKey(row.data))) matches.add(row.id);
    const batch = batches.get(row.batch);
    if (batch) batch.push(row);
    else batches.set(row.batch, [row]);
  }
  return (
    <section className="stack" aria-labelledby="approvals-heading">
      <div className="section-heading">
        <div>
          <h2 id="approvals-heading">Awaiting approval</h2>
          <p>Open an item to check the details. Only approved items enter the ledger or reconciliation queue.</p>
        </div>
      </div>
      {[...batches.values()].map(rows => (
        <DecisionPanel key={rows.map(row => row.id).join(',')} rows={rows} matches={matches} decide={decide} />
      ))}
    </section>
  );
}
