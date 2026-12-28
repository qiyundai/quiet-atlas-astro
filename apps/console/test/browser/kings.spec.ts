import { expect, test, type Page } from "@playwright/test";

const root = "/games/kings-search/";
const stats = {
  totalUsers: 86,
  totalCharacters: 143,
  activeSlots: 9,
  availableInvites: 3,
  activeCampaigns: 4,
  totalCampaigns: 20,
  completedCampaigns: 16,
  totalWins: 10,
};
const player = {
  id: "player-1",
  display_name: "Sample player",
  oauth_provider: "github",
  created_at: "2026-08-02T08:00:00Z",
  last_login: "2026-10-03T10:00:00Z",
};

function workspace(page: Page) {
  return page.locator(".kings-admin");
}

test("King’s Search distinguishes current, empty and failed measurements", async ({ page }) => {
  const game = workspace(page);
  let unavailable = false;
  await page.route("**/api/kings/stats?*", async route => {
    if (unavailable) {
      await route.fulfill({ status: 503, json: { ok: false, error: "Summary unavailable" } });
      return;
    }
    const staging = new URL(route.request().url()).searchParams.get("environment") === "staging";
    const data = staging ? { ...stats, completedCampaigns: 0, totalWins: 0 } : stats;
    await route.fulfill({ json: { ok: true, data } });
  });
  await page.route("**/api/kings/campaigns?*", route => route.fulfill({
    json: { ok: true, data: [{
      id: "campaign-1",
      status: "active",
      stage: 2,
      created_at: "2026-10-03T09:00:00Z",
      result: null,
    }] },
  }));

  await page.goto(root);
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(game.getByRole("link", { name: "campaign-1" })).toBeVisible();
  const active = game.getByRole("meter", { name: "Active campaigns" });
  const wins = game.getByRole("meter", { name: "Campaign win rate" });
  await expect(active).toHaveAttribute("value", "4");
  await expect(active).toHaveAttribute("max", "20");
  await expect(wins).toHaveAttribute("value", "10");
  await expect(wins).toHaveAttribute("max", "16");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await game.getByLabel("Environment").selectOption("staging");
  await expect(game.getByText("Changes affect staging")).toBeVisible();
  await expect(game.getByText("No completed campaigns yet")).toBeVisible();
  await expect(wins).toHaveCount(0);
  unavailable = true;
  await game.getByRole("button", { name: "Refresh" }).click();
  await expect(game.getByRole("alert")).toContainText("Summary unavailable");
  await expect(active).toHaveCount(0);
  await expect(game.getByRole("link", { name: "campaign-1" })).toBeVisible();
  unavailable = false;
  await game.getByRole("button", { name: "Try again" }).click();
  await expect(active).toBeVisible();
});

test("Player navigation keeps staging selected and cancel leaves the account intact", async ({ page }) => {
  const game = workspace(page);
  const mutations: string[] = [];
  await page.route("**/api/kings/**", async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() !== "GET") {
      mutations.push(request.method());
      await route.abort();
      return;
    }
    const staging = url.searchParams.get("environment") === "staging";
    const data = url.pathname.endsWith("/stats") ? stats
      : staging && url.pathname.endsWith("/users") ? [player]
      : staging && url.pathname.endsWith("/users/player-1") ? { user: player, characters: [] }
      : [];
    await route.fulfill({ json: { ok: true, data, total: 1 } });
  });

  await page.goto(root);
  await game.getByLabel("Environment").selectOption("staging");
  const players = game.getByRole("navigation").getByRole("link", { name: "Players" });
  await players.click();
  await expect(players).toHaveAttribute("aria-current", "page");
  await game.getByRole("link", { name: "Sample player" }).click();
  await expect(game.getByRole("heading", { level: 2 })).toHaveText("Sample player");
  await expect(game.getByLabel("Environment")).toHaveValue("staging");
  const remove = game.getByRole("button", { name: "Delete account" });
  await remove.click();
  const dialog = game.getByRole("dialog", { name: "Delete Sample player?" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await expect(remove).toBeFocused();
  expect(mutations).toEqual([]);
});

test("Activity preserves the page boundary and keeps request identifiers in details", async ({ page }) => {
  const game = workspace(page);
  await page.route("**/api/kings/stats?*", route => route.fulfill({ json: { ok: true, data: stats } }));
  await page.route("**/api/kings/campaigns?*", route => route.fulfill({ json: { ok: true, data: [] } }));
  await page.route("**/api/kings/audit?*", async route => {
    const query = new URL(route.request().url()).searchParams;
    const offset = Number(query.get("offset"));
    const limit = Number(query.get("limit"));
    const total = limit + 1;
    const data = Array.from({ length: Math.min(limit, total - offset) }, (_, index) => ({
      action: "invites_create",
      actorSubject: "fixture-owner",
      requestId: `event-${index + offset + 1}`,
      occurredAt: "2026-10-03T09:00:00Z",
      targetId: "",
      outcome: "succeeded",
    }));
    await route.fulfill({ json: { ok: true, data, total } });
  });
  await page.goto(root);
  await game.getByRole("navigation").getByRole("link", { name: "Activity" }).click();
  const next = game.getByRole("button", { name: "Next" });
  await expect(game.getByRole("button", { name: "Previous" })).toBeDisabled();
  const firstPageSize = await game.getByText("Details", { exact: true }).count();
  await next.click();
  await expect(next).toBeDisabled();
  await expect(game.getByText("fixture-owner")).toBeHidden();
  await game.getByText("Details", { exact: true }).click();
  await expect(game.getByText("fixture-owner")).toBeVisible();
  await expect(game.getByText(`event-${firstPageSize + 1}`)).toBeVisible();
});
