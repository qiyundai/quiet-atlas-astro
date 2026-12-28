import { useEffect, useState } from "react";
import { readJson } from "../../lib/read";

const playTypes = { solo: "Solo", split: "Split screen", online: "Online", lan: "LAN" };
const events = {
  start: "Rounds started",
  finish: "Rounds finished",
  leave: "Left early",
  rematch: "Rematches",
  failure: "Connection failures",
};
const ratings = ["", "Frustrating", "Rough", "Good", "Great"];
type Mode = keyof typeof playTypes;
type Count = { mode: Mode; event: keyof typeof events; n: number };
type Note = {
  day: string;
  build: string;
  mode: Mode | "menu";
  rating: number;
  topic: string;
  message: string;
};
type Report = { since: string; counts: Count[]; notes: Note[] };

function Rounds({ counts, since }: Report) {
  const [event, setEvent] = useState("start");
  const modes = Object.entries(playTypes);
  const count = (key: string, mode: string) =>
    counts.find((row) => row.mode === mode && row.event === key)?.n;
  const peak = counts.reduce((max, row) => (row.event === event ? Math.max(max, row.n) : max), 0);

  return (
    <section className="stack">
      <div>
        <h3>Opt-in play counts</h3>
        <p>7 days from {since} UTC · All reporting builds</p>
      </div>
      {counts.length ? (
        <>
          <select
            aria-label="Play count event"
            value={event}
            onChange={(e) => setEvent(e.target.value)}
          >
            {Object.entries(events).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
          <dl className="play-counts">
            {modes.map(([key, label]) => {
              const reported = count(event, key);
              return (
                <div key={key}>
                  <dt>{label}</dt>
                  <dd>
                    {reported != null && peak > 0 ? (
                      <meter
                        aria-label={label}
                        aria-valuetext={reported.toLocaleString()}
                        max={peak}
                        value={reported}
                      />
                    ) : (
                      <span />
                    )}
                    <strong aria-label={reported == null ? "No reports" : undefined}>
                      {reported?.toLocaleString() ?? "—"}
                    </strong>
                  </dd>
                </div>
              );
            })}
          </dl>
          <details>
            <summary>All play counts</summary>
            <div className="table-scroll" role="region" tabIndex={0} aria-label="All play counts">
              <table aria-label="Play counts by event and mode">
                <thead>
                  <tr>
                    <th scope="col">Event</th>
                    {modes.map(([key, label]) => (
                      <th scope="col" key={key}>
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(events).map(([key, label]) => (
                    <tr key={key}>
                      <th scope="row">{label}</th>
                      {modes.map(([mode]) => (
                        <td key={mode}>{count(key, mode)?.toLocaleString() ?? "—"}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      ) : (
        <p>No play counts received in this window.</p>
      )}
      <details>
        <summary>How counts work</summary>
        <p>Windows players can enable Share play counts in Feedback. It starts off.
          Each participating client reports its own rounds. Several clients can report the same online match.</p>
        <p>Bars compare modes to the highest reported count. A dash means no reports.
          Rematches also count as starts. Quitting can leave a round unrecorded.</p>
      </details>
    </section>
  );
}

function Inbox({ notes }: Report) {
  const isTest = (note: Note) => note.build === "0.0.0-dev.0" && note.message.startsWith("[QA only]");
  return (
    <section className="stack">
      <div>
        <h3>Player feedback</h3>
        <p>Latest 20 submissions in the last 30 days</p>
      </div>
      {notes.length ? (
        <ol className="feedback-inbox" aria-label="Feedback, newest first" tabIndex={0}>
          {notes.map((note, index) => (
            <li key={index}>
              <div className="toolbar">
                {isTest(note) ? <strong className="badge info">QA check</strong> : <strong
                  className={
                    note.rating < ratings.indexOf("Good") ? "badge warning" : "badge positive"
                  }
                >
                  {ratings[note.rating]}
                </strong>}
                <span>{note.topic}</span>
              </div>
              {note.message && <blockquote dir="auto">{note.message}</blockquote>}
              <small>
                <time dateTime={note.day}>{note.day}</time> ·{" "}
                {note.mode === "menu" ? "Main menu" : playTypes[note.mode]} · v{note.build}
              </small>
            </li>
          ))}
        </ol>
      ) : (
        <p>No feedback in this window.</p>
      )}
    </section>
  );
}

export default function AlphaReport() {
  const [report, setReport] = useState<Report | null>(null);
  const [status, setStatus] = useState("loading");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setStatus("loading");
    async function load() {
      try {
        const body = await readJson<Report>("/api/games/darts-vs-squirts/alpha", controller.signal);
        if (!controller.signal.aborted) {
          setReport(body);
          setStatus("ready");
        }
      } catch {
        if (!controller.signal.aborted) {
          setReport(null);
          setStatus("unavailable");
        }
      }
    }
    void load();
    return () => controller.abort();
  }, [attempt]);

  return (
    <section className="panel stack alpha-report" aria-labelledby="alpha-heading">
      <div className="section-heading">
        <h2 id="alpha-heading">Alpha playtests</h2>
        <button
          type="button"
          disabled={status === "loading"}
          onClick={() => setAttempt((n) => n + 1)}
        >
          {status === "loading" ? "Refreshing…" : "Refresh report"}
        </button>
      </div>
      {status === "unavailable" && (
        <p className="notice" role="status">
          The alpha report is unavailable. Check the feedback service and refresh.
        </p>
      )}
      {status === "ready" && report && (
        <div className="alpha-detail">
          <Rounds {...report} />
          <Inbox {...report} />
        </div>
      )}
    </section>
  );
}
