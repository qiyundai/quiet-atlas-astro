import { test, expect } from '@playwright/test';
import { resources } from '../../shared/registry';

const checkedAt = '2026-12-20T19:21:43Z';
const overview = {
  schemaVersion: 1,
  checkedAt,
  resources: [
    { resourceId: 'kings-search', availability: 'reachable', latencyMs: 47 },
    { resourceId: 'darts-vs-squirts', availability: 'reachable', latencyMs: 115 },
    { resourceId: 'lacuna', availability: 'reachable', latencyMs: 19 },
    { resourceId: 'quiet-atlas', availability: 'reachable', latencyMs: 86 },
    { resourceId: 'nomadic-hearth', availability: 'unknown', latencyMs: null }
  ]
};

test('Overview keeps readings independent and clears failures on refresh', async ({ page }, info) => {
  let available = true;
  await page.route('**/api/overview', route => route.fulfill(available ? { json: overview } : { status: 503 }));
  await page.route('**/api/games/*/summary', route => {
    const resourceId = new URL(route.request().url()).pathname.split('/')[3];
    const readings = resourceId === 'kings-search'
      ? { totalUsers: 1623, activeCampaigns: 42, activeSlots: 78 }
      : { rooms: 12, humans: 35, roomAttempts: 23 };
    return route.fulfill(available ? { json: {
      schemaVersion: 1, resourceId, readiness: 'ready', collectedAt: checkedAt,
      metrics: Object.entries(readings).map(([key, value]) => ({ key, value, unit: 'count', source: 'fixture', window: 'current' }))
    }} : { status: 503 });
  });
  await page.goto('/');
  await expect(page.getByText('Local preview')).toBeVisible();
  await expect(page.getByText('Source ready')).toHaveCount(2);
  await expect(page.getByText('47 ms')).toBeVisible();
  const meters = page.locator('meter:visible');
  await expect(meters).toHaveCount(4);
  await expect(meters.first()).toHaveAttribute('max', '115');
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `.test-build/overview-${info.project.name}.png`, fullPage: true });
  available = false;
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(page.getByText('Unavailable', { exact: true })).toHaveCount(2);
  await expect(page.getByText('Not checked')).toHaveCount(4);
  await expect(page.locator('[data-key]')).toHaveText(Array(6).fill('—'));
  await expect(meters).toHaveCount(0);
});

for (const path of ['/', ...resources.map(resource => resource.path), '/activity/', '/infrastructure/']) {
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

test('Activity filters events and keeps successful sources when another fails', async ({ page }) => {
  const event = { occurredAt: checkedAt, outcome: 'succeeded', requestId: 'example-id', actorSubject: 'sample' };
  await page.route('**/api/**/audit?*', route => {
    const url = new URL(route.request().url());
    const kings = url.pathname.startsWith('/api/kings');
    const action = kings ? 'create_invite' : 'admission_pause';
    const failed = kings && url.searchParams.get('environment') === 'staging';
    return route.fulfill(failed ? { status: 503 } : { json: { ok: true, data: [{ ...event, action }] } });
  });
  await page.goto('/activity/');
  await expect(page.getByText('create invite')).toBeVisible();
  await page.getByRole('combobox', { name: 'Game' }).selectOption('darts-vs-squirts');
  await expect(page.getByText('create invite')).toHaveCount(0);
  await page.getByRole('combobox', { name: 'Environment' }).selectOption('staging');
  await expect(page.getByRole('alert')).toContainText('King’s Search');
  await page.getByText('Details').click();
  await expect(page.getByText('example-id')).toBeVisible();
});
