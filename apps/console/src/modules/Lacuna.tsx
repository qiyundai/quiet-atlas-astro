import { Report, Stat, Timestamp, share, formatValue } from './Report';

interface LacunaSummary {
  schemaVersion: 1;
  checkedAt: string;
  healthy: boolean;
  lastMaintenance: number | null;
  paidAccounts: number;
  signInAttempts: number;
  syncBytes: number;
  syncLimitBytes: number;
  budgetMicros: number;
  budgetLimitMicros: number;
}
const bytesPerMiB = 1024 ** 2;
const microsPerDollar = 1_000_000;
const msPerSecond = 1000;
const count = new Intl.NumberFormat();
const storage = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
const usd = new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' });

function Limit({ title, used, limit, format, unit = '' }: {
  title: string; used: number; limit: number; format: Intl.NumberFormat; unit?: string;
}) {
  const measured = Number.isFinite(used) && Number.isFinite(limit) && limit > 0;
  return (
    <div className="stack">
      <div className="section-heading">
        <h3>{title}</h3>
        <span>{formatValue(used, format)} of {formatValue(limit, format)} {unit}</span>
      </div>
      {measured && <>
        <meter aria-label={title} max={limit} value={Math.min(used, limit)} />
        <p>{share.format(used / limit)} used</p>
      </>}
    </div>
  );
}

export default function Lacuna() {
  return (
    <Report<LacunaSummary> path="/api/apps/lacuna" title="Service health">
      {data => <>
        <section className="panel stack">
          <div className="section-heading">
            <h3>Scheduled maintenance</h3>
            <span className={data.healthy ? 'badge positive' : 'badge warning'}>
              {data.healthy ? 'Healthy' : 'Needs attention'}
            </span>
          </div>
          <p>{data.lastMaintenance == null ? 'No maintenance check recorded' :
            <>Last check <Timestamp value={new Date(data.lastMaintenance * msPerSecond).toISOString()} /></>}</p>
          <div className="metrics">
            <Stat label="Paid accounts" value={data.paidAccounts} format={count} />
            <Stat label="Sign-in requests" value={data.signInAttempts} format={count} note="Today’s mail usage (UTC)" />
          </div>
        </section>
        <section className="panel stack">
          <Limit title="Encrypted sync storage" used={data.syncBytes / bytesPerMiB}
            limit={data.syncLimitBytes / bytesPerMiB} format={storage} unit="MiB" />
          <Limit title="Reflection budget" used={data.budgetMicros / microsPerDollar}
            limit={data.budgetLimitMicros / microsPerDollar} format={usd} />
          <p>Budget includes reservations this month (UTC). Updated <Timestamp value={data.checkedAt} /></p>
        </section>
      </>}
    </Report>
  );
}
