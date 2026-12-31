# Add a workspace

For a new title with a website wishlist, follow the [wishlist guide](README.md#wishlists).
Its registry entry creates the game workspace and Overview card. Do not also
add a duplicate catalog entry. An optional game-specific Astro workspace
appears below the wishlist report.

Owner tools such as [Expenses](EXPENSES.md) sit alongside the resource
catalog. Give a cross-project tool its own page, a Console navigation link
in `src/layouts/Console.astro` and an icon in `src/components/Icon.astro`.
Use the catalog below for games, apps and sites.

## 1. Reserve the route

Add one entry to the catalog in [shared/registry.ts](shared/registry.ts).
Use a unique lowercase slug and the name the owner recognizes. A planned
workspace needs no Worker binding, module, or custom navigation code.

```ts
{
  id: 'sample-game',
  name: 'Sample Game',
  kind: 'game',
  description: 'Match history and player reports are planned.',
  migration: 'planned',
  capabilities: []
}
```

The catalog determines the resource ID type, navigation order, route and
placeholder. The three kinds produce `/games/<id>/`, `/apps/<id>/` and
`/sites/<id>/`. The generic [page template](src/pages/%5Bsection%5D/%5Bresource%5D.astro)
builds each route. [Icon.astro](src/components/Icon.astro) has a fallback
for every kind. Add a custom path keyed by the resource ID only if helpful.

## 2. Connect only supported data

- Confirm the owning backend and its environment. Implement and test a bounded,
  versioned summary there. Use a named Worker service binding and a fixed
  entrypoint. Regenerate types with `npm run types` after editing Wrangler.
- Add a narrow handler under `worker/` and register it in `worker/index.ts`.
  [Lacuna](worker/lacuna.ts) demonstrates a private summary. Select the binding
  on the server, validate the exact route and input, and return only allowed
  fields. Keep local reads disconnected. For a reachability probe, add a fixed
  target in [worker/services.ts](worker/services.ts) and register the
  `service-reachability` or `public-reachability` capability.
- Keep provider-wide status separate from game activity. The Darts
  `eos-status` panel uses a single [Epic feed](worker/eos.ts) with fixed
  component IDs, a time limit and a response size limit. Check group membership
  and display unknown for missing components. Reuse that panel for EOS outages.
- Add optional `snapshot` pairs of metric key and readable label only after
  [worker/games.ts](worker/games.ts) supports that game's summary and explicitly
  allows those keys. Supply units, window, source and collection time. Add an
  optional fixed `audit` API path for an environment-aware audit feed. Activity
  adds the game filter when multiple feeds exist. Use `AdminAuditEvent` for event shape.
- For mutations, preserve verified owner identity, origin checks, allowlisted
  actions and stable retry keys. Use [Confirm](src/modules/Confirm.tsx) for
  destructive operations. Commit the business change and audit event atomically
  in the owning backend. Verify invariants and retry behavior before enabling
  any action.

## 3. Build the view

Add `src/workspaces/<id>.astro`. Import the React module with a static component
name and `client:only="react"` for owner data. See [Lacuna](src/workspaces/lacuna.astro)
for a minimal example. Set `migration` to `linked` and list only verified
capabilities when ready. The build fails for a linked workspace without a view.

The shell supplies the page heading. Use an h2 for each major task and an h3
for its parts. Use `Report<T>` for a schema v1 read with refresh and failure
states. [readJson](src/lib/read.ts) provides timeouts and same-origin JSON
reads. Keep a failed source independent of other panels.

| Need | Shared pattern |
| --- | --- |
| Vertical arrangement | `.stack` |
| Related data | `.panel.stack` |
| Heading with actions | `.section-heading` containing a `.toolbar` |
| Comparable values | `.metrics` and `Stat` |
| Status | `.badge` plus positive, warning, danger or info, always with text |
| Known usage or proportion | A labeled `meter` and the exact values. Omit the meter if the denominator is unknown or zero. |
| Wide data | A table inside a focusable, named `.table-scroll` region |
| Irreversible action | `Confirm` with the target, effect, environment and action verb |

Use [tokens.css](src/styles/tokens.css) for sizes, type, color and spacing.
Keep the shared media queries exactly as defined there. Use named constants
for domain units, limits and chart math. Render unknown data as unavailable.
Do not use inline styles, injected HTML, external fonts or relaxed CSP rules.
Keep the approved logo unchanged.

## 4. Verify

Extend [Worker tests](test/console.test.mjs) for the new service contract,
including unavailable data, bounded reads and field selection. The route tests
iterate the registry automatically. Add synthetic Playwright fixtures under
`test/browser/` for realistic data, empty states, retry, keyboard access and
environment changes. Run the [release checks](README.md#verify-before-publishing).
Verify live behavior only with the intended owner session.
