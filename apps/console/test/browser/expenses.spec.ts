import { expect, test, type Page } from '@playwright/test';
import { parseChange, type Expense, type Ledger } from '../../shared/expenses';

const api = '**/api/expenses';
const path = '/expenses/';
const evidence = 'https://mail.google.com/mail/u/0/#all/example';

function entry(row: number, date: string, vendor: string, category: string, cad: number | null,
  changes: Partial<Expense> = {}): Expense {
  return {
    row, revision: 1, date, vendor, category, cad, gross: cad, currency: 'CAD', item: 'Studio subscription',
    status: 'Paid receipt', classification: 'Business-specific', receiptId: 'Demo-' + row,
    gst: null, pst: null, gstCad: null, taxDetail: '', notes: '', evidence, ...changes
  };
}

const review = { classification: 'Review allocation' } as const;
const ledger: Ledger = {
  schemaVersion: 1, syncedAt: new Date().toISOString(),
  expenses: [
    entry(2, '2025-11-17', 'Early Bird', 'Training', 17000),
    entry(3, '2026-01-10', 'Mint Audio', 'Creative tools', 4200, review),
    entry(4, '2026-02-22', 'Beacon Press', 'Publishing', 18900),
    entry(5, '2026-03-21', 'Lightbox', 'Game assets', 8900),
    entry(6, '2026-04-11', 'Peak Hosting', 'Hosting', 6500, review),
    entry(7, '2026-05-03', 'Spruce Studio', 'Game assets', 9000),
    entry(8, '2026-06-19', 'Atlas Fonts', 'Creative tools', 24600),
    entry(9, '2026-07-02', 'Sunrise Lab', 'Training', 4600, review),
    entry(10, '2026-08-05', 'Lantern Web', 'Hosting', 15900),
    entry(11, '2026-09-14', 'Sage Design', 'Creative tools', 11800),
    entry(12, '2026-10-08', 'Mint Audio', 'Creative tools', 4800, review),
    entry(13, '2026-11-03', 'Beacon Press', 'Publishing', 7600),
    entry(14, '2026-11-08', 'Marble Cloud', 'Hosting', null, {
      status: 'Invoice only', gross: 2200, currency: 'Unspecified $'
    }),
    entry(15, '2026-11-11', 'Thimble', 'Game assets', null, { gross: 899, currency: 'USD' }),
    entry(16, '2026-11-16', 'Ripple', 'Creative tools', null, { gross: 1935, currency: 'Unspecified $' }),
    entry(17, '2026-12-03', 'Canvas School', 'Training', null, {
      status: 'Enrollment; receipt needed', gross: 12500, classification: 'Review purpose'
    }),
    entry(18, '2026-12-15', 'Quartz Assets', 'Game assets', 34200, {
      currency: 'USD', gross: 25000, gst: 1190, gstCad: 1629,
      item: 'Winter landscape pack', notes: 'Statement checked'
    })
  ],
  reconciliation: [
    { row: 2, revision: 1, priority: 'Low', merchant: 'Canvas School', missing: 'Missing receipt', action: '', evidence: '' },
    { row: 3, revision: 1, priority: 'High', merchant: 'Marble Cloud', missing: 'Payment unconfirmed',
      action: 'Match the invoice to the card statement.', evidence },
    { row: 4, revision: 1, priority: 'Medium', merchant: 'Thimble', missing: 'CAD charge', action: 'Check currency.', evidence: '' }
  ]
};

