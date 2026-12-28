import { useEffect, useRef, useState } from "react";
import { readJson } from "../../lib/read";
import { Confirm } from "../Confirm";
import { Stat, Timestamp } from "../Report";
import AlphaReport from "./AlphaReport";
import { ConnectionReport, countFormatter, value, type Snapshot } from "./ConnectionReport";
import "./darts.css";

const choices: Record<string, string[]> = {
  platform: ["Windows", "Linux", "macOS", "Web", "Other"],
  map: ["house", "konbini", "lobby"],
  mode: ["toybox", "deathmatch", "team_deathmatch", "lobby"],
  role: ["host", "guest"],
  route: ["direct", "relay", "mixed", "unknown"],
};

const windows = { "1": "1 hour", "24": "24 hours", "168": "7 days", "2160": "90 days" };
const defaultFilters = { environment: "production", hours: "24", build: "" };
const maxBuildLength = 64;
const commandTimeoutMs = 20_000;
const api = "/api/games/darts-vs-squirts";
type Filters = Record<string, string>;
type AdmissionAction = "admission_pause" | "admission_resume";
type Audit = {
  requestId: string;
  occurredAt: string;
  action: string;
  actorSubject: string;
  outcome: string;
};

function AdmissionActivity({ environment }: { environment: string }) {
  const [rows, setRows] = useState<Audit[]>();
  const [error, setError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const path = `${api}/audit?${new URLSearchParams({ environment })}` as const;
    void readJson<{ data: Audit[] }>(path, controller.signal)
      .then(({ data }) => {
        if (!Array.isArray(data)) throw Error();
        if (!controller.signal.aborted) setRows(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [environment]);

  return (
    <section className="panel stack">
      <h3>Admission activity</h3>
      <p>Latest 100 backend audit events for {environment}.</p>
      {error ? (
        <p className="notice" role="alert">
          Activity is unavailable. Refresh monitoring to retry.
        </p>
      ) : !rows ? (
        <p role="status">Loading activity…</p>
      ) : !rows.length ? (
        <p>No recorded console changes.</p>
      ) : (
        <div className="table-scroll" role="region" tabIndex={0} aria-label="Admission events">
          <table aria-label="Admission activity">
            <thead>
              <tr>
                {["Time", "Action", "Outcome", "Actor subject", "Request"].map((label) => (
                  <th scope="col" key={label}>
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((event) => (
                <tr key={event.requestId}>
                  <td>
                    <Timestamp value={event.occurredAt} />
                  </td>
                  <td>{event.action}</td>
                  <td>{event.outcome}</td>
                  <td>{event.actorSubject}</td>
                  <td>{event.requestId}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Budget({ label, used, limit }: { label: string; used: number; limit: number }) {
  return (
    <div className="admission-limit">
      <div>
        <span>{label}</span>
        <strong>
          {value(used)} / {value(limit)}
        </strong>
      </div>
      {used != null && limit > 0 && (
        <meter
          aria-label={label}
          aria-valuetext={`${value(used)} of ${value(limit)}`}
          value={Math.min(used, limit)}
          max={limit}
        />
      )}
    </div>
  );
}

function RoomStatus({
  data,
  onRequest,
}: {
  data: Snapshot;
  onRequest: (action: AdmissionAction) => void;
}) {
  const { occupancy, budgets } = data;
  return (
    <section className="panel stack">
      <div className="section-heading">
        <h3>Rooms and admission</h3>
        {budgets && (
          <div className="toolbar">
            <span className={budgets.paused ? "badge warning" : "badge positive"}>
              {budgets.paused ? "New rooms paused" : "New rooms open"}
            </span>
            <button
              onClick={() => onRequest(budgets.paused ? "admission_resume" : "admission_pause")}
            >
              {budgets.paused ? "Resume new rooms" : "Pause new rooms"}
            </button>
          </div>
        )}
      </div>
      <div className="metrics">
        <Stat
          format={countFormatter}
          label="Observed rooms"
          value={occupancy?.rooms}
          note={occupancy ? `${occupancy.leaseSeconds}-second signaling leases` : undefined}
        />
        <Stat
          format={countFormatter}
          label="Observed members"
          value={occupancy?.humans}
          note="Estimated occupancy excluding bots"
        />
      </div>
      {occupancy && (
        <p>
          {occupancy.observedAt && (
            <>
              Observed <Timestamp value={occupancy.observedAt} />.{" "}
            </>
          )}
          {occupancy.lastReportAt && (
            <>
              Last report <Timestamp value={occupancy.lastReportAt} />.
            </>
          )}
        </p>
      )}
      {budgets ? (
        <>
          <div className="admission-limits">
            <Budget
              label="Room attempts this UTC hour"
              used={budgets.rooms}
              limit={budgets.max_rooms}
            />
            <Budget
              label="Credential attempts today (UTC)"
              used={budgets.credentials}
              limit={budgets.max_credentials}
            />
          </div>
          <p>
            Attempts include failures and rejoins. They measure neither concurrent capacity nor
            unique players.
          </p>
        </>
      ) : (
        <p>Admission counters are unavailable.</p>
      )}
    </section>
  );
}

export default function DartsMonitoring() {
  const [options, setOptions] = useState<Filters>(defaultFilters);
  const [data, setData] = useState<Snapshot | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState<AdmissionAction | null>(null);
  const retries = useRef(new Map<string, string>());

  async function refresh(query: Filters, signal?: AbortSignal) {
    setLoading(true);
    setError("");
    setData(null);
    try {
      const params = new URLSearchParams(Object.entries(query).filter(([, value]) => value));
      const snapshot = await readJson<Snapshot>(`${api}/monitoring?${params}`, signal);
      if (
        snapshot?.schemaVersion !== 1 ||
        snapshot.resourceId !== "darts-vs-squirts" ||
        snapshot.environment !== query.environment
      )
        throw Error("The monitoring response does not match the selected environment.");
      if (!signal?.aborted) setData(snapshot);
    } catch (failure) {
      if (!signal?.aborted)
        setError(failure instanceof Error ? failure.message : "Refresh monitoring to retry.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void refresh(defaultFilters, controller.signal);
    return () => controller.abort();
  }, []);

  function change(key: string, newValue: string) {
    setOptions((previous) => ({ ...previous, [key]: newValue }));
    setData(null);
    setPending(null);
    setError("");
  }

  async function act() {
    if (!pending || !data || data.environment !== options.environment) return;
    const environment = data.environment;
    const scope = environment + ":" + pending;
    const key = retries.current.get(scope) ?? crypto.randomUUID();
    retries.current.set(scope, key);
    let response: Response;
    let result: { ok: boolean; requestId?: string };
    try {
      response = await fetch(`${api}/admission?${new URLSearchParams({ environment })}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": key },
        body: JSON.stringify({ action: pending }),
        signal: AbortSignal.timeout(commandTimeoutMs),
      });
      if (!response.headers.get("content-type")?.includes("application/json")) throw Error();
      result = await response.json();
    } catch {
      throw Error(
        "Could not confirm the change. Check your session and retry with the same command key.",
      );
    }
    if (!response.ok || result?.ok !== true) {
      const rejected = response.status >= 400 && response.status < 500;
      if (rejected) retries.current.delete(scope);
      const message = rejected
        ? "The command was rejected."
        : "Could not confirm the change. Retrying uses the same command key.";
      throw Error(result?.requestId ? `${message} Request ${result.requestId}` : message);
    }
    retries.current.delete(scope);
    setPending(null);
    await refresh(options);
  }

  const activeFilters = Object.keys(choices).filter((key) => options[key]);
  const actionTitle = pending === "admission_pause" ? "Pause new rooms" : "Resume new rooms";
  return (
    <div className="darts-monitoring stack">
      <AlphaReport />
      <section className="stack" aria-labelledby="monitoring-heading">
        <div className="section-heading">
          <div>
            <h2 id="monitoring-heading">Connection monitoring</h2>
            <p role="status">
              {loading ? (
                "Loading monitoring…"
              ) : data ? (
                <>
                  Legacy signaling · {data.environment} · Checked{" "}
                  <Timestamp value={data.collectedAt} />
                </>
              ) : error ? (
                "Monitoring unavailable"
              ) : (
                "Apply filters to load these results."
              )}
            </p>
          </div>
        </div>
        <form
          className="panel stack"
          onSubmit={(event) => {
            event.preventDefault();
            if (!loading && !pending) void refresh(options);
          }}
        >
          <fieldset
            disabled={loading || !!pending}
            className="monitor-filters"
            aria-label="Monitoring filters"
          >
            <div className="toolbar">
              <label>
                Environment
                <select
                  value={options.environment}
                  onChange={(event) => change("environment", event.target.value)}
                >
                  <option value="production">Production</option>
                  <option value="staging">Staging</option>
                </select>
              </label>
              <label>
                Window
                <select
                  value={options.hours}
                  onChange={(event) => change("hours", event.target.value)}
                >
                  {Object.entries(windows).map(([hours, label]) => (
                    <option key={hours} value={hours}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Build
                <input
                  value={options.build}
                  maxLength={maxBuildLength}
                  pattern="[a-zA-Z0-9_.+\-]+"
                  title="Letters, numbers, periods, plus signs, hyphens and underscores"
                  placeholder="All builds"
                  onChange={(event) => change("build", event.target.value)}
                />
              </label>
              <button type="submit" className="primary">
                {loading ? "Loading…" : !data && !error ? "Apply filters" : "Refresh monitoring"}
              </button>
            </div>
            <details>
              <summary>
                Gameplay filters{activeFilters.length > 0 && ` (${activeFilters.length})`}
              </summary>
              <div className="toolbar">
                {Object.entries(choices).map(([key, values]) => (
                  <label key={key}>
                    {key}
                    <select
                      value={options[key] ?? ""}
                      onChange={(event) => change(key, event.target.value)}
                    >
                      <option value="">All</option>
                      {values.map((choice) => (
                        <option key={choice} value={choice}>
                          {choice.replaceAll("_", " ")}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
              <p>
                These filters apply to client reports only. Admission totals include all matching
                server sessions.
              </p>
            </details>
          </fieldset>
        </form>
        {error && (
          <p className="notice" role="alert">
            {error}
          </p>
        )}
        {data && (
          <>
            <RoomStatus data={data} onRequest={setPending} />
            <ConnectionReport data={data} />
            <AdmissionActivity environment={data.environment} />
            <Confirm
              open={!!pending}
              title={`${actionTitle} in ${data.environment}?`}
              message="Existing rooms keep their connections and credential refreshes. Counters and limits stay unchanged. The game records this change."
              variant={pending === "admission_pause" ? "danger" : "primary"}
              confirmLabel={actionTitle}
              onCancel={() => setPending(null)}
              onConfirm={act}
            />
          </>
        )}
      </section>
    </div>
  );
}
