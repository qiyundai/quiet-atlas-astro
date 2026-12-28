import { expect, test } from '@playwright/test';

const day = (ago: number) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);
const report = (days: number) => ({
  schemaVersion: 1, resourceId: 'bullet-well', days, since: day(days - 1), checkedAt: new Date().toISOString(),
  daily: Array.from({ length: Math.min(days, 12) }, (_, i) => ({ day: day(i), players: 20 + i, runs: 90 + i * 9 })),
  counts: {
    open: 306, new: 84, 'run:endless': 1500, 'run:daily': 174, 'score:0': 300, 'score:25': 900, 'score:400': 12,
    'biome:0': 700, 'biome:5': 40, 'end:bullet': 1100, 'end:fall': 400, 'controls:two-fixed': 800, 'shop:view': 60, 'shop:buy': 9, 'shop:bought': 4
  },
  platforms: [{ name: 'android', players: 200 }, { name: 'windows-demo', players: 106 }],
  builds: [{ name: '1.0.0', players: 306 }],
  cohorts: [{ back: 1, players: 80, returned: 32 }, { back: 7, players: 60, returned: 9 }, { back: 30, players: 0, returned: 0 }]
});

test('Bullet Well shows counts, changes window and clears on failure', async ({ page }, info) => {
  let available = true;
  const windows: string[] = [];
  await page.route('**/api/games/bullet-well?*', route => {
    const days = new URL(route.request().url()).searchParams.get('days')!;
    windows.push(days);
    return route.fulfill(available ? { json: report(Number(days)) } : { status: 503 });
  });
  await page.goto('/games/bullet-well/');
  await expect(page.getByText('32 of 80 players')).toBeVisible();
  await expect(page.locator('.metric', { hasText: 'Next day' })).toContainText('40%');
  await expect(page.locator('.metric', { hasText: 'Day 30' })).toContainText('Unavailable');
  await expect(page.locator('.metric', { hasText: /^Runs1/ })).toContainText('1,674');
  await expect(page.getByRole('meter', { name: 'Molten Throat' })).toHaveAttribute('value', '40');
  await expect(page.getByText('Windows demo')).toBeVisible();
  await expect(page.locator('.day-bars rect')).toHaveCount(30);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `.test-build/bullet-well-${info.project.name}.png`, fullPage: true });
  await page.getByRole('combobox', { name: 'Window' }).selectOption('7');
  await expect(page.locator('.day-bars rect')).toHaveCount(7);
  available = false;
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.locator('meter')).toHaveCount(0);
  expect(windows).toEqual(['30', '7', '7']);
});

test('Bullet Well says when nothing has arrived', async ({ page }) => {
  await page.route('**/api/games/bullet-well?*', route => route.fulfill({ json: {
    ...report(30), daily: [], counts: {}, platforms: [], builds: [], cohorts: [1, 7, 30].map(back => ({ back, players: 0, returned: 0 }))
  } }));
  await page.goto('/games/bullet-well/');
  await expect(page.getByText('No play counts received in this window.')).toBeVisible();
  await expect(page.getByText('No reports in this window.')).toHaveCount(8);
});
