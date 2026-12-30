import { expect, test, type Page } from '@playwright/test';
import type { ExpenseData, Ledger, ReconciliationData } from '../../shared/expenses';
import type { Proposal } from '../../shared/proposals';

const evidence = 'https://app.fastmail.com/mail/Inbox/example?u=demo#message';
const receipt: ExpenseData = {
  date: '2026-12-18', vendor: 'River Audio', item: 'Field recordings', category: 'Sound',
  status: 'Paid receipt', classification: 'Business-specific', currency: 'USD',
  gross: 3100, cad: 4300, gst: 155, gstCad: 215, pst: null, receiptId: 'Demo-18',
  notes: 'License renewed', taxDetail: 'GST on receipt', evidence
};
const task: ReconciliationData = {
  priority: 'High', merchant: 'Sunset Studio', missing: 'Proof of payment', action: 'Check the statement.', evidence
};
const existing = { ...receipt, vendor: 'North Coast', receiptId: 'Demo-21' };
const open = { ...task, merchant: 'Harbor Press' };
const batch = { submittedAt: '2026-12-27T16:00:00.000Z', batch: 'december', source: 'Studio assistant' };
const ledger: Ledger = {
  schemaVersion: 1, syncedAt: batch.submittedAt,
  expenses: [{ ...existing, revision: 1, row: 1 }],
  reconciliation: [{ ...open, revision: 1, row: 1 }]
};
const proposals: Proposal[] = [
  { ...batch, id: 1, kind: 'task', data: { ...open, missing: 'proof of payment' } },
  { ...batch, id: 2, kind: 'expense', data: { ...existing, receiptId: 'demo-21' } },
  { ...batch, id: 3, kind: 'task', data: task },
  { ...batch, id: 4, kind: 'expense', data: receipt }
];

async function inbox(page: Page, rows = proposals, conflict = false) {
  let pending = rows;
  const writes: { action: string; ids: number[] }[] = [];
  await page.route('**/api/expenses', route => route.fulfill({ json: ledger }));
  await page.route('**/api/expenses/proposals', route => {
    const request = route.request();
    if (request.method() === 'GET') return route.fulfill({ json: { pending } });
    expect(request.method()).toBe('POST');
    expect(request.headers()['idempotency-key']).toBeTruthy();
    const body = request.postDataJSON();
    writes.push(body);
    if (conflict) return route.fulfill({ status: 409, json: { error: 'conflict' } });
    pending = pending.filter(row => !body.ids.includes(row.id));
    return route.fulfill({ json: { ok: true } });
  });
  await page.goto('/expenses/#approvals');
  await expect(page.getByRole('heading', { name: 'Awaiting approval' })).toBeVisible();
  return writes;
}

test('Owner reviews the evidence and confirms new items separately from ledger matches', async ({ page }, info) => {
  const writes = await inbox(page);
  const approve = page.getByRole('button', { name: 'Approve', exact: true });
  const modal = page.getByRole('dialog');
  await expect(approve).toBeDisabled();
  await expect(page.getByText('Already in ledger')).toBeVisible();
  await expect(page.getByText('Task already open')).toBeVisible();
  const item = page.getByRole('listitem').filter({ hasText: receipt.vendor });
  const link = item.getByRole('link', { name: /Fastmail/ });
  await expect(link).toHaveAttribute('href', evidence);
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  await item.locator('summary').press('Enter');
  for (const value of ['US$31.00', 'CA$43.00', 'US$1.55', 'CA$2.15', 'Demo-18', 'License renewed', 'GST on receipt']) {
    await expect(item.getByText(value, { exact: false })).toBeVisible();
  }
  const issue = page.getByRole('listitem').filter({ hasText: task.merchant });
  await issue.locator('summary').click();
  await expect(issue.getByText(task.action)).toBeVisible();
  await page.getByRole('button', { name: 'Select new (2)' }).click();
  await expect(item.getByRole('checkbox')).toBeChecked();
  await expect(issue.getByRole('checkbox')).toBeChecked();
  await expect(page.getByRole('checkbox', { name: /North Coast/ })).not.toBeChecked();
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByText(/Totals include verified/).scrollIntoViewIfNeeded();
  await page.screenshot({ path: `.test-build/approvals-${info.project.name}.png`, fullPage: true });
  await approve.click();
  await expect(modal).toHaveAccessibleName('Approve 1 expense and 1 task?');
  await expect(modal).toContainText('CA$43.00');
  await modal.getByRole('button', { name: 'Cancel' }).click();
  expect(writes).toHaveLength(0);
  await approve.click();
  await modal.getByRole('button', { name: 'Approve' }).click();
  await expect(page.getByRole('button', { name: 'Approvals (2)' })).toBeVisible();
  await expect(item).toHaveCount(0);
  expect(writes).toEqual([{ action: 'approve', ids: expect.arrayContaining([3, 4]) }]);
  expect(writes[0].ids).toHaveLength(2);
  await page.getByRole('button', { name: 'Select matches (2)' }).click();
  await expect(approve).toBeDisabled();
  await page.getByRole('button', { name: 'Dismiss', exact: true }).click();
  expect(writes).toHaveLength(1);
  await modal.getByRole('button', { name: 'Dismiss' }).click();
  await expect(page.getByText(/No pending approvals/)).toBeVisible();
  expect(writes[1]).toEqual({ action: 'dismiss', ids: expect.arrayContaining([1, 2]) });
});

test('An individual decision targets a single batch and a conflict preserves the review', async ({ page }) => {
  const latest: Proposal = {
    ...batch, submittedAt: '2027-01-03T16:00:00.000Z', batch: 'january', source: 'January receipts',
    id: 5, kind: 'expense', data: { ...receipt, vendor: 'New Light', receiptId: 'Demo-24', cad: null }
  };
  const writes = await inbox(page, [...proposals, latest], true);
  await expect(page.getByRole('heading', { level: 3 })).toHaveText(['January receipts', batch.source]);
  await page.getByRole('checkbox', { name: /New Light/ }).check();
  const batchPanel = page.getByRole('region', { name: /January receipts/ });
  await batchPanel.getByRole('button', { name: 'Approve' }).click();
  const modal = page.getByRole('dialog');
  await expect(modal).toHaveAccessibleName('Approve 1 expense?');
  await expect(modal).not.toContainText('CA$');
  await modal.getByRole('button', { name: 'Approve' }).click();
  await expect(modal.getByRole('alert')).toContainText('Reload');
  expect(writes).toEqual([{ action: 'approve', ids: [5] }]);
  await modal.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('checkbox', { name: /New Light/ })).toBeChecked();
});
