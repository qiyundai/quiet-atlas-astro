# Expenses

The [owner console](https://admin.quietatlas.io/expenses/) reads and writes the
private `EXPENSES` D1 binding. The initial ledger was imported once. No Google
account, Sheets API, polling job or external write key is needed. Gmail evidence
links open in the owner's browser. The Worker never opens those links.

## Work with a GPT Dot

1. Open **Expenses → Import from Dot → Copy instructions**. Give the instructions
   to the Dot along with a date range and the Gmail sources it may check.
2. Ask for a JSON file or plain JSON. A Dot with access to the signed-in owner
   browser can open the same dialog and prepare the preview. Keep Cloudflare
   credentials, Access cookies, card numbers and email bodies out of prompts.
3. Load the file or paste the object and choose **Preview batch**. Review the
   receipts, payment status, original amounts, verified CAD and evidence links.
   Existing entries are skipped. Only **Save batch** writes additions.
4. For a payment matching a previous invoice, search by vendor or receipt ID
   and choose **Details → Edit**. Correct the original record. Resolve the
   corresponding task only after checking the evidence.

The Dot workflow stages proposals for review. It does not depend on a scheduled
task having browser access or on a Dot having production credentials.
Use the record format below for future jobs. Check the active job separately
before a cutover. A previously scheduled spreadsheet update cannot change D1.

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
payment states, evidence hosts and money conversion. The [Dot dialog](src/modules/expenses/Import.tsx)
contains the full instructions. Keep the two in sync. A vendor and receipt ID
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
