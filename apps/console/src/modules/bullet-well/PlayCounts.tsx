import { useState } from 'react';
import type { BulletWellReport } from '../../../shared/contracts';
import { Report, share, Stat, Timestamp } from '../Report';
import './play-counts.css';

type Counts = BulletWellReport['counts'];
type Row = [label: string, value: number];
const windows = { '7': 'Last 7 days', '30': 'Last 30 days', '90': 'Last 90 days' };
const integer = new Intl.NumberFormat();
const decimal = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const stages = ['Brick Well', 'Crawler Nest', 'Fungal Hollow', 'Frozen Shaft', 'Clockwork', 'Molten Throat', 'The Void'];
const charts: { title: string; group: string; note?: string; labels: Record<string, string> }[] = [
  { title: 'Final score', group: 'score', labels: {
    0: '0–9', 10: '10–24', 25: '25–49', 50: '50–99', 100: '100–199', 200: '200–399', 400: '400 or more' } },
  { title: 'Run length', group: 'time', labels: {
    0: 'Under 15 s', 15: '15–29 s', 30: '30–59 s', 60: '1–2 min', 120: '2–5 min', 300: '5 min or more' } },
  { title: 'Stage where runs ended', group: 'biome', labels: Object.fromEntries(stages.map((name, i) => [i, name])) },
  { title: 'What ended the run', group: 'end', labels: {
    bullet: 'Own bullet', fall: 'Fall', lava: 'Lava', enemy: 'Enemy or blast', boss: 'Boss' } },
  { title: 'Controls', group: 'controls', labels: {
    two: 'Two thumbs, moving stick', 'two-fixed': 'Two thumbs, fixed stick', one: 'One thumb, moving stick',
    'one-fixed': 'One thumb, fixed stick', buttons: 'Buttons', keys: 'Keyboard', pad: 'Controller' } },
  { title: 'Mode', group: 'run', labels: { endless: 'Endless', daily: 'Daily Well', ranked: 'Ranked Sunday' } }
];
const platforms: Record<string, string> = {
  android: 'Android', ios: 'iPhone and iPad', windows: 'Windows', macos: 'Mac', linux: 'Linux', web: 'Web'
};

function platformName(id: string) {
  const [os, demo] = id.split('-');
  return platforms[os] + (demo ? ' demo' : '');
}

function sum(rows: Row[]) {
  return rows.reduce((total, [, value]) => total + value, 0);
}

function Bars({ title, rows }: { title: string; rows: Row[] }) {
  const total = sum(rows);
  const peak = Math.max(...rows.map(([, value]) => value), 1);
  return (
    <section className="panel stack">
      <h3>{title}</h3>
      {total ? (
        <dl className="count-bars">
          {rows.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>
                <meter aria-label={label} aria-valuetext={integer.format(value)} max={peak} value={value} />
                <span><strong>{integer.format(value)}</strong> {share.format(value / total)}</span>
              </dd>
            </div>
          ))}
        </dl>
      ) : <p>No reports in this window.</p>}
    </section>
  );
}

