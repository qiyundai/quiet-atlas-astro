import { expect, test } from "@playwright/test";

const path = "/games/darts-vs-squirts/";
const api = "**/api/games/darts-vs-squirts/";
const now = "2026-10-14T11:00:00Z";
const alpha = {
  since: "2026-10-08",
  counts: [
    { mode: "solo", event: "start", n: 12 },
    { mode: "online", event: "start", n: 4 },
    { mode: "solo", event: "finish", n: 9 },
  ],
  notes: [
    {
      day: "2026-10-13",
      build: "0.1.0-dev.5",
      mode: "solo",
      rating: 4,
      topic: "controls",
      message: "The new throw feels good.",
    },
  ],
};


const epic = {
  schemaVersion: 1,
  checkedAt: now,
  components: {
    authentication: "operational",
    lobbies: "degraded_performance",
    p2p: "under_maintenance",
  },
};

test("Darts keeps opt-in counts, feedback and Epic platform status independent", async ({ page }, info) => {
  const calls: string[] = [];
  let reportsAvailable = true;
  let epicAvailable = true;
  await page.route(api + "**", (route) => {
    const request = route.request();
    const endpoint = new URL(request.url()).pathname.split("/").pop();
    calls.push(request.method() + " " + endpoint);
    if (endpoint === "alpha" && reportsAvailable) return route.fulfill({ json: alpha });
    if (endpoint === "eos" && epicAvailable) return route.fulfill({ json: epic });
    return route.fulfill({ status: 503 });
  });
  await page.goto(path);
  const platform = page.getByRole("region", { name: "Epic Online Services" });
  await expect(platform.getByText(/Platform-wide/)).toBeVisible();
  await expect(platform.locator("[data-service]")).toHaveText(["Operational", "Degraded", "Maintenance"]);
  await expect(page.getByRole("link", { name: /Epic Developer Portal/ })).toHaveAttribute(
    "href", "https://dev.epicgames.com/portal/",
  );
  await expect(page.getByText(/Legacy signaling|Pause admission|TURN traffic/i)).toHaveCount(0);
  const report = page.getByRole("region", { name: "Alpha playtests" });
  await expect(report.getByText(alpha.notes[0].message)).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `.test-build/darts-${info.project.name}.png`, fullPage: true });
  const solo = report.getByRole("meter", { name: "Solo" });
  await expect(solo).toHaveAttribute("value", "12");
  await expect(report.getByRole("meter", { name: "Online" })).toHaveAttribute("max", "12");
  await report.getByLabel("Play count event").selectOption("finish");
  await expect(solo).toHaveAttribute("value", "9");
  await expect(report.getByRole("meter")).toHaveCount(1);
  await report.getByText("All play counts").click();
  await expect(report.getByRole("table")).toContainText("Rounds started");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  epicAvailable = false;
  const refresh = platform.getByRole("button", { name: "Refresh Epic status" });
  await refresh.click();
  await expect(platform.getByText(/Epic status unavailable/)).toBeVisible();
  await expect(platform.locator("[data-service]")).toHaveText(Array(3).fill("Unknown"));
  await expect(solo).toHaveAttribute("value", "9");
  await expect(report.getByText(alpha.notes[0].message)).toBeVisible();
  epicAvailable = true;
  await refresh.click();
  await expect(platform.getByText("Operational")).toBeVisible();

  reportsAvailable = false;
  await report.getByRole("button", { name: "Refresh report" }).click();
  await expect(report.getByText(/alpha report is unavailable/)).toBeVisible();
  await expect(report.getByText(alpha.notes[0].message)).toHaveCount(0);
  await expect(platform.getByText("Operational")).toBeVisible();
  expect(calls.sort()).toEqual(["GET alpha", "GET alpha", "GET eos", "GET eos", "GET eos"]);
});

test("Darts distinguishes QA feedback and absent opt-in reports", async ({ page }) => {
  const qa = { ...alpha.notes[0], build: "0.0.0-dev.0", message: "[QA only] Synthetic check" };
  await page.route(api + "alpha", (route) =>
    route.fulfill({ json: { since: alpha.since, counts: [], notes: [qa, alpha.notes[0]] } }),
  );
  await page.goto(path);
  await expect(page.getByText("QA check")).toHaveCount(1);
  await expect(page.getByText("Great", { exact: true })).toHaveCount(1);
  await expect(page.getByText(/No play counts received/)).toBeVisible();
  await expect(page.getByRole("meter")).toHaveCount(0);
  await page.getByText("How counts work").click();
  await expect(page.getByText(/Share play counts/)).toBeVisible();
});
