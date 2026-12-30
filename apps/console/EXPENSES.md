# Expenses

The [owner console](https://admin.quietatlas.io/expenses/) reads and writes the
private `EXPENSES` D1 binding. The initial ledger was imported once. No Google
account, Sheets API, polling job or shared write key is needed. Evidence links
open in the owner's browser. Neither Worker follows them.

## Work with a GPT Dot

1. Ask the Dot to visit [Receipt submissions](https://receipts.quietatlas.io/)
   in the browser it uses each week, select **Request pairing code** and return
   the code. The owner opens [Approvals](https://admin.quietatlas.io/expenses/#approvals)
   → **Dot access**, enters the name and code and confirms the pairing. Verify
   the code in the conversation where you requested it. Codes expire in 15 minutes.
2. Have the Dot choose **Check connection**. The same browser can now submit
   for up to 180 days. Revoke it under **Dot access** at any time. Re-pair after
   expiration or loss of the browser cookie. Never share cookies, credentials or
   owner sign-in access. Pair each browser separately.
3. On the existing schedule, check only authorized sources. Deduplicate across
   inboxes and use **Batch format** on the receipt page. Put the batch directly
   in **Batch JSON**, choose **Submit for approval**, and report the confirmed
   counts, gaps and approvals link. No email sending or spreadsheet access.
   For empty weeks, just report coverage. Report an unavailable browser or a
   blocked inbox explicitly. A schedule must have access to the paired browser.
4. In **Approvals**, open each item or its evidence. **Select new** leaves
   ledger matches out. Approve or dismiss a selection and confirm. Remaining
   entries stay pending. For new proof of payment on an existing invoice,
   update the original via **Ledger → Details → Edit**, then dismiss the match.
   Resolve a reconciliation task only after checking its evidence.

The [owner submission form](https://admin.quietatlas.io/expenses/#submit)
also sends drafts to review in an existing admin session. **Import from Dot**
is a separate manual fallback. It skips ledger matches and writes directly
after a preview and **Save batch**. Keep Dots on the paired submission site.

## Access and delivery

The receipts Worker has separate assets, an edge rate limit and a private
service binding to the console's [ExpenseInbox](worker/connections.ts).
Its public landing page serves no financial data. A browser requests a random
host-only Secure, HttpOnly, SameSite=Strict cookie. Its pairing code is a
timestamp and a one-way fingerprint. Only the owner can authorize that
fingerprint using the console's protected API. The receipts Worker has no
database binding. Its service can check connection state and submit drafts.
It cannot read the ledger, list pending items, approve, dismiss, edit or resolve.
The owner-only Access policy for the entire admin hostname remains in force.

The [queue](worker/proposals.ts) stores pending payloads separately from ledger
entries. It enforces unique pending keys, 500 entries, 4 MiB of pending payloads
and 100 submissions per actor per rolling day. Repeated requests with the same
retry key and content return the previous result. Only a confirmed owner
decision can promote selected IDs. An atomic D1 batch records the decision,
adds approved rows, then clears the decided payloads. Stale decisions and
conflicts roll back. Reload to review concurrent changes. Never use memory
notes as a mailbox for receipts or credentials.

## Batch contract

Use at most 50 combined items and 128 KiB per request. Amounts are decimal
currency units with up to two decimal places. Omit unknown numeric fields or
use null. Zero is a measured value. Use negative amounts for actual refunds.
A minimal synthetic example follows.

```json
{
  "expenses": [{
    "date": "2026-04-02",
    "vendor": "Example Tools",
    "item": "Illustration plan",
    "category": "Creative tools",
    "classification": "Review allocation",
    "status": "Paid receipt",
    "currency": "USD",
    "gross": 12.50,
    "cad": null,
    "receiptId": "EXAMPLE-001"
  }],
  "reconciliation": [{
    "priority": "High",
    "merchant": "Example Tools",
    "missing": "CAD charge",
    "action": "Match the payment to a card statement."
  }]
}
```

The [parser](shared/expenses.ts) defines field names, allowed classifications,
payment states, evidence hosts and money conversion. The [shared instructions](shared/batch.ts)
appear on both sites. Keep the two in sync. Use a direct HTTPS message URL in
`evidence` on an expense or a task. Fastmail mail paths, Gmail, Outlook,
Proton Mail, Drive and Docs are supported. Omit private access parameters and
signed attachment URLs. For another provider, describe how to find the message
in `notes` or `action` and leave `evidence` blank. A vendor and receipt ID
identify one expense. If the ID is missing, the fallback uses vendor, date,
currency, gross and item. An open task matches by merchant and missing evidence.
Review possible collisions before treating similar purchases as independent.

## Maintain and verify

- [Summary calculations](src/modules/expenses/summary.ts) use integer cents.
  Only paid receipts with verified CAD contribute to CAD spend. Explicit CAD
  GST/HST is reported separately. Original amounts are grouped by currency and
  payment state. Never add an invoice notice to a confirmed receipt total.
- [Worker](worker/expenses.ts) accepts GET and same-origin JSON POST after the
  console verifies the owner. Changes use UUID retry keys, revision checks and
  an atomic change record. A conflict requires rereading the ledger. No delete
  action is exposed. Resolved tasks remain stored.
- Keep D1 production-only. Apply reviewed migrations from this app with
  `npx wrangler d1 migrations apply quiet-atlas-console-expenses --remote`
  before deploying code that requires them. Verify the account and target
  before any write. Never commit database IDs, dumps, input files or evidence.
  Apply new schema changes in a new migration. Do not replay the initial import.
- Follow [release checks](README.md#verify-before-publishing). Use only synthetic
  fixtures in local Miniflare and browser tests. Verify owner-only totals and
  the signed-out Access redirects in production without creating fake records.
- Publish the console first so the named service exists. Run
  `npx wrangler deploy --config wrangler.receipts.jsonc` in the same verified
  account after the build. Verify the unpaired receipt page, the owner's
  approvals and pairing screens, and the active releases. To retire intake,
  remove its route before removing the console service. Preserve pending drafts.
