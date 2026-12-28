import { Link } from "react-router-dom";
import { fetchStats, fetchCampaigns, type Stats } from "../api";
import { PageHeader, ResourceState, useResource } from "../components/Resource";
import { DataTable } from "../components/DataTable";
import { campaignColumns } from "./Campaigns";

const recentCampaignLimit = 5;
const percentage = new Intl.NumberFormat(undefined, { style: "percent" });

function CampaignShare({
  label,
  count,
  total,
  detail,
  to,
}: {
  label: string;
  count: number;
  total: number;
  detail: string;
  to: string;
}) {
  const measured = Number.isFinite(count) && Number.isFinite(total);
  const ratio = measured && total > 0 ? count / total : null;
  return (
    <div className="campaign-share">
      <div className="section-heading">
        <Link to={to}>{label}</Link>
        {ratio != null && <strong>{percentage.format(ratio)}</strong>}
      </div>
      {ratio != null && <meter aria-label={label} value={count} max={total} />}
      <p>{measured ? detail : "Unavailable"}</p>
    </div>
  );
}

function GameSummary({ data }: { data: Stats }) {
  return (
    <section className="panel stack" aria-label="Game totals">
      <div className="metrics">
        {[
          { label: "Registered players", value: data.totalUsers, to: "/users" },
          { label: "Characters", value: data.totalCharacters, to: "/characters" },
          { label: "Active slots", value: data.activeSlots, to: "/active" },
          { label: "Unused invitations", value: data.availableInvites, to: "/invite-codes?status=unused" },
        ].map(({ label, value, to }) => (
          <Link className="metric" key={to} to={to}>
            <span>{label}</span>
            <strong>{value?.toLocaleString() ?? "Unavailable"}</strong>
          </Link>
        ))}
      </div>
      <div className="campaign-shares">
        <CampaignShare
          label="Active campaigns"
          count={data.activeCampaigns}
          total={data.totalCampaigns}
          detail={data.totalCampaigns
            ? `${data.activeCampaigns?.toLocaleString()} of ${data.totalCampaigns.toLocaleString()}, including lobbies and planning`
            : "No campaigns yet"}
          to="/campaigns?status=active"
        />
        <CampaignShare
          label="Campaign win rate"
          count={data.totalWins}
          total={data.completedCampaigns}
          detail={data.completedCampaigns
            ? `${data.totalWins?.toLocaleString()} wins in ${data.completedCampaigns.toLocaleString()} completed campaigns`
            : "No completed campaigns yet"}
          to="/campaigns?status=complete"
        />
      </div>
    </section>
  );
}

export function Dashboard() {
  const stats = useResource(fetchStats);
  const recent = useResource(() => fetchCampaigns({ limit: recentCampaignLimit }));
  const sharedError = stats.error && stats.error === recent.error;
  const refresh = () => {
    stats.reload();
    recent.reload();
  };
  return (
    <>
      <PageHeader
        title="Overview"
        actions={
          <button onClick={refresh} disabled={stats.loading || recent.loading}>
            Refresh
          </button>
        }
      />
      <ResourceState {...stats} retry={sharedError ? refresh : stats.reload}>
        {stats.data && <GameSummary data={stats.data} />}
      </ResourceState>
      {!sharedError && (
        <>
          <PageHeader
            title="Recent campaigns"
            actions={<Link to="/campaigns">View all campaigns</Link>}
          />
          <ResourceState {...recent} retry={recent.reload}>
            <DataTable
              columns={campaignColumns}
              rows={recent.data ?? []}
              getRowKey={(row) => row.id}
              linkTo={(row) => `/campaigns/${row.id}`}
            />
          </ResourceState>
        </>
      )}
    </>
  );
}