async function checkWidth(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

test('Paid totals, exclusions and chart filters stay tied to the selected period', async ({ page }, info) => {
  await page.route(api, route => route.fulfill({ json: ledger }));
  await page.goto(path);
  const metrics = page.locator('.expense-metrics strong');
  await expect(metrics).toHaveText(['CA$1,510.00', 'CA$1,309.00', 'CA$201.00', 'CA$16.29']);
  const excluded = page.locator('.expense-exclusions');
  await expect(excluded).toContainText('4 entries');
  for (const amount of ['US$8.99', '$19.35 (currency unknown)', '$22.00 (currency unknown)', 'CA$125.00']) {
    await expect(excluded).toContainText(amount);
  }
  await page.evaluate(() => document.fonts.ready);
  await checkWidth(page);
  await page.screenshot({ path: `.test-build/expenses-${info.project.name}.png`, fullPage: true });

  const december = page.getByRole('button', { name: 'Dec · CA$342.00' });
  await december.click();
  await expect(page.getByLabel('Month', { exact: true })).toHaveValue('Dec');
  await expect(metrics).toHaveText(['CA$342.00', 'CA$342.00', '—', 'CA$16.29']);
  await expect(page.getByRole('heading', { name: 'Entries (2)' })).toBeVisible();
  await december.press('Enter');
  await expect(december).toHaveAttribute('aria-pressed', 'false');
  const publishing = page.getByRole('button', { name: /Filter entries by Publishing/ });
  await publishing.click();
  await expect(page.getByLabel('Category', { exact: true })).toHaveValue('Publishing');
  await expect(page.getByRole('rowheader')).toHaveCount(2);
  await expect(metrics.first()).toHaveText('CA$1,510.00');
  await publishing.click();
  await expect(page.getByLabel('Category', { exact: true })).toHaveValue('');
  await page.getByLabel('Year').selectOption('2025');
  await expect(metrics.first()).toHaveText('CA$170.00');
  await page.getByLabel('Month', { exact: true }).selectOption('Feb');
  await expect(page.getByText(/No verified CAD charges/)).toBeVisible();
  await expect(page.getByText(/No expenses match/)).toBeVisible();
  await checkWidth(page);
});

test('Search resets pagination and keyboard details expose evidence and editing', async ({ page }) => {
  await page.route(api, route => route.fulfill({ json: ledger }));
  await page.goto(path);
  const table = page.getByRole('table', { name: 'Expense entries' });
  await expect(table.getByRole('rowheader')).toHaveCount(10);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(table.getByRole('rowheader')).toHaveCount(6);
  await page.getByRole('searchbox', { name: 'Search entries' }).fill('demo-18');
  await expect(table.getByRole('rowheader')).toHaveCount(1);
  const details = table.getByRole('button', { name: 'Details for Quartz Assets on 2026-12-15' });
  await details.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Expense details' });
  await expect(dialog).toBeVisible();
  for (const text of ['Winter landscape pack', 'Statement checked', 'US$250.00', 'CA$342.00', 'CA$16.29']) {
    await expect(dialog).toContainText(text);
  }
  const proof = dialog.getByRole('link', { name: 'View evidence' });
  await expect(proof).toHaveAttribute('href', evidence);
  await expect(proof).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(dialog.getByRole('button', { name: 'Edit', exact: true })).toBeEnabled();
  expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(details).toBeFocused();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await page.getByLabel('Entry status').selectOption('Invoice only');
  await expect(table).toContainText('Marble Cloud');
  await expect(table.getByRole('rowheader')).toHaveCount(1);
  await page.getByLabel('Entry status').selectOption('Missing CAD');
  await expect(table.getByRole('rowheader')).toHaveCount(2);
  await page.getByLabel('Category', { exact: true }).selectOption('Game assets');
  await expect(table).toContainText('Thimble');
  await checkWidth(page);
  await page.getByRole('button', { name: 'To reconcile (3)' }).click();
  await expect(table).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 3 })).toHaveText([/High priority/, /Medium priority/, /Low priority/]);
  await expect(page.getByText('Match the invoice to the card statement.')).toBeVisible();
  const task = page.getByRole('listitem').filter({ hasText: 'Marble Cloud' });
  await expect(task.getByRole('link', { name: 'View evidence' })).toHaveAttribute('href', evidence);
  await expect(task.getByRole('button', { name: 'Resolve' })).toBeEnabled();
  await checkWidth(page);
  await page.getByRole('button', { name: 'Ledger', exact: true }).click();
  await expect(table).toBeVisible();
});

test('Reload clears a failed ledger and retry restores current entries', async ({ page }) => {
  let available = true;
  await page.route(api, route => route.fulfill(available
    ? { json: ledger }
    : { status: 503 }));
  await page.goto(path);
  await expect(page.getByRole('table')).toContainText('Quartz Assets');
  available = false;
  await page.getByRole('button', { name: 'Reload' }).click();
  await expect(page.getByRole('alert')).toContainText('ledger is unavailable');
  await expect(page.getByRole('table')).toHaveCount(0);
  await expect(page.getByText('Quartz Assets')).toHaveCount(0);
  available = true;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('table')).toContainText('Quartz Assets');
});

