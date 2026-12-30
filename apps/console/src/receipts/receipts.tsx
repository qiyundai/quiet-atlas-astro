import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { pairingMinutes, pairingPattern, type PairingStatus } from '../../shared/connections';
import { Submit } from '../modules/expenses/Submit';
import { READ_TIMEOUT_MS } from '../lib/read';
import '../styles/console.css';
import './receipts.css';

function Intake() {
  const [device, setDevice] = useState<PairingStatus>();
  const [busy, setBusy] = useState(true);
  const [failed, setFailed] = useState(false);

  async function check(path: '/status' | '/pair') {
    setBusy(true);
    setFailed(false);
    try {
      const response = await fetch(path, {
        method: 'POST', headers: { 'X-Receipt-Setup': '1' }, mode: 'same-origin',
        redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(READ_TIMEOUT_MS)
      });
      if (!response.ok) throw Error();
      const result: PairingStatus = await response.json();
      if (result.state === 'waiting' && !pairingPattern.test(result.code)) throw Error();
      setDevice(result);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => { void check('/status'); }, []);

  if (device?.state === 'connected') return <Submit paired />;
  return (
    <section className="panel stack" aria-labelledby="pair-heading">
      <h1 id="pair-heading">Connect this browser</h1>
      <p>Once paired, this browser can send receipts and reconciliation tasks for review. Only the owner can open the ledger or approve expenses.</p>
      {device?.state === 'waiting' && <>
        <div className="pair-code">
          <h2>Pairing code</h2>
          <code>{device.code}</code>
        </div>
        <p>Send this code to the owner of Quiet Atlas. They can enter it in Expenses → Approvals → Dot access within {pairingMinutes} minutes. Then check the connection here.</p>
      </>}
      {failed && <p role="alert" className="notice">Could not verify this browser. Check the connection and try again.</p>}
      {busy ? <p role="status">Checking connection…</p> : <div className="toolbar">
        {device?.state === 'unpaired' && <button className="primary" onClick={() => check('/pair')}>Request pairing code</button>}
        <button className={device?.state === 'unpaired' ? '' : 'primary'} onClick={() => check('/status')}>Check connection</button>
      </div>}
    </section>
  );
}

createRoot(document.getElementById('intake')!).render(<Intake />);
