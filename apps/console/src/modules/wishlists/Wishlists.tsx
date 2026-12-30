import { useState } from 'react';
import {
  wishlistDays, wishlistExpirySeconds, wishlistGames, wishlistPageSize, type WishlistFilter, type WishlistReport
} from '../../../shared/wishlists';
import { Report, Stat, Timestamp } from '../Report';
import './wishlists.css';

type Daily = WishlistReport['daily'];
type Subscriber = WishlistReport['subscribers'][number];
const integer = new Intl.NumberFormat();
const dayLabel = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
const dateLabel = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const week = 7;

function signups(days: Daily) {
  return days.reduce((sum, day) => sum + day.confirmed + day.pending, 0);
}

function Trend({ daily }: { daily: Daily }) {
  const peak = Math.max(...daily.map(day => day.confirmed + day.pending));
  const height = 100;
  const barWidth = 0.78;
  const tick = (date: string) => dayLabel.format(new Date(date));
  return (
    <section className="panel stack">
      <div className="section-heading">
        <div>
          <h2>Daily signups</h2>
          <p>Grouped by the latest signup date (UTC). Excludes expired requests and unsubscribes.</p>
        </div>
        <div className="toolbar wishlist-key">
          <span>Confirmed</span><span>Pending</span>
        </div>
      </div>
      {peak > 0 ? <>
        <figure className="wishlist-chart">
          <svg viewBox={`0 0 ${daily.length} ${height}`} preserveAspectRatio="none" aria-hidden="true">
            {daily.map(({ date, confirmed, pending }, i) => {
              const x = i + (1 - barWidth) / 2;
              const base = height - confirmed * height / peak;
              const top = base - pending * height / peak;
              return <g key={date}>
                <title>{tick(date)} · {confirmed} confirmed · {pending} pending</title>
                <rect x={x} width={barWidth} y={base} height={height - base} />
                <rect x={x} width={barWidth} y={top} height={base - top} />
              </g>;
            })}
          </svg>
          <figcaption>
            <span>{tick(daily[0].date)}</span>
            <span>Peak day · {integer.format(peak)}</span>
            <span>{tick(daily[daily.length - 1].date)}</span>
          </figcaption>
        </figure>
        <details>
          <summary>Daily counts</summary>
          <div role="region" className="table-scroll" tabIndex={0} aria-label="Daily signup counts">
            <table>
              <thead><tr><th scope="col">Date (UTC)</th><th scope="col">Confirmed</th><th scope="col">Pending</th><th scope="col">Total</th></tr></thead>
              <tbody>{[...daily].reverse().map(day => <tr key={day.date}>
                <th scope="row">{day.date}</th><td>{day.confirmed}</td><td>{day.pending}</td><td>{day.confirmed + day.pending}</td>
              </tr>)}</tbody>
            </table>
          </div>
        </details>
      </> : <p>No signups in the last {wishlistDays} days.</p>}
    </section>
  );
}

function DateStamp({ value }: { value: string }) {
  return <time dateTime={value} title={new Date(value).toUTCString()}>{dateLabel.format(new Date(value))}</time>;
}

function Notice({ sent, subscriber }: { sent: string | null; subscriber: Subscriber }) {
  if (sent) return <>Sent<small><DateStamp value={sent} /></small></>;
  if (subscriber.status === 'pending') return <>Ineligible</>;
  return <>Not sent</>;
}

function Subscribers({ data, status, setStatus, setPage }: {
  data: WishlistReport;
  status: WishlistFilter;
  setStatus: (status: WishlistFilter) => void;
  setPage: (page: number) => void;
}) {
  const { page, total, subscribers } = data;
  const pages = Math.ceil(total / wishlistPageSize);
  return (
    <section className="panel stack">
      <div className="section-heading">
        <h2>Subscribers</h2>
        <label className="toolbar">Status
          <select value={status} onChange={event => setStatus(event.target.value as WishlistFilter)}>
            <option value="all">All signups</option>
            <option value="confirmed">Confirmed</option>
            <option value="pending">Pending</option>
          </select>
        </label>
      </div>
      {subscribers.length ? <>
        <div className="table-scroll" role="region" tabIndex={0} aria-label="Subscriber details">
          <table className="wishlist-people" aria-label="Subscribers">
            <thead><tr>
              <th scope="col">Email</th><th scope="col">Signed up</th><th scope="col">Status</th>
              <th scope="col">Demo</th><th scope="col">Full release</th>
            </tr></thead>
            <tbody>{subscribers.map(row => (
              <tr key={row.email}>
                <th scope="row">{row.email}</th>
                <td data-label="Signed up"><DateStamp value={row.requestedAt} /></td>
                <td data-label="Status"><div>
                  {row.confirmedAt
                    ? <><span className="badge positive">Confirmed</span><small><DateStamp value={row.confirmedAt} /></small></>
                    : <span className="badge warning">Pending</span>}
                </div></td>
                <td data-label="Demo"><div><Notice sent={row.demoSentAt} subscriber={row} /></div></td>
                <td data-label="Full release"><div><Notice sent={row.releaseSentAt} subscriber={row} /></div></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        <small>Dates are in UTC. “Sent” means the email provider accepted the message. Delivery can still fail.</small>
      </> : <p>{page > 1 ? 'This page is empty.' : `No ${status} signups.`}</p>}
      {(pages > 1 || page > 1) && <div className="section-heading">
        <p role="status">{integer.format(total)} signups{page <= pages && ` · Page ${page} of ${pages}`}</p>
        <div className="toolbar">
          <button type="button" disabled={page <= 1} onClick={() => setPage(Math.min(page - 1, Math.max(pages, 1)))}>Previous</button>
          <button type="button" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      </div>}
    </section>
  );
}

export default function Wishlists() {
  const [game, setGame] = useState<string>(wishlistGames[0].id);
  const [status, setStatus] = useState<WishlistFilter>('all');
  const [page, setPage] = useState(1);
  const controls = (
    <label className="toolbar">Game
      <select value={game} onChange={event => {
        setGame(event.target.value);
        setStatus('all');
        setPage(1);
      }}>
        {wishlistGames.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select>
    </label>
  );
  return (
    <Report<WishlistReport> title="Current list" controls={controls}
      path={`/api/wishlists/${game}?status=${status}&page=${page}`} resourceId={game}>
      {data => <>
        <div className="panel metrics">
          <Stat label="Confirmed" value={data.confirmed} format={integer} note="Email verified" />
          <Stat label="Pending" value={data.pending} format={integer} note={`Link valid for ${wishlistExpirySeconds / 3600} hours`} />
          <Stat label="Last 7 days" value={signups(data.daily.slice(-week))} format={integer} note="Signups still on list" />
          <Stat label={`Last ${wishlistDays} days`} value={signups(data.daily)} format={integer} note="Signups still on list" />
        </div>
        {data.confirmed + data.pending ? <>
          <Trend daily={data.daily} />
          <Subscribers data={data} status={status} setStatus={value => { setStatus(value); setPage(1); }} setPage={setPage} />
        </> : <section className="panel stack">
          <h2>No signups yet.</h2>
          <p>New signups appear here as pending. Once someone confirms their email, they can receive demo and release announcements.</p>
          <div><a href={`https://quietatlas.io/games/${game}/#wishlist`}>View signup form ↗</a></div>
        </section>}
        <small>Updated <Timestamp value={data.collectedAt} /></small>
      </>}
    </Report>
  );
}