async function mockChanges(page: Page, replies: (Ledger | 'disconnect' | 'conflict')[]) {
  let current = ledger;
  const writes: { key: string; body: unknown }[] = [];
  await page.route(api, async route => {
    const request = route.request();
    if (request.method() === 'GET') return route.fulfill({ json: current });
    expect(request.method()).toBe('POST');
    expect(new URL(request.url()).origin).toBe(new URL(page.url()).origin);
    const headers = await request.allHeaders();
    expect(headers['content-type']).toContain('application/json');
    const key = headers['idempotency-key'];
    expect(key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    const body = request.postDataJSON();
    parseChange(body);
    const result = replies[writes.length];
    writes.push({ key, body });
    if (result === 'disconnect') return route.abort('failed');
    if (result === 'conflict') return route.fulfill({ status: 409, json: { error: 'expense_conflict' } });
    expect(result).toBeDefined();
    current = result;
    return route.fulfill({ json: { ok: true } });
  });
  await page.goto(path);
  return writes;
}

test('Add retries use the original key and edits carry the displayed revision', async ({ page }) => {
  const created = entry(19, '2026-12-20', 'Estuary Studio', 'Creative tools', 1845, review);
  const updated = { ...created, revision: 2, notes: 'Receipt checked' };
  const writes = await mockChanges(page, [
    'disconnect',
    { ...ledger, expenses: [...ledger.expenses, created] },
    { ...ledger, expenses: [...ledger.expenses, updated] }
  ]);
  await page.getByRole('button', { name: 'Add expense' }).click();
  const add = page.getByRole('dialog', { name: 'Add expense' });
  await add.getByLabel('Vendor').fill(created.vendor);
  await add.getByLabel('Date', { exact: true }).fill(created.date);
  await add.getByLabel('Item').fill(created.item);
  await add.getByLabel('Category').fill(created.category);
  await add.getByLabel('Evidence status').selectOption('Paid receipt');
  await add.getByLabel('Currency', { exact: true }).fill('cad');
  await add.getByLabel('Original amount').fill('18.45');
  await add.getByLabel('Verified CAD paid').fill('18.45');
  await add.getByLabel('Receipt or invoice ID').fill(created.receiptId);
  await add.getByLabel('Evidence URL').fill(evidence);
  const submit = add.getByRole('button', { name: 'Save expense' });
  await submit.click();
  await expect(add.getByRole('alert')).toContainText('Could not confirm the save');
  await expect(add.getByLabel('Vendor')).toHaveValue(created.vendor);
  await submit.click();
  await expect(page.getByText('Changes saved.')).toBeVisible();
  await expect(page.locator('.expense-metrics strong').first()).toHaveText('CA$1,528.45');
  expect(writes).toHaveLength(2);
  expect(writes[1]).toEqual(writes[0]);
  expect(writes[0].body).toMatchObject({
    action: 'add', expenses: [{ vendor: created.vendor, currency: 'CAD', gross: 18.45, cad: 18.45, gst: null, evidence }],
    reconciliation: []
  });
  await page.getByRole('button', { name: /Details for Estuary Studio/ }).click();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  const edit = page.getByRole('dialog', { name: 'Edit expense' });
  await expect(edit.getByLabel('Original amount')).toHaveValue('18.45');
  await edit.getByLabel('Notes').fill(updated.notes);
  await edit.getByRole('button', { name: 'Save expense' }).click();
  await expect(edit).toHaveCount(0);
  await page.getByRole('button', { name: /Details for Estuary Studio/ }).click();
  await expect(page.getByRole('dialog')).toContainText(updated.notes);
  expect(writes).toHaveLength(3);
  expect(writes[2].key).not.toBe(writes[0].key);
  expect(writes[2].body).toMatchObject({
    action: 'edit', row: created.row, revision: created.revision, expense: { notes: updated.notes, cad: 18.45 }
  });
});

test('Reconciliation tasks are added and only resolved after confirmation', async ({ page }) => {
  const task = { merchant: 'Oak Audio', priority: 'High' as const, missing: 'FX amount', action: 'Check statement', evidence };
  const pending = { ...ledger, reconciliation: [...ledger.reconciliation, { ...task, row: 5, revision: 1 }] };
  const writes = await mockChanges(page, [pending, ledger]);
  await page.getByRole('button', { name: 'To reconcile (3)' }).click();
  await page.getByRole('button', { name: 'Add task' }).click();
  const add = page.getByRole('dialog', { name: 'Add task' });
  await add.getByLabel('Merchant or area').fill(task.merchant);
  await add.getByLabel('Priority').selectOption(task.priority);
  await add.getByLabel('What is missing').fill(task.missing);
  await add.getByLabel('Next action').fill(task.action);
  await add.getByLabel('Evidence URL').fill(evidence);
  await add.getByRole('button', { name: 'Save task' }).click();
  await page.getByRole('button', { name: 'To reconcile (4)' }).click();
  expect(writes[0].body).toEqual({ action: 'add', expenses: [], reconciliation: [task] });
  const pendingTask = page.getByRole('listitem').filter({ hasText: task.merchant });
  const resolve = pendingTask.getByRole('button', { name: 'Resolve' });
  await resolve.click();
  const confirmation = page.getByRole('dialog');
  await confirmation.getByRole('button', { name: 'Cancel' }).click();
  await expect(pendingTask).toBeVisible();
  expect(writes).toHaveLength(1);
  await resolve.click();
  await confirmation.getByRole('button', { name: 'Resolve task' }).click();
  await page.getByRole('button', { name: 'To reconcile (3)' }).click();
  await expect(pendingTask).toHaveCount(0);
  expect(writes).toHaveLength(2);
  expect(writes[1].body).toEqual({ action: 'resolve', row: 5, revision: 1 });
});

test('Dot preview skips existing receipts and open tasks, waits for review and surfaces conflicts', async ({ page }) => {
  const writes = await mockChanges(page, ['conflict']);
  await page.getByRole('button', { name: /Import from (a )?Dot/ }).click();
  const dialog = page.getByRole('dialog');
  const batch = dialog.getByLabel('Batch JSON');
  const preview = dialog.getByRole('button', { name: 'Preview batch' });
  const existing = {
    date: '2026-12-15', vendor: 'Quartz Assets', category: 'Game assets', item: 'Winter landscape pack',
    classification: 'Business-specific', status: 'Paid receipt', currency: 'USD', gross: 250, receiptId: 'Demo-18'
  };
  const open = { merchant: 'Marble Cloud', missing: 'Payment unconfirmed', priority: 'High', action: 'Check statement' };
  await batch.fill(JSON.stringify({ expenses: [existing], reconciliation: [open] }));
  await preview.click();
  await expect(dialog.getByRole('alert')).toContainText('already in the ledger');
  const fresh = { ...existing, vendor: 'Campfire Kits', item: 'Summer tiles', receiptId: 'Demo-20', gross: 34.25 };
  const task = { ...open, merchant: fresh.vendor, missing: 'Verified CAD' };
  await batch.fill(JSON.stringify({ expenses: [existing, fresh], reconciliation: [open, task] }));
  await preview.click();
  await expect(dialog).toHaveAccessibleName('Review new entries');
  await expect(dialog).toContainText('2 existing entries skipped');
  await expect(dialog).toContainText('US$34.25');
  await expect(dialog).not.toContainText(existing.vendor);
  await expect(dialog).not.toContainText(open.merchant);
  expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
  await dialog.getByRole('button', { name: 'Back' }).click();
  await preview.click();
  expect(writes).toHaveLength(0);
  await dialog.getByRole('button', { name: 'Save batch' }).click();
  await expect(dialog.getByRole('alert')).toContainText('already exists or changed');
  await expect(dialog).toContainText(fresh.vendor);
  expect(writes).toHaveLength(1);
  expect(writes[0].body).toEqual({ action: 'add', expenses: [fresh], reconciliation: [task] });
});

test('A Dot file validates every row before a reviewed batch can be saved', async ({ page }) => {
  const fresh = entry(19, '2026-12-22', 'Harbor Studio', 'Creative tools', 2690);
  const writes = await mockChanges(page, [{ ...ledger, expenses: [...ledger.expenses, fresh] }]);
  await page.getByRole('button', { name: 'Import from Dot' }).click();
  const modal = page.getByRole('dialog');
  const receipt = {
    vendor: fresh.vendor, item: fresh.item, date: fresh.date, category: fresh.category,
    status: fresh.status, classification: fresh.classification, receiptId: fresh.receiptId,
    gross: 26.9, cad: 26.9, currency: 'CAD', evidence
  };
  const preview = modal.getByRole('button', { name: 'Preview batch' });
  await modal.getByLabel('Batch JSON').fill(JSON.stringify({ expenses: [receipt, { ...receipt, gross: 'unknown' }] }));
  await preview.click();
  await expect(modal.getByRole('alert')).toContainText('Expense 2');
  expect(writes).toHaveLength(0);
  await modal.getByLabel('JSON file').setInputFiles({
    name: 'batch.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ expenses: [receipt] }))
  });
  await expect(modal.getByLabel('Batch JSON')).toHaveValue(JSON.stringify({ expenses: [receipt] }));
  await preview.click();
  await expect(modal.getByText('Harbor Studio · CA$26.90')).toBeVisible();
  expect(writes).toHaveLength(0);
  await modal.getByRole('button', { name: 'Save batch' }).click();
  await expect(page.getByText('Changes saved.')).toBeVisible();
  expect(writes).toHaveLength(1);
  await expect(page.getByRole('table')).toContainText(fresh.vendor);
});