function Days({ days, since, daily }: BulletWellReport) {
  const start = Date.parse(since);
  const all = Array.from({ length: days }, (_, i) => {
    const day = new Date(start + i * 86_400_000).toISOString().slice(0, 10);
    return daily.find(row => row.day === day) ?? { day, players: 0, runs: 0 };
  });
  const peak = Math.max(...all.map(row => row.runs), 1);
  return (
    <section className="panel stack">
      <div className="section-heading">
        <h3>Runs per day</h3>
        <p>Highest day: {integer.format(peak)}</p>
      </div>
      <svg className="day-bars" viewBox={`0 0 ${days} 100`} preserveAspectRatio="none" aria-hidden="true">
        {all.map((row, i) => <rect key={row.day} x={i + 0.1} width="0.8" y={100 - row.runs / peak * 100} height={row.runs / peak * 100} />)}
      </svg>
      <div className="day-range">
        <time dateTime={all[0].day}>{all[0].day}</time>
        <time dateTime={all[days - 1].day}>{all[days - 1].day}</time>
      </div>
      <details>
        <summary>All days</summary>
        <div className="table-scroll" role="region" tabIndex={0} aria-label="Players and runs by day">
          <table>
            <thead><tr><th scope="col">Day (UTC)</th><th scope="col">Players</th><th scope="col">Runs</th></tr></thead>
            <tbody>
              {[...all].reverse().map(row => (
                <tr key={row.day}>
                  <th scope="row">{row.day}</th>
                  <td>{integer.format(row.players)}</td>
                  <td>{integer.format(row.runs)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}

function group(counts: Counts, name: string, labels: Record<string, string>): Row[] {
  return Object.entries(labels).map(([key, label]) => [label, counts[`${name}:${key}`] ?? 0]);
}

export default function PlayCounts() {
  const [days, setDays] = useState('30');
  const controls = (
    <label className="toolbar">
      Window
      <select value={days} onChange={event => setDays(event.target.value)}>
        {Object.entries(windows).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>
  );
  return (
    <Report<BulletWellReport> path={`/api/games/bullet-well?days=${days}`} resourceId="bullet-well" title="Play counts" controls={controls}>
      {data => {
        const { counts } = data;
        const opened = counts.open ?? 0;
        const runs = sum(group(counts, 'run', { endless: '', daily: '', ranked: '' }));
        return (
          <>
            <section className="panel stack">
              <div className="section-heading">
                <h3>Players who share counts</h3>
                <p>Checked <Timestamp value={data.checkedAt} /></p>
              </div>
              <div className="metrics">
                <Stat label="Players per day" value={opened / data.days} format={decimal} note="average" />
                <Stat label="New players" value={counts.new ?? 0} format={integer} />
                <Stat label="Runs" value={runs} format={integer} />
                <Stat label="Runs per player per day" value={opened ? runs / opened : null} format={decimal} />
              </div>
              {opened === 0 && <p>No play counts received in this window.</p>}
              <details>
                <summary>How counts work</summary>
                <p>Players choose Share or No thanks when they first open the game, and can change it in Settings. Only those who share are counted, so totals are lower than store downloads.</p>
                <p>The game sends tallies without a player ID. Offline play is counted on the day it arrives. Test builds send nothing.</p>
              </details>
            </section>
            <Days {...data} />
            <section className="panel stack">
              <div>
                <h3>Players who came back</h3>
                <p>New players from the last 90 days who opened the game again exactly this many days later.</p>
              </div>
              <div className="metrics">
                {data.cohorts.map(({ back, players, returned }) => (
                  <Stat key={back} label={back === 1 ? 'Next day' : `Day ${back}`} format={share}
                    value={players ? Math.min(returned / players, 1) : null}
                    note={`${integer.format(returned)} of ${integer.format(players)} players`} />
                ))}
              </div>
            </section>
            <div className="count-grid">
              {charts.map(chart => <Bars key={chart.group} title={chart.title} rows={group(counts, chart.group, chart.labels)} />)}
              <Bars title="Daily players by platform" rows={data.platforms.map(row => [platformName(row.name), row.players])} />
              <Bars title="Daily players by version" rows={data.builds.map(row => [row.name, row.players])} />
            </div>
            <section className="panel stack">
              <div>
                <h3>Daily Well purchase</h3>
                <p>From players who share counts. The stores hold the real sales figures.</p>
              </div>
              <div className="metrics">
                <Stat label="Saw the price" value={counts['shop:view'] ?? 0} format={integer} />
                <Stat label="Pressed Unlock" value={counts['shop:buy'] ?? 0} format={integer} />
                <Stat label="Bought" value={counts['shop:bought'] ?? 0} format={integer} />
                <Stat label="Restored" value={counts['shop:restored'] ?? 0} format={integer} />
              </div>
            </section>
          </>
        );
      }}
    </Report>
  );
}
