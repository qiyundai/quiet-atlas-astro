import { useState } from "react";
import { eventsPerPage, fetchAudit } from "../api";
import { DataTable } from "../components/DataTable";
import { Badge, PageHeader, ResourceState, useResource } from "../components/Resource";

export function AuditPage() {
  const [offset, setOffset] = useState(0);
  const activity = useResource(() => fetchAudit(offset), [offset]);
  return (
    <>
      <PageHeader
        title="Activity"
        description="Changes and rejected actions recorded by King’s Search."
        actions={<button onClick={activity.reload} disabled={activity.loading}>Refresh</button>}
      />
      <ResourceState {...activity} retry={activity.reload}>
        <DataTable
          rows={activity.data ?? []}
          getRowKey={(row) => row.requestId}
          columns={[
            { key: "occurredAt", label: "Time", render: (row) => new Date(row.occurredAt).toLocaleString() },
            { key: "action", label: "Action", render: (row) => row.action.replace(/_/g, " ") },
            { key: "outcome", label: "Outcome", render: (row) => <Badge value={row.outcome} /> },
            { key: "targetId", label: "Target", render: (row) => row.targetId || "—" },
            {
              key: "requestId",
              label: "Request",
              render: (row) => (
                <details>
                  <summary>Details</summary>
                  <dl>
                    <dt>Actor subject</dt>
                    <dd><code>{row.actorSubject}</code></dd>
                    <dt>Request ID</dt>
                    <dd><code>{row.requestId}</code></dd>
                  </dl>
                </details>
              ),
            },
          ]}
          total={activity.total}
          limit={eventsPerPage}
          offset={offset}
          onPageChange={setOffset}
        />
      </ResourceState>
    </>
  );
}
