import { test, expect } from '@playwright/test';
import { resources } from '../../shared/registry';

const checkedAt = '2026-12-20T19:21:43Z';
const wishlistMetrics = { confirmed: 248, pending: 6, last7Days: 69 };
const wishlistSummary = {
  schemaVersion: 1, resourceId: 'trashy-stryeet', readiness: 'ready', collectedAt: checkedAt,
  confirmed: wishlistMetrics.confirmed, pending: wishlistMetrics.pending,
  metrics: Object.entries(wishlistMetrics).map(([key, value]) => ({
    key, value, unit: 'count', source: 'fixture', window: key === 'last7Days' ? '7 days' : 'current'
  })),
  daily: [1, 3, 0, 5, 4, 1, 2, 4, 6, 1, 8, 1, 3, 5, 8, 19, 8, 6, 4, 3, 7, 16, 9, 5, 7, 11, 5, 4, 12, 19]
    .map((confirmed, i, days) => {
      const age = days.length - i - 1;
      const date = new Date(Date.parse(checkedAt) - age * 86_400_000).toISOString().slice(0, 10);
      return { date, confirmed, pending: age === 0 ? 4 : age === 1 ? 2 : 0 };
    })
};
const overview = {
  schemaVersion: 1,
  checkedAt,
  resources: [
    { resourceId: 'kings-search', availability: 'reachable', latencyMs: 47 },
    { resourceId: 'darts-vs-squirts', availability: 'unknown', latencyMs: null },
    { resourceId: 'lacuna', availability: 'reachable', latencyMs: 19 },
    { resourceId: 'quiet-atlas', availability: 'reachable', latencyMs: 86 },
    { resourceId: 'nomadic-hearth', availability: 'unknown', latencyMs: null }
  ]
};

test('Overview keeps readings independent and clears failures on refresh', async ({ page }, info) => {
  let available = true;
  await page.route('**/api/overview', route => route.fulfill(available ? { json: overview } : { status: 503 }));
  const dartsPaths: string[] = [];
  await page.route('**/api/games/darts-vs-squirts/**', route => {
    dartsPaths.push(new URL(route.request().url()).pathname);
    return route.fulfill(available ? { json: {
      schemaVersion: 1, checkedAt,
      components: { authentication: 'operational', lobbies: 'operational', p2p: 'operational' }
    }} : { status: 503 });
  });
  await page.route('**/api/games/kings-search/summary', route => {
    const resourceId = 'kings-search';
    const readings = { totalUsers: 1623, activeCampaigns: 42, activeSlots: 78 };
    return route.fulfill(available ? { json: {
      schemaVersion: 1, resourceId, readiness: 'ready', collectedAt: checkedAt,
      metrics: Object.entries(readings).map(([key, value]) => ({ key, value, unit: 'count', source: 'fixture', window: 'current' }))
    }} : { status: 503 });
  });
  await page.route('**/api/games/trashy-stryeet/summary', route =>
    route.fulfill(available ? { json: wishlistSummary } : { status: 503 }));
  await page.goto('/');
  await expect(page.getByText('Local preview')).toBeVisible();
  await expect(page.getByText('Source ready')).toHaveCount(2);
  const snapshot = page.locator('[data-snapshot="trashy-stryeet"]');
  await expect(snapshot.getByRole('link', { name: 'Trashy StrYEET' })).toHaveAttribute('href', '/games/trashy-stryeet/');
  await expect(snapshot.getByRole('link', { name: 'Website wishlist' })).toHaveAttribute('href', '/wishlists/?game=trashy-stryeet');
  for (const [key, value] of Object.entries(wishlistMetrics)) {
    await expect(snapshot.locator(`[data-key="${key}"]`)).toHaveText(String(value));
  }
  await expect(page.getByText('Operational', { exact: true })).toHaveCount(3);
  await expect(page.getByText('3 of 3 reachable')).toBeVisible();
  await expect(page.locator('.directory')).not.toContainText('Darts vs Squirts');
  await expect(page.getByText('47 ms')).toBeVisible();
  const meters = page.locator('meter:visible');
  await expect(meters).toHaveCount(3);
  await expect(meters.first()).toHaveAttribute('max', '86');
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `.test-build/overview-${info.project.name}.png`, fullPage: true });
  available = false;
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(page.getByText('Unavailable', { exact: true })).toHaveCount(2);
  await expect(page.getByText('Not checked')).toHaveCount(3);
  await expect(page.getByText('Unknown', { exact: true })).toHaveCount(3);
  expect(dartsPaths).toEqual(Array(2).fill('/api/games/darts-vs-squirts/eos'));
  await expect(page.locator('[data-key]')).toHaveText(Array(6).fill('—'));
  await expect(meters).toHaveCount(0);
});

