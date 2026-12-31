import { useState } from 'react';
import {
  wishlistGames, wishlistPageSize, type WishlistFilter, type WishlistReport
} from '../../../shared/wishlists';
import { Report, Timestamp } from '../Report';
import { WishlistTotals } from './GameWishlist';

type Subscriber = WishlistReport['subscribers'][number];
const integer = new Intl.NumberFormat();
const dateLabel = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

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
  const [game, setGame] = useState(() => {
    const ids = new URLSearchParams(location.search).getAll('game');
    return ids.length > 1 ? '' : ids[0] ?? wishlistGames[0].id;
  });
  const [status, setStatus] = useState<WishlistFilter>('all');
  const [page, setPage] = useState(1);
  if (!wishlistGames.some(entry => entry.id === game)) {
    return <p role="alert" className="notice">Unknown game. <a href="/wishlists/">Choose a wishlist</a></p>;
  }
  const controls = (
    <label className="toolbar">Game
      <select value={game} onChange={event => {
        const id = event.target.value;
        history.replaceState(null, '', `/wishlists/?game=${id}`);
        setGame(id);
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
        <WishlistTotals data={data} />
        {data.confirmed + data.pending ?
          <Subscribers data={data} status={status} setStatus={value => { setStatus(value); setPage(1); }} setPage={setPage} />
        : <section className="panel stack">
          <h2>No signups yet.</h2>
          <p>New signups appear here as pending. Once someone confirms their email, they can receive demo and release announcements.</p>
          <div><a href={`https://quietatlas.io/games/${game}/#wishlist`}>View signup form ↗</a></div>
        </section>}
        <small>Updated <Timestamp value={data.collectedAt} /></small>
      </>}
    </Report>
  );
}
