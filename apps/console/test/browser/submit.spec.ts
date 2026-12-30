import { expect, test } from '@playwright/test';
import { receiptOrigin } from '../../shared/connections';

const link = 'https://app.fastmail.com/mail/Inbox/example?u=demo#message';
const batch = {
  expenses: [{
    vendor: 'Studio', date: '2026-12-02', item: 'Painting', category: 'Art',
    currency: 'CAD', status: 'Paid receipt', classification: 'Review allocation',
    gross: 10.42, evidence: link
  }],
  reconciliation: [{ merchant: 'Studio', missing: 'CAD tax', priority: 'Low', evidence: link }]
};

test('Direct submission validates before sending and reads no ledger data', async ({ page }) => {
  const posted: unknown[] = [];
  const reads: string[] = [];
  await page.route('**/api/expenses**', async route => {
    const request = route.request();
    if (request.method() !== 'POST') reads.push(request.url());
    else posted.push([new URL(request.url()).pathname, request.postDataJSON(), request.headers()['idempotency-key']]);
    if (posted.length === 1) return route.abort('failed');
    return route.fulfill({ json: { ok: true, staged: 2, skipped: 0 } });
  });
  await page.goto('/expenses/#submit');
  const submit = page.getByRole('button', { name: 'Submit for approval' });
  const field = page.getByLabel('Batch JSON');
  await field.fill(JSON.stringify({ ...batch, action: 'approve' }));
  await submit.click();
  await expect(page.getByRole('alert')).toContainText('without commands');
  expect(posted).toHaveLength(0);
  await field.fill(JSON.stringify(batch));
  await submit.click();
  await expect(page.getByRole('alert')).toContainText('Retry');
  await submit.click();
  await expect(page.getByText('2 submitted for review · 0 already pending')).toBeVisible();
  expect(reads).toEqual([]);
  expect(posted).toHaveLength(2);
  expect(posted[0]).toEqual(['/api/expenses/proposals', { ...batch, action: 'submit' }, expect.any(String)]);
  expect(posted[0]).toEqual(posted[1]);
  await page.getByRole('button', { name: 'Submit another batch' }).click();
  await expect(field).toHaveValue('');
});

test('The separate receipt app pairs before taking drafts and never loads admin data', async ({ page }, info) => {
  let paired = false;
  const actions: string[] = [];
  const code = '1798502400-0123456789abcdef0123456789abcdef';
  await page.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    expect(url.origin).toBe(receiptOrigin);
    if (request.method() === 'GET') {
      const asset = url.pathname === '/' ? '/index.html' : url.pathname;
      expect(asset).toMatch(/^\/[\w.-]+\.(html|png|js|css|woff2)$/);
      return route.fulfill({ path: '.generated/receipts' + asset });
    }
    actions.push(url.pathname);
    if (url.pathname === '/submit') {
      expect(paired).toBe(true);
      expect(request.postDataJSON()).toEqual(batch);
      return route.fulfill({ json: { ok: true, staged: 1, skipped: 1 } });
    }
    expect(request.headers()['x-receipt-setup']).toBe('1');
    if (url.pathname === '/pair') return route.fulfill({ json: { state: 'waiting', code } });
    return route.fulfill({ json: { state: paired ? 'connected' : 'unpaired' } });
  });
  await page.goto(receiptOrigin);
  await page.getByRole('button', { name: 'Request pairing code' }).click();
  await expect(page.getByText(code)).toBeVisible();
  await expect(page.getByRole('textbox')).toHaveCount(0);
  await page.screenshot({ path: '.test-build/receipts-' + info.project.name + '.png' });
  paired = true;
  await page.getByRole('button', { name: 'Check connection' }).click();
  await expect(page.getByRole('link')).toHaveCount(0);
  await page.getByLabel('Batch JSON').fill(JSON.stringify(batch));
  await page.getByRole('button', { name: 'Submit for approval' }).click();
  await expect(page.getByText('1 submitted for review · 1 already pending')).toBeVisible();
  expect(actions).toEqual(['/status', '/pair', '/status', '/submit']);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
