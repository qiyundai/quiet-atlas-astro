import { useRef, useState } from 'react';
import { instructions, parseBatch } from '../../../shared/batch';
import { expenseWriter, proposalsPath } from './request';
import './submit.css';

export function Submit({ paired = false }: { paired?: boolean }) {
  const write = useRef(expenseWriter()).current;
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');

  async function submit() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const { source } = parseBatch(text);
      const receipt = paired ? await write('/submit', source) : await write(proposalsPath, { ...source, action: 'submit' });
      if (!('staged' in receipt) || !('skipped' in receipt)
        || !Number.isInteger(receipt.staged) || !Number.isInteger(receipt.skipped))
        throw Error('Check the approvals inbox before resubmitting.');
      setResult(receipt.staged + ' submitted for review · ' + receipt.skipped + ' already pending');
      setText('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Check the batch and try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel stack expense-submit" aria-labelledby="submit-heading">
      <div className="section-heading">
        <h2 id="submit-heading">Submit for review</h2>
        {!paired && <a href="#approvals">View approvals</a>}
      </div>
      {result ? <>
        <p role="status" className="badge positive">{result}</p>
        <p>The ledger stays unchanged until the owner approves the entries.</p>
        <div><button type="button" onClick={() => setResult('')}>Submit another batch</button></div>
      </> : <>
        <p>Send expenses and reconciliation tasks to the owner’s inbox. Only approved entries reach the ledger.</p>
        <details><summary>Batch format</summary><p>{instructions}</p></details>
        <label className="stack">Batch JSON
          <textarea rows={10} spellCheck={false} autoComplete="off" value={text} disabled={busy}
            placeholder={'{"expenses": [], "reconciliation": []}'}
            onChange={event => { setText(event.target.value); setError(''); }} />
        </label>
        {error && <p className="notice" role="alert">{error}</p>}
        <div><button type="button" className="primary" disabled={busy || !text.trim()} onClick={submit}>
          {busy ? 'Submitting…' : 'Submit for approval'}
        </button></div>
      </>}
    </section>
  );
}
