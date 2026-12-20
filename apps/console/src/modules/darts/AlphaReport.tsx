import { useEffect, useState } from "react";
import "./alpha.css";

const playTypes = { solo: "Solo", split: "Split screen", online: "Online", lan: "LAN" };
type Mode = keyof typeof playTypes;
type Count = {mode: Mode, event: string, n: number};
type Note = {day: string, build: string, mode: Mode | "menu", rating: number, topic: string, message: string};
type Report = {since: string, counts: Count[], notes: Note[]};
const ratings = ["", "Frustrating", "Rough", "Good", "Great"];
const columns = [["start","Started"],["finish","Finished"],["leave","Left early"],["rematch","Rematches"],["failure","Connection failures"]];

function Rounds({counts, since}: Report) {
  return <div>
    <h3>Play counts</h3>
    <p>Last 7 days from {since} UTC · All builds</p>
    {counts.length ? <table>
      <thead><tr><th scope="col">Event</th>{Object.entries(playTypes).map(([key,label]) =>
        <th scope="col" key={key}>{label}</th>)}</tr></thead>
      <tbody>{columns.map(([event,title]) => <tr key={event}>
        <th scope="row">{title}</th>
        {Object.keys(playTypes).map(mode => <td key={mode}>
          {counts.find(c => c.mode === mode && c.event === event)?.n ?? "—"}
        </td>)}
      </tr>)}</tbody>
    </table> : <p>No play counts received in this window.</p>}
    <p>Opt-in events only. A rematch also counts as a start. A dash means no reports. Quitting the app can leave a round unaccounted for.</p>
  </div>;
}

function Inbox({notes}: Report) {
  return <div>
    <h3>Player feedback</h3>
    <p>Latest 20 submissions · Last 30 days</p>
    {notes.length ? <ol aria-label="Feedback, newest first" tabIndex={0}>{notes.map((note,i) =>
      <li key={i}>
        <strong data-rating={note.rating}>{ratings[note.rating]}</strong> · {note.topic}
        {note.message && <blockquote dir="auto">{note.message}</blockquote>}
        <small>{note.day} · {note.mode === "menu" ? "Main menu" : playTypes[note.mode]} · v{note.build}</small>
      </li>)}</ol> : <p>No feedback submitted yet.</p>}
  </div>;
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
        const response = await fetch("/api/games/darts-vs-squirts/alpha", {
          cache: "no-store", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(7000)])
        });
        if (!response.ok) throw Error();
        const body: Report = await response.json();
        if (!controller.signal.aborted) {
          setReport(body);
          setStatus("ready");
        }
      } catch {
        if (!controller.signal.aborted) { setReport(null); setStatus("unavailable"); }
      }
    }
    void load();
    return () => controller.abort();
  },[attempt]);

  return <section className="panel alpha-report" aria-labelledby="alpha-heading">
    <div className="section-heading">
      <h2 id="alpha-heading">Alpha playtests</h2>
      <button type="button" disabled={status === "loading"} onClick={() => setAttempt(n => n + 1)}>
        {status === "loading" ? "Refreshing…" : "Refresh report"}
      </button>
    </div>
    {status === "unavailable" && <p className="notice" role="status">The alpha report is unavailable. Check the feedback service and refresh.</p>}
    {report && <div className="alpha-detail"><Rounds {...report} /><Inbox {...report} /></div>}
  </section>;
}