test('Trashy StrYEET dashboard reads only counts until the owner opens subscribers', async ({ page }, info) => {
  let available = true;
  const contacts: string[] = [];
  await page.route('**/api/wishlists/**', route => {
    contacts.push(new URL(route.request().url()).pathname);
    return route.fulfill({ status: 503 });
  });
  await page.route('**/api/games/trashy-stryeet/summary', route =>
    route.fulfill(available ? { json: wishlistSummary } : { status: 503 }));
  await page.goto('/');
  await page.locator('[data-snapshot="trashy-stryeet"]').getByRole('link', { name: 'Trashy StrYEET' }).click();
  await expect(page).toHaveURL(/\/games\/trashy-stryeet\/$/);
  const metrics = { Confirmed: 248, Pending: 6, 'Last 7 days': 69, 'Last 30 days': 193 };
  for (const [label, value] of Object.entries(metrics)) {
    await expect(page.locator('.metric').filter({ hasText: new RegExp(`^${label}`) }).locator('strong')).toHaveText(String(value));
  }
  await expect(page.getByRole('heading', { name: 'Daily signups' })).toBeVisible();
  await expect(page.locator('.wishlist-chart svg g')).toHaveCount(30);
  await expect(page.getByRole('link', { name: 'View signup form' }))
    .toHaveAttribute('href', 'https://quietatlas.io/games/trashy-stryeet/#wishlist');
  const subscribers = page.getByRole('link', { name: 'View subscribers' });
  await expect(subscribers).toHaveAttribute('href', '/wishlists/?game=trashy-stryeet');
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: `.test-build/trashy-stryeet-${info.project.name}.png`, fullPage: true });

  available = false;
  const refresh = page.getByRole('button', { name: 'Refresh' });
  await refresh.click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.locator('.metric, .wishlist-chart')).toHaveCount(0);
  available = true;
  await refresh.click();
  await expect(page.locator('.wishlist-chart')).toBeVisible();
  expect(contacts).toEqual([]);
  await subscribers.click();
  await expect(page).toHaveURL(/\/wishlists\/\?game=trashy-stryeet$/);
  await expect(page.getByRole('combobox', { name: 'Game' })).toHaveValue('trashy-stryeet');
  await expect.poll(() => contacts).toEqual(['/api/wishlists/trashy-stryeet']);
});

for (const path of ['/', ...resources.map(resource => resource.path), '/wishlists/', '/expenses/', '/activity/', '/infrastructure/']) {
  test(`Heading, navigation and layout on ${path}`, async ({ page, isMobile }) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (/security policy/i.test(message.text())) errors.push(message.text());
    });
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(page.getByText('Local preview')).toBeVisible();
    await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
    await page.evaluate(() => document.fonts.ready);
    const menu = page.getByRole('button', { name: 'Menu' });
    if (isMobile) await menu.click();
    const navigation = page.getByRole('navigation', { name: 'Console', exact: true });
    await expect(navigation.locator('[aria-current=page]')).toHaveAttribute('href', path);
    await expect(navigation).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), path).toBe(true);
    if (isMobile) {
      await page.keyboard.press('Escape');
      await expect(navigation).toBeHidden();
      await expect(menu).toBeFocused();
    }
    expect(errors).toEqual([]);
  });
}

test('Lacuna shows capped storage, zero usage and failed reads accurately', async ({ page }) => {
  let available = true;
  await page.route('**/api/apps/lacuna', route => route.fulfill(available ? { json: {
    schemaVersion: 1, checkedAt, healthy: true, lastMaintenance: null,
    paidAccounts: 0, signInAttempts: 0, syncBytes: 2 ** 20, syncLimitBytes: 2 ** 21,
    budgetMicros: 0, budgetLimitMicros: 1_000_000
  }} : { status: 503 }));
  await page.goto('/apps/lacuna/');
  await expect(page.getByText('50% used', { exact: true })).toBeVisible();
  await expect(page.getByText('0% used', { exact: true })).toBeVisible();
  available = false;
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.locator('meter')).toHaveCount(0);
});

test('Activity reads only active audit sources and supports staging', async ({ page }) => {
  const event = { occurredAt: checkedAt, outcome: 'succeeded', requestId: 'example-id', actorSubject: 'sample' };
  const paths: string[] = [];
  await page.route('**/api/**/audit?*', route => {
    const url = new URL(route.request().url());
    paths.push(url.pathname);
    const action = 'create_invite';
    const failed = url.searchParams.get('environment') === 'staging';
    return route.fulfill(failed ? { status: 503 } : { json: { ok: true, data: [{ ...event, action }] } });
  });
  await page.goto('/activity/');
  await expect(page.getByText('create invite')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Game' })).toHaveCount(0);
  await page.getByText('Details').click();
  await expect(page.getByText('example-id')).toBeVisible();
  await page.getByRole('combobox', { name: 'Environment' }).selectOption('staging');
  await expect(page.getByRole('alert')).toContainText('King’s Search');
  await expect(page.getByText('create invite')).toHaveCount(0);
  expect(paths).toEqual(['/api/kings/audit', '/api/kings/audit']);
});
