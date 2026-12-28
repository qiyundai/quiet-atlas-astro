import { expect, test } from '@playwright/test';

test.use({ locale: 'en-US' });

const collectedAt = '2026-12-17T12:30:00Z';
const commit = 'a'.repeat(40);
const website = {
  schemaVersion: 1,
  resourceId: 'quiet-atlas',
  queriedAt: collectedAt,
  publication: { available: true, builtAt: collectedAt, commit },
};
const infrastructure = {
  schemaVersion: 1,
  available: true,
  collectedAt,
  monthStart: '2026-12-01',
  monthlyBudgetUsd: 25,
  cost: { observed_estimate_usd: 15, projected_usd: null, note: 'Estimate only.' },
  workers: [
    { resourceId: 'kings-search', service: 'test-game', requests: 5, errors: null, cpuTimeUs: 1277 },
    { resourceId: 'quiet-atlas', service: 'test-site', requests: 20, errors: 0, cpuTimeUs: 0 },
  ],
  durableObjects: null,
  turn: { account_egress_gb: 0 },
};

test('Website shows only complete rating distributions and keeps build details when analytics fails', async ({ page }) => {
  await page.route('**/api/sites/quiet-atlas?*', route => {
    const hours = new URL(route.request().url()).searchParams.get('hours');
    const reports: Record<string, object> = {
      '168': {
        available: true, pageViews: 120, visits: 31,
        metrics: [
          { key: 'lcp', samples: 10, good: 7, needsImprovement: 2, poor: 1 },
          { key: 'inp', samples: 4, good: null, needsImprovement: 1, poor: 0 },
          { key: 'cls', samples: null, good: null, needsImprovement: null, poor: null },
        ],
      },
      '24': { available: true, pageViews: 0, visits: 0, metrics: [] },
      '720': { available: false, pageViews: null, visits: null, metrics: [] },
    };
    if (!hours || !reports[hours]) return route.fulfill({ status: 400 });
    return route.fulfill({ json: { ...website, ...reports[hours] } });
  });
  await page.goto('/sites/quiet-atlas/');
  const analytics = page.getByRole('region', { name: 'Website analytics' });
  await expect(analytics.getByText('70% good')).toBeVisible();
  await expect(analytics.getByText('Needs improvement 2')).toBeVisible();
  await expect(analytics.getByText('Good Unavailable')).toBeVisible();
  await expect(analytics.getByText('Measurements unavailable')).toBeVisible();
  await expect(analytics.locator('.rating-bar')).toHaveCount(1);
  await expect(analytics.locator('.rating-bar rect')).toHaveCount(3);
  const period = analytics.getByRole('combobox', { name: 'Window' });
  await period.selectOption('24');
  await expect(analytics.getByText('No browser reports in this window.')).toBeVisible();
  await expect(analytics.locator('.rating-bar')).toHaveCount(0);
  await period.selectOption('720');
  await expect(analytics.getByText('Cloudflare Web Analytics is unavailable for this window.')).toBeVisible();
  await expect(analytics.getByText('Page views')).toHaveCount(0);
  await expect(analytics.getByRole('link', { name: commit.slice(0, 12) }))
    .toHaveAttribute('href', `https://github.com/qiyundai/quiet-atlas-astro/commit/${commit}`);
});

test('Infrastructure compares Workers, distinguishes missing data and reports over-budget use', async ({ page }) => {
  let report: object = infrastructure;
  await page.route('**/api/infrastructure', route => route.fulfill({ json: report }));
  await page.goto('/infrastructure/');
  const usage = page.getByRole('region', { name: 'Account usage' });
  await expect(usage.getByText('60% used')).toBeVisible();
  const rows = usage.getByRole('table').getByRole('row');
  await expect(rows.nth(1)).toContainText('test-site');
  const game = rows.filter({ hasText: 'test-game' });
  await expect(game.getByRole('cell', { name: '1.277' })).toBeVisible();
  await expect(game.locator('meter')).toHaveAttribute('max', '20');
  await expect(game.locator('meter')).toHaveAttribute('value', '5');
  await expect(usage.locator('dd')).toHaveText(['0']);
  await expect(usage.getByText(/Attributed to Darts/)).toHaveCount(0);
  const refresh = usage.getByRole('button', { name: 'Refresh' });
  report = { ...infrastructure, cost: { ...infrastructure.cost, observed_estimate_usd: 35 } };
  await refresh.click();
  await expect(usage.getByText('140% used')).toBeVisible();
  report = { schemaVersion: 1, available: false, error: 'analytics_not_configured' };
  await refresh.click();
  await expect(usage.getByText('Worker metrics unavailable.')).toBeVisible();
  await expect(usage.locator('meter')).toHaveCount(0);
  await expect(usage.getByRole('table')).toHaveCount(0);
  await expect(usage).not.toContainText('Invalid Date');
  await expect(usage).not.toContainText('$0');
});
