import { useEffect, useId, useRef, useState } from 'react';
import {
  connectionDays, connectionNamePattern, pairingMinutes, pairingPattern, receiptOrigin, type Connection
} from '../../../shared/connections';
import { readJson } from '../../lib/read';
import { Confirm } from '../Confirm';
import { Timestamp } from '../Report';
import { connectionsPath, expenseWriter } from './request';
import './connections.css';

type Change = { action: 'connect'; code: string; name: string } | { action: 'revoke'; device: Connection };
const millisecondsPerSecond = 1000;
const verificationSuffixLength = 8;

function expiration(device: Connection) {
  return new Date(device.expires * millisecondsPerSecond).toISOString();
}

export function Connections({ code, onClose }: { code: string; onClose: () => void }) {
  const heading = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const write = useRef(expenseWriter()).current;
  const [connections, setConnections] = useState<Connection[]>();
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const [name, setName] = useState('Cel');
  const [pairing, setPairing] = useState(pairingPattern.test(code) ? code : '');
  const [change, setChange] = useState<Change>();
  const [status, setStatus] = useState('');
  const validName = connectionNamePattern.test(name.trim());
  const validPairing = pairingPattern.test(pairing);

  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    const controller = new AbortController();
    void readJson<{ connections: Connection[] }>(connectionsPath, controller.signal).then(result => {
      if (!Array.isArray(result.connections)) throw Error();
      if (!controller.signal.aborted) setConnections(result.connections);
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [attempt]);

  function refresh() {
    setConnections(undefined);
    setFailed(false);
    setAttempt(value => value + 1);
  }

  async function apply(request: Change) {
    if (request.action === 'connect') {
      await write(connectionsPath, request);
      setPairing('');
      setStatus(request.name + ' can now submit drafts from the paired browser.');
    } else {
      await write(connectionsPath, { action: 'revoke', id: request.device.id });
      setStatus('Access revoked for ' + request.device.name + '.');
    }
    setChange(undefined);
    refresh();
  }

  return (
    <>
      <dialog className="panel dot-connections" ref={dialog} aria-labelledby={heading}
        onCancel={event => { event.preventDefault(); onClose(); }}>
        <header className="section-heading">
          <h2 id={heading}>Dot access</h2>
          <button type="button" onClick={onClose}>Close</button>
        </header>
        <p>Paired browsers can submit drafts for {connectionDays} days. They can’t read the ledger or approve changes.</p>
        <section>
          <h3>Pair a browser</h3>
          <p>Ask Cel to open <a href={receiptOrigin} target="_blank" rel="noopener noreferrer">{new URL(receiptOrigin).host}</a> in
            her browser and request a code. Only use a code you requested directly from your Dot. It expires in {pairingMinutes} minutes.</p>
          <label>Connection name
            <input autoComplete="off" value={name} onChange={event => setName(event.target.value)} />
          </label>
          {!validName && <small>Enter up to 40 characters. Start with a letter or number and use letters, numbers, spaces, periods, hyphens or underscores.</small>}
          <label>Pairing code
            <textarea rows={2} value={pairing} autoComplete="off" spellCheck={false} autoCapitalize="none"
              placeholder="Paste the code from your Dot" onChange={event => setPairing(event.target.value.trim())} />
          </label>
          {pairing && !validPairing && <small>Paste the complete pairing code.</small>}
          <div className="toolbar">
            <button type="button" className="primary" aria-haspopup="dialog" disabled={!validName || !validPairing || !connections}
              onClick={() => setChange({ action: 'connect', code: pairing, name: name.trim() })}>Pair browser</button>
          </div>
        </section>
        {status && <p role="status" className="badge positive">{status}</p>}
        <section>
          <h3>Active browsers</h3>
          {failed ? <div className="section-heading">
            <p role="alert">Could not load browser access.</p>
            <button type="button" onClick={refresh}>Try again</button>
          </div> : !connections ? <p role="status">Loading browsers…</p>
            : !connections.length ? <p>No paired browsers.</p>
            : <ul>{connections.map(device => (
              <li key={device.id} className="section-heading">
                <div>
                  <strong>{device.name}</strong>
                  <p>Expires <Timestamp value={expiration(device)} /></p>
                </div>
                <button type="button" aria-haspopup="dialog" aria-label={'Revoke access for ' + device.name}
                  onClick={() => setChange({ action: 'revoke', device })}>Revoke</button>
              </li>
            ))}</ul>}
        </section>
      </dialog>
      {change && <Confirm open
        title={change.action === 'connect' ? 'Pair ' + change.name + ' for submissions?' : 'Revoke access for ' + change.device.name + '?'}
        message={change.action === 'connect'
          ? 'Confirm the code from your Dot ends in ' + change.code.slice(-verificationSuffixLength) + '. This browser can only submit drafts for ' + connectionDays + ' days.'
          : 'This browser will lose access immediately. Its pending drafts will remain available for review.'}
        variant={change.action === 'connect' ? 'primary' : 'danger'}
        confirmLabel={change.action === 'connect' ? 'Confirm pairing' : 'Revoke access'}
        onCancel={() => setChange(undefined)} onConfirm={() => apply(change)} />}
    </>
  );
}
