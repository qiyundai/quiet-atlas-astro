import { expect, test, type Page } from '@playwright/test';
import { connectionSeconds, pairingMinutes, receiptOrigin, type Connection } from '../../shared/connections';

const now = Math.floor(Date.now() / 1000);
const code = now + '-0123456789abcdef0123456789abcdef';
const id = '94259a4c-61a6-42e9-b999-264252d2b9bc';
const expires = now + connectionSeconds;

async function setup(page: Page, expired = false) {
  const writes: unknown[] = [];
  let connections: Connection[] = [];
  await page.route('**/api/expenses', route => route.fulfill({ json: {
    schemaVersion: 1, syncedAt: new Date().toISOString(), expenses: [], reconciliation: []
  } }));
  await page.route('**/api/expenses/proposals', route => route.fulfill({ json: { pending: [] } }));
  await page.route('**/api/expenses/connections', route => {
    const request = route.request();
    if (request.method() === 'GET') return route.fulfill({ json: { connections } });
    expect(request.method()).toBe('POST');
    expect(request.headers()['idempotency-key']).toBeTruthy();
    const body = request.postDataJSON();
    writes.push(body);
    if (expired) return route.fulfill({ status: 409, json: { error: 'pairing_conflict' } });
    connections = body.action === 'connect' ? [{ id, name: body.name, expires }] : [];
    return route.fulfill({ json: { ok: true } });
  });
  return writes;
}

test('A pairing link needs owner confirmation and access can be revoked independently', async ({ page }, info) => {
  const writes = await setup(page);
  await page.goto('/expenses/#connect=' + code);
  const dialog = page.getByRole('dialog', { name: 'Dot access' });
  await expect(dialog.getByText('No paired browsers.')).toBeVisible();
  await expect(dialog.getByLabel('Connection name')).toHaveValue('Cel');
  await expect(dialog.getByLabel('Pairing code')).toHaveValue(code);
  await expect(dialog.getByRole('link')).toHaveAttribute('href', receiptOrigin);
  await expect(dialog).toContainText(pairingMinutes + ' minutes');
  await expect(dialog).toContainText('can’t read the ledger or approve changes');
  expect(writes).toHaveLength(0);
  await page.evaluate(() => document.fonts.ready);
  expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
  await page.screenshot({ path: `.test-build/connections-${info.project.name}.png` });
  const pair = dialog.getByRole('button', { name: 'Pair browser' });
  await pair.click();
  const confirm = page.getByRole('dialog', { name: 'Pair Cel for submissions?' });
  await expect(confirm).toContainText('89abcdef');
  await confirm.getByRole('button', { name: 'Cancel' }).click();
  expect(writes).toHaveLength(0);
  await pair.click();
  await confirm.getByRole('button', { name: 'Confirm pairing' }).click();
  await expect(dialog.getByText(/^Expires /).locator('time')).toHaveAttribute('datetime', new Date(expires * 1000).toISOString());
  expect(writes).toEqual([{ action: 'connect', code, name: 'Cel' }]);
  await expect(dialog.getByLabel('Pairing code')).toHaveValue('');
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(page).toHaveURL(/#approvals$/);
  await page.getByRole('button', { name: 'Dot access' }).click();
  await dialog.getByRole('button', { name: 'Revoke access for Cel' }).click();
  expect(writes).toHaveLength(1);
  await page.getByRole('dialog', { name: 'Revoke access for Cel?' }).getByRole('button', { name: 'Revoke access' }).click();
  await expect(dialog.getByText('No paired browsers.')).toBeVisible();
  await expect(dialog.getByRole('status')).toContainText('Access revoked for Cel.');
  expect(writes[1]).toEqual({ action: 'revoke', id });
});

test('Pasted codes and names are validated and expired pairing preserves inputs', async ({ page }) => {
  const writes = await setup(page, true);
  await page.goto('/expenses/#approvals');
  await page.getByRole('button', { name: 'Dot access' }).click();
  const dialog = page.getByRole('dialog', { name: 'Dot access' });
  const pair = dialog.getByRole('button', { name: 'Pair browser' });
  const field = dialog.getByLabel('Pairing code');
  await field.fill('incomplete');
  await expect(pair).toBeDisabled();
  await field.fill(' ' + code + ' ');
  await dialog.getByLabel('Connection name').fill('??');
  await expect(pair).toBeDisabled();
  await dialog.getByLabel('Connection name').fill('Weekly receipts');
  await pair.click();
  expect(writes).toHaveLength(0);
  await page.getByRole('button', { name: 'Confirm pairing' }).click();
  await expect(page.getByRole('alert')).toContainText('expired');
  await page.keyboard.press('Escape');
  await expect(field).toHaveValue(code);
  await expect(dialog.getByText('No paired browsers.')).toBeVisible();
  expect(writes).toEqual([{ action: 'connect', code, name: 'Weekly receipts' }]);
});
