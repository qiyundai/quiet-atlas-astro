import { useEffect, useState } from 'react';
import { resources } from '../../shared/registry';
import type { AdminAuditEvent } from '../../shared/contracts';
import { readJson } from '../lib/read';
import { Timestamp } from './Report';

const sources = resources.flatMap(({ audit, id, name }) => audit ? [{ audit, id, name }] : []);
const tones = { succeeded: 'positive', rejected: 'warning', failed: 'danger' };
type Event = AdminAuditEvent & { game: string };

async function history(source: typeof sources[number], environment: string) {
  const separator = source.audit.includes('?') ? '&' : '?';
  const path = `${source.audit}${separator}environment=${environment}` as const;
  const body = await readJson<{ ok: boolean; data: AdminAuditEvent[] }>(path);
  if (body.ok !== true || !Array.isArray(body.data)) throw Error();
  return body.data.map(row => ({ ...row, game: source.name, resourceId: source.id }));
}

export default function Activity() {
  const [environment, setEnvironment] = useState('production');
  const [game, setGame] = useState('');
  const [rows, setRows] = useState<Event[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(true);

  async function refresh() {
    setBusy(true);
    setRows([]);
    setErrors([]);
    const results = await Promise.allSettled(sources.map(source => history(source, environment)));
    setRows(results.flatMap(result => result.status === 'fulfilled' ? result.value : [])
      .sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt)));
    setErrors(results.flatMap((result, index) => result.status === 'rejected'
      ? [sources[index].name + ' activity is unavailable.'] : []));
    setBusy(false);
  }
  useEffect(() => { void refresh(); }, [environment]);
  const visible = rows.filter(row => !game || row.resourceId === game);
  return (
    <section className="panel stack" aria-labelledby="history">
      <div className="section-heading">
        <div>
          <h2 id="history">Administrative changes</h2>
          <p>{sources.length === 1 ? `${sources[0].name} · Latest 100 actions and rejections` : 'Latest 100 actions and rejections per game'}</p>
        </div>
        <button type="button" disabled={busy} onClick={refresh}>Refresh</button>
      </div>
      <div className="toolbar">
        <label className="toolbar">Environment
          <select disabled={busy} value={environment} onChange={event => setEnvironment(event.target.value)}>
            <option value="production">Production</option>
            <option value="staging">Staging</option>
          </select>
        </label>
        {sources.length > 1 && <label className="toolbar">Game
          <select value={game} onChange={event => setGame(event.target.value)}>
            <option value="">All games</option>
            {sources.map(source => <option key={source.id} value={source.id}>{source.name}</option>)}
          </select>
        </label>}
      </div>
      {errors.map(error => <p className="notice" key={error} role="alert">{error}</p>)}
      {busy && <p role="status">Loading activity…</p>}
      {!busy && !visible.length && !errors.length && <p>No changes recorded for this selection.</p>}
      {!!visible.length && (
        <div className="table-scroll" role="region" aria-label="Activity history" tabIndex={0}>
          <table>
            <thead>
              <tr>{['Time', 'Game', 'Action', 'Outcome', 'Request'].map(label => <th key={label} scope="col">{label}</th>)}</tr>
            </thead>
            <tbody>
              {visible.map(row => (
                <tr key={row.resourceId + row.requestId}>
                  <td><Timestamp value={row.occurredAt} /></td>
                  <th scope="row">{row.game}</th>
                  <td>{row.action.replaceAll('_', ' ')}</td>
                  <td><span className={`badge ${tones[row.outcome] ?? ''}`}>{row.outcome}</span></td>
                  <td>
                    <details>
                      <summary>Details</summary>
                      <dl>
                        <dt>Target</dt><dd><code>{row.targetId || '—'}</code></dd>
                        <dt>Actor subject</dt><dd><code>{row.actorSubject}</code></dd>
                        <dt>Request ID</dt><dd><code>{row.requestId}</code></dd>
                      </dl>
                    </details>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
