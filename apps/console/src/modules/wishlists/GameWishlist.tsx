import {
  signupCount, wishlistDays, wishlistExpirySeconds, wishlistWeek, type WishlistStats
} from '../../../shared/wishlists';
import { Report, Stat, Timestamp } from '../Report';
import './wishlists.css';

type Daily = WishlistStats['daily'];
const integer = new Intl.NumberFormat();
const dayLabel = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });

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

export function WishlistTotals({ data }: { data: WishlistStats }) {
  return <>
    <div className="panel metrics">
      <Stat label="Confirmed" value={data.confirmed} format={integer} note="Email verified" />
      <Stat label="Pending" value={data.pending} format={integer} note={`Link valid for ${wishlistExpirySeconds / 3600} hours`} />
      <Stat label={`Last ${wishlistWeek} days`} value={signupCount(data.daily, wishlistWeek)} format={integer} note="Signups still on list" />
      <Stat label={`Last ${wishlistDays} days`} value={signupCount(data.daily, wishlistDays)} format={integer} note="Signups still on list" />
    </div>
    {(data.confirmed + data.pending) > 0 && <Trend daily={data.daily} />}
  </>;
}

export default function GameWishlist({ game }: { game: string }) {
  const controls = <div className="toolbar wishlist-links">
    <a className="button" href={`https://quietatlas.io/games/${game}/#wishlist`}>View signup form ↗</a>
    <a className="button primary" href={`/wishlists/?game=${game}`}>View subscribers</a>
  </div>;
  return (
    <Report<WishlistStats> title="Website wishlist" controls={controls}
      path={`/api/games/${game}/summary`} resourceId={game}>
      {data => <>
        <WishlistTotals data={data} />
        {data.confirmed + data.pending === 0 && <section className="panel stack">
          <h2>No current signups</h2>
          <p>Daily counts will appear here when someone joins the wishlist on quietatlas.io.</p>
        </section>}
        <small>Updated <Timestamp value={data.collectedAt} /></small>
      </>}
    </Report>
  );
}
