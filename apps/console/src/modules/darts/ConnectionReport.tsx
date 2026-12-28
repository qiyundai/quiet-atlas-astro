import { formatValue, Stat, Timestamp } from "../Report";

type Budgets = {
  rooms: number;
  credentials: number;
  max_rooms: number;
  max_credentials: number;
  paused: boolean;
  updated_at: number;
};
type Analytics = {
  queried_at: number;
  truncated: boolean;
  sample_rows: number;
  reliability: { attempts: number; failures: number; p95_ms: number | null };
  outcomes: {
    event: string;
    build: string;
    operation: string;
    outcome: string;
    count: number;
  }[];
  metrics: Record<
    string,
    {
      weighted_samples: number;
      p50: number | null;
      p95: number | null;
      p99: number | null;
    }
  >;
  timeline: {
    time: string;
    count: number;
    operation: string;
    outcome: string;
  }[];
};
export interface Snapshot {
  schemaVersion: 1;
  resourceId: "darts-vs-squirts";
  collectedAt: string;
  environment: string;
  options: {
    hours: number;
    environment: string;
    build: string;
    filters: Record<string, string>;
  };
  occupancy: {
    rooms: number;
    humans: number;
    observedAt: string;
    lastReportAt: string;
    leaseSeconds: number;
  } | null;
  budgets: Budgets | null;
  analytics: Analytics | null;
  pollAt: string | null;
  pollFresh: boolean;
  collectionErrors?: string[];
  cost: {
    observed_estimate_usd: number;
    projected_usd: number;
    note: string;
  } | null;
  turn: { account_egress_gb: number; game_egress_gb: number | null } | null;
  alerts: { key: string; severity: string; active: boolean }[];
  notifications: { configured: boolean; deliveryFailed: boolean };
  errors: string[];
}

export const countFormatter = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
export const value = (number: number | null | undefined) => formatValue(number, countFormatter);

const milliseconds = new Intl.NumberFormat(undefined, { style: "unit", unit: "millisecond" });
const gigabytes = new Intl.NumberFormat(undefined, { style: "unit", unit: "gigabyte" });
const usd = new Intl.NumberFormat(undefined, { style: "currency", currency: "USD" });
const bucketFill = 0.75;

