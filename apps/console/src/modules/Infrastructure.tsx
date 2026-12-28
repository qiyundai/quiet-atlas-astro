import { resources } from '../../shared/registry';
import { formatValue, Report, share, Stat, Timestamp } from './Report';
import './reports.css';

interface WorkerUsage {
  resourceId: string;
  service: string;
  requests: number | null;
  errors: number | null;
  cpuTimeUs: number | null;
  cpuP95Us: number | null;
  cpuP99Us: number | null;
}

interface Usage {
  schemaVersion: 1;
  available: boolean;
  collectedAt: string | null;
  monthStart: string | null;
  monthlyBudgetUsd: number | null;
  error: string | null;
  workers: WorkerUsage[] | null;
  durableObjects: {
    requests: number | null;
    errors: number | null;
    durationGbSeconds: number | null;
    rowsRead: number | null;
    rowsWritten: number | null;
  } | null;
  turn: { account_egress_gb: number | null; game_egress_gb: number | null } | null;
  cost: {
    observed_estimate_usd: number | null;
    projected_usd: number | null;
    note: string;
  } | null;
}

const microsecondsPerMillisecond = 1_000;
const usd = new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' });
const quantity = new Intl.NumberFormat();
const utcDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' });
const resourceNames = new Map<string, string>(resources.map(resource => [resource.id, resource.name]));

function milliseconds(value: number | null) {
  return formatValue(value == null ? null : value / microsecondsPerMillisecond, quantity);
}

function Budget({ data }: { data: Usage }) {
  const cost = data.available ? data.cost : null;
  const observed = cost?.observed_estimate_usd;
  const budget = data.monthlyBudgetUsd;
  return (
    <section className="panel stack">
      <div className="section-heading">
        <h3>Monthly budget</h3>
        <a href="https://dash.cloudflare.com/" target="_blank" rel="noopener noreferrer">Cloudflare billing ↗</a>
      </div>
      <div className="metrics">
        <Stat label="Estimated spend" value={observed} format={usd} />
        <Stat label="Projected month-end" value={cost?.projected_usd} format={usd} />
        <Stat label="Soft budget" value={budget} format={usd} />
      </div>
      {observed != null && budget != null && budget > 0 && (
        <div className="budget-bar" data-over={observed > budget}>
          <meter min={0} max={budget} value={Math.min(observed, budget)} aria-hidden="true" />
          <strong>{share.format(observed / budget)} used</strong>
        </div>
      )}
      {cost?.note && <p>{cost.note}</p>}
      {!data.available && (
        <p>{data.error === 'analytics_not_configured'
          ? 'Cloudflare account analytics needs a read credential.'
          : 'Cloudflare account usage is unavailable.'}</p>
      )}
    </section>
  );
}

function WorkerTable({ workers }: { workers: WorkerUsage[] }) {
  const rows = [...workers].sort((a, b) => {
    if (a.requests == null) return b.requests == null ? 0 : 1;
    return b.requests == null ? -1 : b.requests - a.requests;
  });
  const peak = rows[0].requests;
  return (
    <div className="table-scroll" role="region" aria-label="Worker comparison" tabIndex={0}>
      <table className="worker-table" aria-label="Worker requests, errors and CPU time">
        <thead>
          <tr>
            <th scope="col">Service</th>
            <th scope="col">Requests</th>
            <th scope="col">Errors</th>
            <th scope="col">CPU total (ms)</th>
            <th scope="col">CPU p95 (ms)</th>
            <th scope="col">CPU p99 (ms)</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(row => (
            <tr key={row.service}>
              <th scope="row">
                {resourceNames.get(row.resourceId) ?? row.resourceId}
                <small>{row.service}</small>
              </th>
              <td>
                {formatValue(row.requests, quantity)}
                {row.requests != null && peak != null && peak > 0 && (
                  <meter min={0} max={peak} value={row.requests} aria-hidden="true" />
                )}
              </td>
              <td>{formatValue(row.errors, quantity)}</td>
              <td>{milliseconds(row.cpuTimeUs)}</td>
              <td>{milliseconds(row.cpuP95Us)}</td>
              <td>{milliseconds(row.cpuP99Us)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AccountTotals({ data }: { data: Usage }) {
  const { durableObjects, turn } = data;
  return (
    <div className="account-totals">
      <section className="panel stack">
        <h3>Durable Objects</h3>
        <p>Across all services in this account</p>
        {durableObjects ? (
          <dl>
            <dt>Invocations</dt><dd>{formatValue(durableObjects.requests, quantity)}</dd>
            <dt>Errors</dt><dd>{formatValue(durableObjects.errors, quantity)}</dd>
            <dt>Duration (GB-seconds)</dt><dd>{formatValue(durableObjects.durationGbSeconds, quantity)}</dd>
            <dt>Rows read</dt><dd>{formatValue(durableObjects.rowsRead, quantity)}</dd>
            <dt>Rows written</dt><dd>{formatValue(durableObjects.rowsWritten, quantity)}</dd>
          </dl>
        ) : <p>Durable Object usage unavailable.</p>}
      </section>
      <section className="panel stack">
        <h3>TURN relay traffic</h3>
        <p>Outbound data in gigabytes</p>
        {turn ? (
          <dl>
            <dt>Account total</dt><dd>{formatValue(turn.account_egress_gb, quantity)}</dd>
            <dt>Attributed to Darts vs Squirts</dt><dd>{formatValue(turn.game_egress_gb, quantity)}</dd>
          </dl>
        ) : <p>Relay usage unavailable.</p>}
      </section>
    </div>
  );
}

export default function Infrastructure() {
  return (
    <Report<Usage> path="/api/infrastructure" title="Account usage">
      {data => (
        <>
          <div className="section-heading">
            <p>
              Cloudflare account analytics
              {data.monthStart && Number.isFinite(Date.parse(data.monthStart)) &&
                ` since ${utcDate.format(new Date(data.monthStart))} UTC`}
            </p>
            {data.collectedAt && <p>Collected <Timestamp value={data.collectedAt} /></p>}
          </div>
          <Budget data={data} />
          <section className="panel stack">
            <h3>Game and console Workers</h3>
            {data.workers?.length ? (
              <>
                <p>Bars compare sampled requests to the busiest Worker. One player can make many requests.</p>
                <WorkerTable workers={data.workers} />
              </>
            ) : <p>{data.workers ? 'No Worker records in this window.' : 'Worker metrics unavailable.'}</p>}
          </section>
          <AccountTotals data={data} />
          <p>See the <a href="/sites/quiet-atlas/">website report</a> for traffic and build details. Cloudflare reports D1 storage and invoice totals separately.</p>
        </>
      )}
    </Report>
  );
}
