# Quiet Atlas Console

The owner console runs at [admin.quietatlas.io](https://admin.quietatlas.io/).
It has a dedicated Cloudflare Worker, static Astro routes, React tools, and a
separate lockfile. The repository root builds the public Quiet Atlas site.

## Run locally

Use Node 24. Install both lockfiles because Vite resolves the root Astro config.

```sh
npm ci
cd apps/console
npm ci
npm run dev
```

Open [localhost:8810](http://localhost:8810). Local preview uses loopback only.
The local Worker has no production service bindings. Empty reports are expected.
The browser tests provide synthetic data for populated, empty and failed states.

## Find the right file

| Task | Start here |
| --- | --- |
| Pages, sidebar, overview, optional game metrics and activity feeds | [shared/registry.ts](shared/registry.ts) |
| Resource types and API contracts | [shared/contracts.ts](shared/contracts.ts) |
| Add a game, app or site | [Workspace guide](WORKSPACES.md) |
| Type, colors, spacing and sizes | [tokens.css](src/styles/tokens.css) |
| Layout, controls, metrics, tables and alerts | [console.css](src/styles/console.css), [shell.css](src/styles/shell.css), [overview.css](src/styles/overview.css) |
| Shared reports and confirmations | [Report.tsx](src/modules/Report.tsx), [Confirm.tsx](src/modules/Confirm.tsx) |
| Page shell and navigation | [Console.astro](src/layouts/Console.astro) |
| Authenticated API and asset routing | [worker/index.ts](worker/index.ts), [worker/auth.ts](worker/auth.ts) |

## Data ownership

| Workspace | Source | What it shows |
| --- | --- | --- |
| King’s Search | KINGS_API, KINGS_ADMIN, KINGS_STAGE | Reachability, players, characters, campaigns, slots, invitations and audit |
| Darts vs Squirts | DARTS_ALPHA and Epic’s public component feed | Opt-in client events, feedback and platform status |
| Bullet Well | BULLET_WELL_COUNTS | Opt-in play counts for 7, 30 or 90 UTC days |
| [Trashy StrYEET](https://admin.quietatlas.io/games/trashy-stryeet/) | Website wishlist | Confirmed and pending counts, signup trends and links to the signup form and subscribers |
| Lacuna | LACUNA_OPS | Maintenance, accounts, sign-in requests, storage and reflection budget |
| Quiet Atlas website | Fixed public URL and ACCOUNT_REPORTS | Availability, traffic, performance ratings and published build |
| Nomadic Hearth | Planned | Reserved route with no probe |
| Infrastructure | ACCOUNT_REPORTS | Sampled usage, account-wide Cloudflare relay traffic and cost estimates |
| Activity | Registered game audit feeds | Latest 100 recorded actions and rejections per game |
| [Wishlists](https://admin.quietatlas.io/wishlists/) | [Website signups](../../docs/WISHLIST.md), one private D1 binding per title | Confirmed and pending email addresses, recent signups and announcement status |
| [Expenses](EXPENSES.md) | Private EXPENSES D1 database | Paid charges, evidence, draft approvals, browser pairing and reconciliation |

### Wishlists

Open a game from **Games** or its Overview card to see aggregate counts.
The game summary never queries subscriber addresses. **View subscribers**
opens the matching list in **Wishlists** using the game's public slug.

Choose a game to see its current list. Only confirmed addresses can receive
announcements. The status filter applies to the subscriber table. The daily
chart groups current rows by their most recent signup request, in UTC. A
resend can move a pending entry to another day. Unsubscribes and expired
requests disappear. Sent dates record acceptance by the email provider.
The console provides read-only access. Sending remains a separate manual step.

To connect another website wishlist, first verify the game has its own signup
form, consent, confirmation and unsubscribe flow, and a dedicated database
using [the website schema](../../db/wishlist.sql). Then follow these steps.

1. Add the existing database by name under the production `d1_databases` in
   [wrangler.jsonc](wrangler.jsonc). Use a unique binding ending in `_WISHLIST`.
   Leave local and receipts configurations disconnected.
2. Add the public game slug, display name and binding to
   [wishlistGames](shared/wishlists.ts). New titles automatically get a Games
   link, Overview snapshot, game dashboard and subscriber list. The same entry
   powers the link to `/games/<slug>/#wishlist` and the owner API allowlist.
   Keep each slug unique in the game catalog. When extending an existing
   workspace, preserve its existing summary and capabilities.
3. Run the release checks below. After publishing, select both games in the
   owner console and verify each against its own website list. Never seed
   production with test addresses.

### Overview

Overview reads bounded status checks and independent game snapshots on entry
and on refresh. A reachable endpoint only establishes that the probe succeeded.
Keep the source, window and units with each measurement. Preserve unknown values
and distinguish snapshots, event totals and sampled estimates.

The account analytics read credential belongs to private operations. Rotate it
before January 7, 2027. Keep owner identifiers, access settings, tokens, player
records and provisioned values out of Git, browser logs and public runbooks.

### Darts vs Squirts

Online matches use Epic Online Services (EOS). The console reads two independent sources.

- [Alpha reports](worker/alpha.ts) contain seven UTC days of opt-in counts
  from participating clients and the latest 20 feedback notes from 30 days.
  Windows players can submit feedback while keeping play counts off. Multiple
  clients can report one match. Missing reports tell us nothing about player totals.
- [Epic status](worker/eos.ts) reads [Epic’s public feed](https://status.epicgames.com/api/v2/components.json)
  for game sign-in, lobbies and peer-to-peer connectivity. These indicators
  cover Epic’s platform. For concurrent clients, choose the game in
  [Developer Portal](https://dev.epicgames.com/portal/) and open Analytics.
  See [EOS Metrics](https://dev.epicgames.com/docs/epic-online-services/player-and-game-data/eos-metrics-interface)
  for session reporting requirements.

The console retired Darts signaling checks, admission controls, audit and
game-specific relay metrics. The shared reporting service still has the deployed
name `darts-vs-squirts-ops` and requires its original resource ID for its private
RPC contract. Keep it for website and account reports. Cloudflare account
totals retain all billable usage. The Worker table omits retired Darts services.

### Bullet Well

[Play counts](worker/bullet-well.ts) come from the game's own
`bullet-well-counts` Worker, kept in `leaderboard/playcounts` of the Bullet Well
repository. Players choose Share or No thanks on first launch. Counts are daily
tallies without a player ID, so they describe only players who share. Purchase
steps show interest; App Store Connect and Google Play hold sales figures.

Publish the Bullet Well Worker before a console version that binds to it.
To see the page with sample data, build this console, then run
`node playcounts/preview.js sample` in the game's `leaderboard` folder with
`QUIET_ATLAS_CONSOLE` set to this directory.

## Verify before publishing

From this directory, after installing both lockfiles, run the following commands.
Install the Playwright Chromium runtime once on a new machine.

```sh
npm run validate
npm audit --audit-level=high
npx playwright install chromium
npm run test:browser
npm --prefix ../.. run build
```

Validation regenerates Worker types, builds the static pages and hydration hashes,
checks the design tokens and signed-owner routing in workerd, checks TypeScript
and bundles a deployment dry run. Run it before the browser tests so they see
the current build. Playwright launches a loopback Worker on port 8811. Screenshots
stay in the ignored `.test-build` directory. The GitHub workflow validates the
console and public build. Publishing is manual.

## Publish

Use the existing Wrangler login and the reviewed owner-only Access application.
For a new setup, copy `deployment.example.json` to ignored `deployment.local.json`
after checking the saved policy. Fill in the account, team hostname, distinct
application audience and exact owner address. Mark `accessAppVerified` true only
after that check. Run `npm run deploy` in this directory.

Record the previous Worker version before publishing. Confirm the active version,
anonymous sign-in redirects for a page, asset and API, and owner-only navigation.
Keep the previous deployment available for rollback. Never publish the local
environment. All pages, assets and APIs go through Worker auth. Keep
`run_worker_first` enabled and the workers.dev and preview URLs disabled.

See [the migration handoff](../../docs/CONSOLE_MIGRATION_HANDOFF.md) and
[website reporting](../../docs/CONSOLE_WEBSITE.md) for earlier deployment
checkpoints and source limitations.
