import { useEffect, useId, useRef, useState } from 'react';
import { evidenceLink, type Expense, type Reconciliation } from '../../../shared/expenses';
import { money } from './format';
import './entries.css';

const pageSize = 10;
const day = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric'
});

export function Evidence({ url }: { url: string }) {
  const link = evidenceLink(url);
  return link ? <a href={link.href} target="_blank" rel="noopener noreferrer">View evidence in {link.source}</a> : null;
}

type EditEntry = (entry: Expense) => void;
type EntryProps = { rows: Expense[]; onEdit: EditEntry };

function EntryDetails({ entry, onEdit, onClose }: { entry: Expense; onEdit: EditEntry; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog className="panel confirm-dialog ledger-details" ref={dialog} aria-labelledby={title} onClose={onClose}>
      <div className="section-heading">
        <h2 id={title}>Expense details</h2>
        <button type="button" onClick={() => dialog.current?.close()}>Close</button>
      </div>
      <div>
        <h3>{entry.vendor}</h3>
        <p><time dateTime={entry.date}>{day.format(Date.parse(entry.date))}</time> · {entry.category}</p>
        {entry.item && <p>{entry.item}</p>}
      </div>
      <dl>
        <dt>Evidence</dt><dd>{entry.status}</dd>
        <dt>Business use</dt><dd>{entry.classification}</dd>
        <dt>Receipt or invoice ID</dt><dd>{entry.receiptId || '—'}</dd>
        <dt>Original amount</dt><dd>{money(entry.gross, entry.currency)}</dd>
        <dt>GST/HST</dt><dd>{money(entry.gst, entry.currency)}</dd>
        <dt>PST</dt><dd>{money(entry.pst, entry.currency)}</dd>
        <dt>Verified CAD paid</dt>
        <dd>{entry.status === 'Paid receipt' ? money(entry.cad) : 'Payment unconfirmed'}</dd>
        <dt>Explicit GST/HST in CAD</dt><dd>{money(entry.gstCad)}</dd>
      </dl>
      {entry.taxDetail && <p>{entry.taxDetail}</p>}
      {entry.notes && <div><h3>Notes</h3><p>{entry.notes}</p></div>}
      <div className="toolbar ledger-actions">
        <Evidence url={entry.evidence} />
        <button type="button" className="primary" aria-haspopup="dialog" onClick={() => {
          dialog.current?.close();
          onEdit(entry);
        }}>Edit</button>
      </div>
    </dialog>
  );
}

function ExpensePage({ rows, onEdit }: EntryProps) {
  const [start, setStart] = useState(0);
  const [selected, setSelected] = useState<Expense>();
  const end = Math.min(rows.length, start + pageSize);
  return (
    <div className="stack">
      <div className="section-heading">
        <p role="status">{start + 1}–{end} of {rows.length} {rows.length === 1 ? 'entry' : 'entries'}</p>
        {rows.length > pageSize && (
          <div className="toolbar">
            <button type="button" disabled={!start} onClick={() => setStart(start - pageSize)}>Previous</button>
            <button type="button" disabled={end === rows.length} onClick={() => setStart(end)}>Next</button>
          </div>
        )}
      </div>
      <table className="ledger-entries" aria-label="Expense entries" role="table">
        <thead role="rowgroup">
          <tr role="row">
            {['Date', 'Vendor', 'Status', 'Original', 'Paid CAD', ''].map(label => (
              <th key={label} role="columnheader" scope="col" aria-label={label ? undefined : 'Details'}>{label}</th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {rows.slice(start, end).map(entry => {
            const paid = entry.status === 'Paid receipt';
            return (
              <tr key={entry.row} role="row">
                <td role="cell" className="ledger-date">
                  <time dateTime={entry.date}>{day.format(Date.parse(entry.date))}</time>
                </td>
                <th role="rowheader" scope="row" className="ledger-vendor">
                  {entry.vendor}<small>{entry.category}</small>
                </th>
                <td role="cell" className="ledger-status">
                  <span className={paid ? 'badge positive' : 'badge warning'}>
                    {entry.status === 'Enrollment; receipt needed' ? 'Receipt needed' : entry.status}
                  </span>
                  <small>{entry.classification}</small>
                </td>
                <td role="cell" className="ledger-original">
                  <small className="ledger-mobile-label">Original</small>
                  {money(entry.gross, entry.currency)}
                </td>
                <td role="cell" className="ledger-paid">
                  <small className="ledger-mobile-label">Paid CAD</small>
                  <strong>{paid ? money(entry.cad) : '—'}</strong>
                </td>
                <td role="cell" className="ledger-action">
                  <button type="button" aria-haspopup="dialog" aria-label={`Details for ${entry.vendor} on ${entry.date}`}
                    onClick={() => setSelected(entry)}>Details</button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {selected && <EntryDetails entry={selected} onEdit={onEdit} onClose={() => setSelected(undefined)} />}
    </div>
  );
}

export function Entries({ rows, onEdit }: EntryProps) {
  if (!rows.length) return <p role="status">No expenses match. Try another month or clear your filters.</p>;
  return <ExpensePage key={rows.map(entry => entry.row).join(',')} rows={rows} onEdit={onEdit} />;
}

const priorities = { High: 'warning', Medium: 'info', Low: '' } as const;

export function Reconcile({ rows, onResolve }: {
  rows: Reconciliation[];
  onResolve: (task: Reconciliation) => void;
}) {
  if (!rows.length) return <p role="status">No reconciliation tasks in this view.</p>;
  return (
    <div className="stack ledger-queue">
      {Object.entries(priorities).map(([priority, tone]) => {
        const tasks = rows.filter(task => task.priority === priority);
        if (!tasks.length) return null;
        return (
          <section key={priority}>
            <h3 className="toolbar">{priority} priority <span className={`badge ${tone}`}>{tasks.length}</span></h3>
            <ul>
              {tasks.map(task => (
                <li key={task.row}>
                  <h4>{task.merchant}</h4>
                  <div>
                    <strong>{task.missing}</strong>
                    {task.action && <p>{task.action}</p>}
                    <div className="toolbar ledger-actions">
                      <Evidence url={task.evidence} />
                      <button type="button" aria-haspopup="dialog" onClick={() => onResolve(task)}>Resolve</button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
