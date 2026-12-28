import { useEffect, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import type { ApiResponse, ListOptions } from "../api";
import { recordsPerPage } from "./DataTable";

export function useResource<T>(
  load: () => Promise<ApiResponse<T>>,
  keys: unknown[] = [],
) {
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<{
    data?: T;
    total?: number;
    loading: boolean;
    error?: string;
  }>({ loading: true });
  useEffect(() => {
    let current = true;
    setState({ loading: true });
    load()
      .then((result) => {
        if (current)
          setState({
            data: result.data,
            total: result.total,
            loading: false,
          });
      })
      .catch((error) => {
        if (current)
          setState({
            loading: false,
            error: error instanceof Error ? error.message : "Request failed.",
          });
      });
    return () => {
      current = false;
    };
  }, [...keys, revision]);
  return { ...state, reload: () => setRevision((value) => value + 1) };
}
export function ResourceState({
  loading,
  error,
  retry,
  children,
}: {
  loading: boolean;
  error?: string;
  retry: () => void;
  children: ReactNode;
}) {
  if (loading)
    return (
      <p className="panel" role="status">Loading records…</p>
    );
  if (error)
    return (
      <div className="notice section-heading" role="alert">
        <span>{error}</span>
        <div className="toolbar">
          <button onClick={retry}>Try again</button>
          <a href="/cdn-cgi/access/logout">Sign in again</a>
        </div>
      </div>
    );
  return <>{children}</>;
}
export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="section-heading">
      <div>
        <h2>{title}</h2>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="toolbar">{actions}</div>}
    </header>
  );
}
const tones: Record<string, string> = {
  active: "positive",
  available: "positive",
  alive: "positive",
  win: "positive",
  succeeded: "positive",
  complete: "info",
  used: "info",
  "in campaign": "warning",
  lobby: "warning",
  planning: "warning",
  rejected: "warning",
  fallen: "danger",
  loss: "danger",
  princess_died: "danger",
  too_late: "danger",
  failed: "danger",
};
export function Badge({ value }: { value: string }) {
  const label = value.replace(/_/g, " ");
  return (
    <span className={`badge ${tones[value] ?? ""}`}>
      {label.charAt(0).toUpperCase() + label.slice(1)}
    </span>
  );
}
export function useListOptions() {
  const [params, setParams] = useSearchParams();
  const offset = Math.max(0, Number(params.get("offset")) || 0);
  const search = params.get("search") ?? "";
  const status = params.get("status") ?? "";
  const options: ListOptions = { limit: recordsPerPage, offset, search, status };
  function update(key: string, value: string) {
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      if (value) next.set(key, value);
      else next.delete(key);
      if (key !== "offset") next.delete("offset");
      return next;
    });
  }
  return {
    options,
    key: JSON.stringify(options),
    update,
    page: (offset: number) => update("offset", String(offset)),
  };
}
export function ListToolbar({
  search,
  status,
  statuses,
  onSearch,
  onStatus,
  onRefresh,
}: {
  search: string;
  status?: string;
  statuses?: string[];
  onSearch: (value: string) => void;
  onStatus?: (value: string) => void;
  onRefresh: () => void;
}) {
  const [draft, setDraft] = useState(search);
  useEffect(() => setDraft(search), [search]);
  return (
    <div className="section-heading">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSearch(draft.trim());
        }}
        className="toolbar search-form"
        role="search"
      >
        <input
          aria-label="Search records"
          type="search"
          placeholder="Search by name or ID…"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
        <button type="submit">
          Search
        </button>
      </form>
      <div className="toolbar">
        {statuses && (
          <select
            aria-label="Filter by status"
            value={status}
            onChange={(event) => onStatus?.(event.target.value)}
          >
            <option value="">All statuses</option>
            {statuses.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        )}
        <button onClick={onRefresh}>
          Refresh
        </button>
      </div>
    </div>
  );
}
