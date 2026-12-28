import { useEffect, useState, type ReactNode } from 'react';
import { readJson } from '../lib/read';

interface ReportData {
  schemaVersion: 1;
  resourceId?: string;
}

interface ReportProps<T> {
  path: `/api/${string}`;
  resourceId?: string;
  title: string;
  controls?: ReactNode;
  children: (data: T) => ReactNode;
}

export function Report<T extends ReportData>({ path, resourceId, title, controls, children }: ReportProps<T>) {
  const [refresh, setRefresh] = useState(0);
  const [result, setResult] = useState<{ path: string; data?: T; error?: string }>();

  useEffect(() => {
    const controller = new AbortController();
    setResult(undefined);
    void readJson<T>(path, controller.signal).then(data => {
      if (controller.signal.aborted) return;
      if (data?.schemaVersion !== 1 || (resourceId && data.resourceId !== resourceId)) {
        throw Error('Unsupported report format.');
      }
      setResult({ path, data });
    }).catch(error => {
      if (controller.signal.aborted) return;
      setResult({ path, error: error instanceof Error ? error.message : 'Try again.' });
    });
    return () => controller.abort();
  }, [path, resourceId, refresh]);

  const busy = result?.path !== path;
  return (
    <section className="stack" aria-label={title}>
      <div className="section-heading">
        <h2>{title}</h2>
        <div className="toolbar">
          {controls}
          <button type="button" disabled={busy} onClick={() => setRefresh(value => value + 1)}>
            {busy ? 'Loading…' : 'Refresh'}
          </button>
        </div>
      </div>
      {busy ? <p role="status">Loading {title.toLowerCase()}…</p>
        : result.error ? <p className="notice" role="alert">{result.error}</p>
        : result.data && children(result.data)}
    </section>
  );
}

interface StatProps {
  label: string;
  value: number | null | undefined;
  format: Intl.NumberFormat;
  note?: string;
}

export function Stat({ label, value, format, note }: StatProps) {
  return (
    <div className="metric">
      <span>{label}</span>
      {value == null ? <span>Unavailable</span> : <strong>{formatValue(value, format)}</strong>}
      {note && <small>{note}</small>}
    </div>
  );
}

export function formatValue(value: number | null | undefined, format: Intl.NumberFormat) {
  return value != null && Number.isFinite(value) ? format.format(value) : 'Unavailable';
}

export const share = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 1 });

export function Timestamp({ value }: { value: string }) {
  if (!Number.isFinite(Date.parse(value))) return 'Unavailable';
  return <time dateTime={value}>{new Date(value).toLocaleString()}</time>;
}
