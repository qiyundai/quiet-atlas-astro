import { useEffect, useRef, useState } from 'react';
import { expenseKey, maxChangeBytes, parseChange, type Ledger, type Change } from '../../../shared/expenses';
import { instructions, parseBatch } from '../../../shared/batch';
import { money } from './format';
import { Evidence } from './Entries';
import { taskKey } from '../../../shared/proposals';

type Addition = Extract<Change, { action: 'add' }>;
type Preview = { request: unknown; change: Addition; skipped: number };

function preview(text: string, ledger: Ledger): Preview {
  const { source, change } = parseBatch(text);
  const known = new Set(ledger.expenses.map(expenseKey));
  const open = new Set(ledger.reconciliation.map(taskKey));
  const expenses = (source.expenses ?? []).filter((_: unknown, i: number) => !known.has(expenseKey(change.expenses[i])));
  const reconciliation = (source.reconciliation ?? []).filter((_: unknown, i: number) => !open.has(taskKey(change.reconciliation[i])));
  const skipped = change.expenses.length + change.reconciliation.length - expenses.length - reconciliation.length;
  if (!expenses.length && !reconciliation.length) throw Error('All entries are already in the ledger. Nothing to import.');
  const request = { action: 'add', expenses, reconciliation };
  const fresh = parseChange(request);
  if (fresh.action !== 'add') throw Error('Expected additions.');
  return { request, change: fresh, skipped };
}

export function Import({ data, onClose, save }: {
  data: Ledger; onClose: () => void; save: (input: unknown) => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState('');
  const [draft, setDraft] = useState<Preview>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  useEffect(() => { dialog.current?.showModal(); }, []);
  async function copy() {
    try {
      await navigator.clipboard.writeText(instructions);
      setCopied(true);
    } catch {
      setError('Open the instructions below and copy them manually.');
    }
  }
  async function submit() {
    if (busy) return;
    setError('');
    try {
      if (!draft) {
        setDraft(preview(text, data));
        dialog.current?.scrollTo(0, 0);
        return;
      }
      setBusy(true);
      await save(draft.request);
    } catch (cause) {
      setBusy(false);
      setError(cause instanceof Error ? cause.message : 'Unable to import.');
    }
  }
  return (
    <dialog ref={dialog} className="panel expense-editor expense-import" aria-labelledby="import-title"
      onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
      <h2 id="import-title">{draft ? 'Review new entries' : 'Import from a Dot'}</h2>
      <div className="stack">
        {!draft ? <>
          <p>Use this fallback for an existing file. Direct submissions appear in Approvals.</p>
          <div><button type="button" onClick={copy}>{copied ? 'Instructions copied' : 'Copy instructions'}</button></div>
          <details><summary>View instructions</summary><p>{instructions}</p></details>
          <label>JSON file<input type="file" accept=".json,application/json" onChange={async event => {
            const file = event.target.files?.[0];
            if (!file) return;
            setText('');
            if (file.size > maxChangeBytes) { setError('Split the file into smaller batches.'); return; }
            try { setText(await file.text()); setError(''); } catch { setError('Unable to read this file.'); }
          }} /></label>
          <label>Batch JSON<textarea spellCheck={false} rows={5} value={text}
            placeholder={'{"expenses": [], "reconciliation": []}'} onChange={event => setText(event.target.value)} /></label>
        </> : <>
          <p>{draft.change.expenses.length} expenses · {draft.change.reconciliation.length} tasks · {draft.skipped} existing entries skipped</p>
          {draft.skipped > 0 && <p className="notice">If a payment now matches an existing invoice, update it in the ledger using Details, then Edit.</p>}
          {draft.change.expenses.map(row => (
            <article key={expenseKey(row)}>
              <h3>{row.vendor} · {money(row.gross, row.currency)}</h3>
              <p>{row.date} · {row.item} · {row.category} · {row.receiptId}</p>
              <p>{row.status} · {row.classification}</p>
              <p>Paid CAD {money(row.cad)} · GST/HST in CAD {money(row.gstCad)}</p>
              <p>GST/HST {money(row.gst, row.currency)} · PST {money(row.pst, row.currency)}</p>
              <p>{row.taxDetail} {row.notes}</p>
              <Evidence url={row.evidence} />
            </article>
          ))}
          {draft.change.reconciliation.map(row => (
            <article key={taskKey(row)}>
              <h3>{row.merchant} · {row.priority} priority</h3><p>{row.missing}</p><p>{row.action}</p>
              <Evidence url={row.evidence} />
            </article>
          ))}
        </>}
      </div>
      <footer className="stack">
        {error && <p role="alert" className="notice">{error}</p>}
        <div className="toolbar">
          <button type="button" disabled={busy} onClick={onClose}>Cancel</button>
          {draft && <button type="button" disabled={busy} onClick={() => { setDraft(undefined); setError(''); }}>Back</button>}
          <button type="button" className="primary" disabled={busy || !text.trim()} onClick={submit}>
            {busy ? 'Saving…' : draft ? 'Save batch' : 'Preview batch'}
          </button>
        </div>
      </footer>
    </dialog>
  );
}
