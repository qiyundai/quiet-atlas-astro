import { expect, test } from '@playwright/test';
import { wishlistDays, wishlistGames, wishlistPageSize, type WishlistReport } from '../../shared/wishlists';

const game = wishlistGames[0];
const endpoint = `**/api/wishlists/${game.id}?*`;
const collectedAt = '2026-12-30T20:00:00Z';
const time = (daysAgo: number, hour: number) =>
  new Date(Date.UTC(2026, 11, 30 - daysAgo, hour)).toISOString();
const pendingEmail = `${'a'.repeat(60)}@example.com`;
const subscribers: WishlistReport['subscribers'] = Array.from({ length: wishlistPageSize + 1 }, (_, i) => {
  const age = Math.floor(i / 3) + Math.floor(i / 5);
  return {
    email: i ? `player${i}@example.com` : pendingEmail,
    status: i ? 'confirmed' : 'pending',
    requestedAt: time(age, 16 - i % 3),
    confirmedAt: i ? time(age, 17) : null,
    demoSentAt: i > 1 ? time(0, 18) : null,
    releaseSentAt: null
  };
});

function report(status = 'all', page = 1, rows = subscribers): WishlistReport {
  const confirmed = rows.filter(row => row.status === 'confirmed').length;
  const filtered = rows.filter(row => status === 'all' || row.status === status);
  const daily = Array.from({ length: wishlistDays }, (_, i) => {
    const date = time(wishlistDays - 1 - i, 0).slice(0, 10);
    const signups = rows.filter(row => row.requestedAt.startsWith(date));
    const confirmed = signups.filter(row => row.status === 'confirmed').length;
    return { date, confirmed, pending: signups.length - confirmed };
  });
  return {
    schemaVersion: 1, resourceId: game.id, collectedAt, daily, confirmed, pending: rows.length - confirmed,
    page, total: filtered.length, subscribers: filtered.slice((page - 1) * wishlistPageSize, page * wishlistPageSize)
  };
}

test('An unknown wishlist game never falls back to another subscriber list', async ({ page }) => {
  const contacts: string[] = [];
  await page.route('**/api/wishlists/**', route => {
    contacts.push(new URL(route.request().url()).pathname);
    return route.fulfill({ json: report() });
  });
  await page.goto('/wishlists/?game=invalid');
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByRole('table', { name: 'Subscribers' })).toHaveCount(0);
  expect(contacts).toEqual([]);
});

test('Wishlists page through signups and reset to the first page on status change', async ({ page }, info) => {
  let available = true;
  await page.route(endpoint, route => {
    const params = new URL(route.request().url()).searchParams;
    const json = report(params.get('status') ?? 'all', Number(params.get('page') ?? 1));
    return route.fulfill(available ? { json } : { status: 503 });
  });
  await page.goto('/wishlists/');
  await expect(page.getByRole('combobox', { name: 'Game' })).toHaveValue(game.id);
  const status = page.getByRole('combobox', { name: 'Status' });
  const table = page.getByRole('table', { name: 'Subscribers' });
  const confirmed = page.locator('.metric', { hasText: /^Confirmed/ }).locator('strong');
  await expect(confirmed).toHaveText(String(wishlistPageSize));
  await expect(page.locator('.metric', { hasText: /^Pending/ }).locator('strong')).toHaveText('1');
  await expect(table.getByRole('row').filter({ hasText: pendingEmail })).toContainText('Ineligible');
  await expect(table.getByRole('row').filter({ hasText: 'player1@example.com' })).toContainText('Not sent');
  await expect(table.getByRole('row').filter({ hasText: 'player2@example.com' })).toContainText('Sent');
  await page.getByText('Daily counts', { exact: true }).click();
  await expect(page.getByRole('region', { name: 'Daily signup counts' }).locator('tbody tr')).toHaveCount(wishlistDays);
  await page.getByText('Daily counts', { exact: true }).click();
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: `.test-build/wishlists-${info.project.name}.png`, fullPage: true });

  const next = page.getByRole('button', { name: 'Next' });
  const last = `player${wishlistPageSize}@example.com`;
  await expect(table).not.toContainText(last);
  await next.focus();
  await page.keyboard.press('Enter');
  await expect(table).toContainText(last);
  await expect(next).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Previous' })).toBeEnabled();
  await status.selectOption('pending');
  await expect(table).toContainText(pendingEmail);
  await expect(table).not.toContainText(last);
  await expect(confirmed).toHaveText(String(wishlistPageSize));
  await page.screenshot({ path: `.test-build/wishlists-pending-${info.project.name}.png`, fullPage: true });
  await status.selectOption('confirmed');
  await expect(table).toContainText(last);
  await expect(table).not.toContainText(pendingEmail);

  available = false;
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByText(last)).toHaveCount(0);
  await expect(page.locator('.metric')).toHaveCount(0);
});

test('Wishlists reject another game’s report and show genuine zero counts after retry', async ({ page }, info) => {
  let mismatched = true;
  await page.route(endpoint, route => route.fulfill({
    json: mismatched ? { ...report(), resourceId: 'other-game' } : report('all', 1, [])
  }));
  await page.goto('/wishlists/');
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByText(pendingEmail)).toHaveCount(0);
  await expect(page.getByText('No signups yet.')).toHaveCount(0);
  mismatched = false;
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(page.getByText('No signups yet.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'View signup form' })).toHaveAttribute('href', `https://quietatlas.io/games/${game.id}/#wishlist`);
  await expect(page.locator('.metric', { hasText: /^Confirmed/ }).locator('strong')).toHaveText('0');
  await expect(page.locator('.metric', { hasText: /^Pending/ }).locator('strong')).toHaveText('0');
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `.test-build/wishlists-empty-${info.project.name}.png`, fullPage: true });
});
