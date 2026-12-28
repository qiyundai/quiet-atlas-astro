import { Link } from "react-router-dom";
import type { ReactNode } from "react";
export const recordsPerPage = 25;
export interface Column<T> {
  key: string;
  label: string;
  render?: (row: T) => ReactNode;
}
interface DataTableProps<T> {
  columns: Column<T>[];
  rows: T[];
  getRowKey: (row: T) => string;
  linkTo?: (row: T) => string;
  total?: number;
  limit?: number;
  offset?: number;
  onPageChange?: (offset: number) => void;
}
export function DataTable<T>({
  columns,
  rows,
  getRowKey,
  linkTo,
  total,
  limit = recordsPerPage,
  offset = 0,
  onPageChange,
}: DataTableProps<T>) {
  return (
    <div className="panel records">
      <div
        className="table-scroll"
        tabIndex={0}
        role="region"
        aria-label="Records"
      >
        <table>
          <thead>
            <tr>
              {columns.map((col) => (
                <th scope="col" key={col.key}>
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {!rows.length && (
              <tr>
                <td colSpan={columns.length}>
                  <p>No matching records.</p>
                </td>
              </tr>
            )}
            {rows.map((row) => (
              <tr key={getRowKey(row)}>
                {columns.map((col, i) => {
                  const content = col.render
                    ? col.render(row)
                    : String((row as Record<string, unknown>)[col.key] ?? "—");
                  return (
                    <td key={col.key}>
                      {i === 0 && linkTo ? (
                        <Link to={linkTo(row)}>{content}</Link>
                      ) : (
                        content
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {total !== undefined && onPageChange && (
        <div className="section-heading">
          <span>
            {total === 0
              ? "0 records"
              : `${Math.min(offset + 1, total)}–${Math.min(offset + rows.length, total)} of ${total.toLocaleString()} records`}
          </span>
          <div className="toolbar">
            <button
              disabled={offset === 0}
              onClick={() => onPageChange(Math.max(0, offset - limit))}
            >
              Previous
            </button>
            <button
              disabled={offset + limit >= total}
              onClick={() => onPageChange(offset + limit)}
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
