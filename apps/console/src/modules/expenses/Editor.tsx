import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import type { Expense } from '../../../shared/expenses';
import './editor.css';

interface EditorProps {
  entry?: Expense;
  task?: boolean;
  onClose: () => void;
  save: (change: unknown) => Promise<void>;
}

const centsPerUnit = 100;
const unknownCurrency = 'Unspecified $';
const amountFields = ['gross', 'gst', 'pst', 'cad', 'gstCad'] as const;

function changeFor(form: HTMLFormElement, task: boolean, entry?: Expense) {
  const fields = new FormData(form);
  const values: Record<string, string> = {};
  fields.forEach((value, key) => { values[key] = String(value); });
  if (task) return { action: 'add', expenses: [], reconciliation: [values] };

  const amounts = Object.fromEntries(amountFields.map(key => {
    const raw = fields.get(key);
    return [key, raw ? Number(raw) : null];
  }));
  const currency = String(values.currency).trim();
  const expense = {
    ...values, ...amounts,
    currency: currency === unknownCurrency ? currency : currency.toUpperCase()
  };
  return entry
    ? { action: 'edit', row: entry.row, revision: entry.revision, expense }
    : { action: 'add', expenses: [expense], reconciliation: [] };
}

function Amount({ label, name, cents }: {
  label: string;
  name: typeof amountFields[number];
  cents?: number | null;
}) {
  return (
    <label>{label}
      <input type="number" name={name} inputMode="decimal" step={1 / centsPerUnit}
        placeholder="Unknown" defaultValue={cents == null ? '' : cents / centsPerUnit} />
    </label>
  );
}

function ExpenseFields({ entry }: { entry?: Expense }) {
  const currencies = useId();
  return (
    <>
      <label>Vendor<input required name="vendor" defaultValue={entry?.vendor} /></label>
      <label>Date<input required name="date" type="date" defaultValue={entry?.date} /></label>
      <label>Item<input required name="item" defaultValue={entry?.item} /></label>
      <label>Category<input required name="category" defaultValue={entry?.category} /></label>
      <label>Evidence status
        <select name="status" defaultValue={entry?.status ?? 'Invoice only'}>
          <option>Invoice only</option>
          <option>Paid receipt</option>
          <option value="Enrollment; receipt needed">Receipt needed</option>
        </select>
      </label>
      <label>Business use
        <select name="classification" defaultValue={entry?.classification ?? 'Review allocation'}>
          <option>Review allocation</option>
          <option>Review purpose</option>
          <option>Business-specific</option>
        </select>
      </label>
      <label>Currency
        <input required name="currency" list={currencies} pattern="[a-zA-Z]{3}|Unspecified \$"
          title="Enter a three-letter currency code or choose Unspecified $" defaultValue={entry?.currency ?? unknownCurrency} />
        <datalist id={currencies}>
          <option value="CAD" /><option value="USD" /><option value={unknownCurrency} />
        </datalist>
      </label>
      <Amount name="gross" label="Original amount" cents={entry?.gross} />
      <Amount name="cad" label="Verified CAD paid" cents={entry?.cad} />
      <label>Receipt or invoice ID<input name="receiptId" defaultValue={entry?.receiptId} /></label>
      <p className="caption">Only enter confirmed CAD charges. Leave unknown amounts blank.</p>
      <details>
        <summary>Taxes and currency conversion</summary>
        <div className="expense-fields">
          <p className="caption">Enter GST/HST and PST in the original currency.</p>
          <Amount name="gst" label="GST/HST" cents={entry?.gst} />
          <Amount name="pst" label="PST" cents={entry?.pst} />
          <Amount name="gstCad" label="Explicit GST/HST in CAD" cents={entry?.gstCad} />
          <label>Tax or FX details<input name="taxDetail" defaultValue={entry?.taxDetail} /></label>
        </div>
      </details>
      <label className="field-wide">Notes<textarea name="notes" defaultValue={entry?.notes} /></label>
    </>
  );
}

function TaskFields() {
  return (
    <>
      <label>Merchant or area<input required name="merchant" /></label>
      <label>Priority
        <select name="priority" defaultValue="Medium">
          <option>High</option>
          <option>Medium</option>
          <option>Low</option>
        </select>
      </label>
      <label className="field-wide">What is missing<input required name="missing" /></label>
      <label className="field-wide">Next action<textarea name="action" /></label>
    </>
  );
}

export function Editor({ entry, task = false, onClose, save }: EditorProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const heading = useId();
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await save(changeFor(event.currentTarget, task, entry));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save. Try again.');
      setBusy(false);
    }
  }

  return (
    <dialog className="panel expense-editor" ref={dialog} aria-labelledby={heading}
      onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
      <form onSubmit={submit} autoComplete="off">
        <h2 id={heading}>{task ? 'Add task' : entry ? 'Edit expense' : 'Add expense'}</h2>
        <fieldset className="expense-fields" disabled={busy}>
          {task ? <TaskFields /> : <ExpenseFields entry={entry} />}
          <label className="field-wide">Evidence URL
            <input type="url" name="evidence" defaultValue={entry?.evidence} placeholder="Fastmail, Gmail or other receipt link" />
          </label>
          <p className="caption">No direct link? Describe the source in {task ? 'Next action' : 'Notes'}.</p>
        </fieldset>
        <footer className="stack">
          {error && <p className="notice" role="alert">{error}</p>}
          <div className="toolbar">
            <button type="button" disabled={busy} onClick={onClose}>Cancel</button>
            <button type="submit" disabled={busy} className="primary">
              {busy ? 'Saving…' : task ? 'Save task' : 'Save expense'}
            </button>
          </div>
        </footer>
      </form>
    </dialog>
  );
}