function Attempts({ timeline }: Pick<Analytics, "timeline">) {
  const counts = new Map<string, number>();
  for (const point of timeline) {
    if (point.count == null || !Number.isFinite(Number(point.count))) continue;
    counts.set(point.time, (counts.get(point.time) ?? 0) + Number(point.count));
  }
  const buckets = [...counts.entries()].sort(([a], [b]) => a.localeCompare(b));
  if (!buckets.length) return <p>No admission intervals reported in this window.</p>;
  const peak = Math.max(...counts.values());
  return (
    <figure className="admission-chart">
      <figcaption>
        <span>Weighted attempts per reported interval</span>
        <strong>Peak {value(peak)}</strong>
      </figcaption>
      {peak > 0 && (
        <svg
          role="img"
          aria-label="Weighted admission attempts, reported UTC intervals in chronological order. Exact values follow."
          viewBox={`0 0 ${buckets.length} ${peak}`}
          preserveAspectRatio="none"
        >
          {buckets.map(([time, count], index) => (
            <rect
              key={time}
              x={index + (1 - bucketFill) / 2}
              y={peak - count}
              width={bucketFill}
              height={count}
            >
              <title>
                {time} UTC · {value(count)} attempts
              </title>
            </rect>
          ))}
        </svg>
      )}
      <div>
        <span>{buckets[0][0]} UTC</span>
        {buckets.length > 1 && <span>{buckets.at(-1)![0]} UTC</span>}
      </div>
      <details>
        <summary>Interval counts</summary>
        <div
          className="table-scroll"
          role="region"
          tabIndex={0}
          aria-label="Weighted attempts by reported UTC interval"
        >
          <table aria-label="Weighted attempts by reported UTC interval">
            <thead>
              <tr>
                <th scope="col">Interval (UTC)</th>
                <th scope="col">Attempts</th>
              </tr>
            </thead>
            <tbody>
              {buckets.map(([time, count]) => (
                <tr key={time}>
                  <th scope="row">{time}</th>
                  <td>{value(count)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

function ConnectionReliability({ analytics }: { analytics: Analytics }) {
  return (
    <section className="panel stack">
      <h3>Connection reliability</h3>
      <div className="metrics">
        <Stat
          label="Valid attempts"
          format={countFormatter}
          value={analytics.reliability.attempts}
          note="Weighted admissions"
        />
        <Stat
          label="Backend failures"
          format={countFormatter}
          value={analytics.reliability.failures}
        />
        <Stat
          label="Provisioning p95"
          value={analytics.reliability.p95_ms}
          format={milliseconds}
          note="Successful attempts"
        />
      </div>
      <Attempts timeline={analytics.timeline} />
      {analytics.outcomes.length > 0 && (
        <details>
          <summary>Outcomes by build</summary>
          <div
            className="table-scroll"
            role="region"
            tabIndex={0}
            aria-label="Admission outcomes by build"
          >
            <table aria-label="Admission outcomes by build">
              <thead>
                <tr>
                  {["Event", "Build", "Operation", "Outcome", "Weighted count"].map((heading) => (
                    <th key={heading} scope="col">
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {analytics.outcomes.map((row, index) => (
                  <tr key={index}>
                    <th scope="row">{row.event}</th>
                    <td>{row.build}</td>
                    <td>{row.operation}</td>
                    <td>{row.outcome}</td>
                    <td>{value(row.count)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </section>
  );
}

function GameplayQuality({ analytics }: { analytics: Analytics }) {
  const metrics = Object.entries(analytics.metrics);
  return (
    <section className="panel stack">
      <div>
        <h3>Gameplay quality</h3>
        <p>Opt-in anonymous reports · Checked {new Date(analytics.queried_at).toLocaleString()}</p>
      </div>
      {metrics.length ? (
        <>
          <p>
            {value(analytics.sample_rows)} matching rows.{" "}
            {analytics.truncated
              ? "The report omits some percentile rows."
              : "Percentiles use up to the latest 10,000 matching rows."}{" "}
            WebRTC round-trip time differs from input confirmation time.
          </p>
          <div
            className="table-scroll"
            role="region"
            tabIndex={0}
            aria-label="Client quality percentiles"
          >
            <table aria-label="Client quality percentiles">
              <thead>
                <tr>
                  {[
                    "Metric / role / platform / map / mode / route",
                    "Weighted samples",
                    "p50",
                    "p95",
                    "p99",
                  ].map((heading) => (
                    <th scope="col" key={heading}>
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {metrics.map(([key, metric]) => (
                  <tr key={key}>
                    <th scope="row">{key}</th>
                    <td>{value(metric.weighted_samples)}</td>
                    <td>{value(metric.p50)}</td>
                    <td>{value(metric.p95)}</td>
                    <td>{value(metric.p99)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <p>No client reports match these filters. Try a wider window or fewer filters.</p>
      )}
    </section>
  );
}

const collectionSources: Record<string, string> = {
  production_budget_unavailable: "production admission counters",
  staging_budget_unavailable: "staging admission counters",
  health_unavailable: "signaling readiness",
  analytics_unavailable: "admission analytics",
  resources_unavailable: "account resource usage",
};

function Resources({ data }: { data: Snapshot }) {
  return (
    <section className="panel stack">
      <div className="section-heading">
        <div>
          <h3>Resources and alerts</h3>
          <p>
            {data.pollAt ? (
              <>
                Collected <Timestamp value={data.pollAt} />
              </>
            ) : (
              "No scheduled collection yet."
            )}
          </p>
        </div>
        {data.pollAt && !data.pollFresh && <span className="badge warning">Stale data</span>}
      </div>
      {!!data.collectionErrors?.length && (
        <p role="alert" className="notice">
          Missing data for{" "}
          {data.collectionErrors
            .map((error) => collectionSources[error] ?? "a monitoring source")
            .join(", ")}
          .
        </p>
      )}
      {data.alerts
        ?.filter((alert) => alert.active)
        .map((alert) => (
          <p key={alert.key} role="alert" className="notice">
            {alert.severity} · {alert.key}
          </p>
        ))}
      <div className="metrics">
        <Stat label="Estimated cost" value={data.cost?.observed_estimate_usd} format={usd} />
        <Stat label="Projected month-end" value={data.cost?.projected_usd} format={usd} />
        <Stat label="Account TURN egress" value={data.turn?.account_egress_gb} format={gigabytes} />
        <Stat label="Game TURN egress" value={data.turn?.game_egress_gb} format={gigabytes} />
      </div>
      <p>
        {data.cost?.note ??
          "Account cost estimates are unavailable. See Infrastructure for the monthly budget."}
      </p>
      <p>
        {data.notifications?.configured
          ? data.notifications.deliveryFailed
            ? "Notification delivery failed."
            : "Email configured. Inbox delivery still needs verification."
          : "Email notifications are unconfigured."}
      </p>
      <div className="toolbar">
        <a href="/infrastructure/">View infrastructure</a>
        <a href="https://dash.cloudflare.com/" target="_blank" rel="noopener noreferrer">
          Cloudflare metrics and logs ↗
        </a>
      </div>
    </section>
  );
}

export function ConnectionReport({ data }: { data: Snapshot }) {
  return (
    <>
      {data.analytics ? (
        <>
          <ConnectionReliability analytics={data.analytics} />
          <GameplayQuality analytics={data.analytics} />
        </>
      ) : (
        <section className="panel stack">
          <h3>Connection reliability and gameplay quality</h3>
          <p>
            {data.errors?.includes("analytics_not_configured")
              ? "Analytics is unconfigured."
              : "Analytics is unavailable."}{" "}
            Admission counters and occupancy use separate sources.
          </p>
        </section>
      )}
      <Resources data={data} />
    </>
  );
}
