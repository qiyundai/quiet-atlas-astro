import { useState } from 'react';
import type { WebsiteReport } from '../../shared/contracts';
import { formatValue, Report, share, Stat, Timestamp } from './Report';
import './reports.css';

type Rating = NonNullable<WebsiteReport['metrics']>[number];
const metrics: Record<string, [string, string]> = {
  lcp: ['Loading', 'Largest Contentful Paint'],
  inp: ['Responsiveness', 'Interaction to Next Paint'],
  cls: ['Visual stability', 'Cumulative Layout Shift'],
};
const windows = { '24': 'Last 24 hours', '168': 'Last 7 days', '720': 'Last 30 days' };
const defaultWindow: keyof typeof windows = '168';
const shortCommitLength = 12;
const integer = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 });

function RatingRow({ rating }: { rating: Rating }) {
  const { samples, good, needsImprovement, poor } = rating;
  const [label, metric] = metrics[rating.key];
  const hasShare = samples != null && samples > 0 && good != null && good <= samples;
  const complete = hasShare && needsImprovement != null &&
    poor != null && good + needsImprovement + poor === samples;
  return (
    <li className="rating-row">
      <div>
        <strong>{label}</strong>
        <p>{metric}</p>
      </div>
      <div className="rating-measure">
        <div className="rating-summary">
          {hasShare && <strong>{share.format(good / samples)} good</strong>}
          <span>{samples == null ? 'Measurements unavailable' : `${integer.format(samples)} ${samples === 1 ? 'sample' : 'samples'}`}</span>
        </div>
        {complete && (
          <svg className="rating-bar" viewBox={`0 0 ${samples} 1`} preserveAspectRatio="none" aria-hidden="true">
            <rect className="rating-good" width={good} height="1" />
            <rect className="rating-improve" x={good} width={needsImprovement} height="1" />
            <rect className="rating-poor" x={good + needsImprovement} width={poor} height="1" />
          </svg>
        )}
        {(good != null || needsImprovement != null || poor != null) && (
          <div className="rating-key">
            <span className="rating-good">Good {formatValue(good, integer)}</span>
            <span className="rating-improve">Needs improvement {formatValue(needsImprovement, integer)}</span>
            <span className="rating-poor">Poor {formatValue(poor, integer)}</span>
          </div>
        )}
      </div>
    </li>
  );
}

function PublishedBuild({ publication }: { publication: WebsiteReport['publication'] }) {
  const { available, commit, builtAt } = publication;
  return (
    <section className="panel stack">
      <div className="section-heading">
        <h3>Published build</h3>
        <a href="https://dash.cloudflare.com/" target="_blank" rel="noopener noreferrer">Cloudflare dashboard ↗</a>
      </div>
      {available && commit && builtAt ? (
        <p>
          quietatlas.io serves commit{' '}
          <a href={`https://github.com/qiyundai/quiet-atlas-astro/commit/${commit}`} target="_blank" rel="noopener noreferrer">
            <code>{commit.slice(0, shortCommitLength)}</code>
          </a>, built <Timestamp value={builtAt} />.
        </p>
      ) : <p>Build details are unavailable.</p>}
      <p>Check Cloudflare for deployment times and failed attempts.</p>
    </section>
  );
}

export default function Website() {
  const [hours, setHours] = useState<string>(defaultWindow);
  const controls = (
    <label className="toolbar">
      Window
      <select value={hours} onChange={event => setHours(event.target.value)}>
        {Object.entries(windows).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>
  );
  return (
    <Report<WebsiteReport> path={`/api/sites/quiet-atlas?hours=${hours}`} resourceId="quiet-atlas" title="Website analytics" controls={controls}>
      {data => (
        <>
          <section className="panel stack">
            <div className="section-heading">
              <h3>Traffic</h3>
              {data.queriedAt && <p>Checked <Timestamp value={data.queriedAt} /></p>}
            </div>
            {data.available ? (
              <>
                <div className="metrics">
                  <Stat label="Page views" value={data.pageViews} format={integer} />
                  <Stat label="Visits" value={data.visits} format={integer} />
                </div>
                {data.pageViews === 0 && <p>No browser reports in this window.</p>}
                {data.windowStart && data.windowEnd && (
                  <p><Timestamp value={data.windowStart} /> – <Timestamp value={data.windowEnd} /></p>
                )}
                <details>
                  <summary>How Cloudflare measures traffic</summary>
                  <p>Web Analytics estimates traffic from sampled browser reports since collection began. It excludes detected bots and misses blocked or unsupported browsers. One person can make multiple visits.</p>
                </details>
              </>
            ) : <p>Cloudflare Web Analytics is unavailable for this window.</p>}
          </section>
          <section className="panel stack">
            <h3>Website performance</h3>
            {data.available && data.metrics?.length ? (
              <>
                <p>Cloudflare rates each browser measurement separately. Sample sizes can differ.</p>
                <ul className="rating-list">
                  {data.metrics.map(rating => <RatingRow key={rating.key} rating={rating} />)}
                </ul>
              </>
            ) : <p>Performance measurements are unavailable.</p>}
          </section>
          <PublishedBuild publication={data.publication} />
        </>
      )}
    </Report>
  );
}
