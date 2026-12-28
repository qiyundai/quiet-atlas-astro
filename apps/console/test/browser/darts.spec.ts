import { expect, test } from "@playwright/test";
import type { Snapshot } from "../../src/modules/darts/ConnectionReport";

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

function snapshot(params: URLSearchParams): Snapshot {
  const environment = params.get("environment") ?? "production";
  const staging = environment === "staging";
  return {
    schemaVersion: 1,
    resourceId: "darts-vs-squirts",
    environment,
    collectedAt: now,
    options: {
      environment,
      hours: Number(params.get("hours")),
      build: params.get("build") ?? "",
      filters: {},
    },
    occupancy: staging
      ? null
      : { rooms: 3, humans: 8, observedAt: now, lastReportAt: now, leaseSeconds: 150 },
    budgets: {
      rooms: 7,
      max_rooms: 120,
      credentials: 11,
      max_credentials: 500,
      paused: staging,
      updated_at: Date.parse(now),
    },
    analytics: {
      queried_at: Date.parse(now),
      sample_rows: 0,
      truncated: false,
      reliability: { attempts: 7, failures: 0, p95_ms: null },
      timeline: [
        { time: "10:30", count: 1, operation: "join", outcome: "ok" },
        { time: "10:00", count: 4, operation: "join", outcome: "ok" },
        { time: "10:30", count: 2, operation: "create", outcome: "ok" },
      ],
      outcomes: [],
      metrics: {},
    },
    pollAt: now,
    pollFresh: false,
    cost: null,
    turn: null,
    notifications: { configured: false, deliveryFailed: false },
    alerts: [],
    errors: [],
  };
}

test("Alpha report compares reported counts and clears stale feedback after a failed refresh", async ({
  page,
}) => {
  let available = true;
  await page.route(api + "alpha", (route) =>
    route.fulfill(available ? { json: alpha } : { status: 503 }),
  );
  await page.route(api + "monitoring?*", (route) => route.fulfill({ status: 503 }));
  await page.goto(path);
  const report = page.getByRole("region", { name: "Alpha playtests" });
  await expect(report.getByText(alpha.notes[0].message)).toBeVisible();
  const solo = report.getByRole("meter", { name: "Solo" });
  await expect(solo).toHaveAttribute("value", "12");
  await expect(report.getByRole("meter", { name: "Online" })).toHaveAttribute("max", "12");
  await report.getByLabel("Play count event").selectOption("finish");
  await expect(solo).toHaveAttribute("value", "9");
  await expect(report.getByRole("meter")).toHaveCount(1);
  await report.getByText("All play counts").click();
  await expect(report.getByRole("table")).toContainText("Rounds started");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  available = false;
  await report.getByRole("button", { name: "Refresh report" }).click();
  await expect(report.getByText(/alpha report is unavailable/)).toBeVisible();
  await expect(report.getByText(alpha.notes[0].message)).toHaveCount(0);
});

test("Monitoring scopes filters and confirmation to the selected environment, cancel sends no action", async ({
  page,
}) => {
  const changes: string[] = [];
  let query = new URLSearchParams();
  await page.route(api + "**", async (route) => {
    const request = route.request();
    if (request.method() !== "GET") {
      changes.push(request.method());
      await route.abort();
      return;
    }
    const url = new URL(request.url());
    if (url.pathname.endsWith("/monitoring")) {
      query = url.searchParams;
      await route.fulfill({ json: snapshot(query) });
    } else {
      await route.fulfill({
        json: url.pathname.endsWith("/alpha") ? alpha : { ok: true, data: [] },
      });
    }
  });
  await page.goto(path);
  const monitor = page.getByRole("region", { name: "Connection monitoring" });
  await expect(monitor.getByText("Stale data")).toBeVisible();
  await expect(monitor.getByRole("meter", { name: /Room attempts/ })).toHaveAttribute("value", "7");
  await expect(monitor.getByText("Peak 4")).toBeVisible();
  await monitor.getByText("Interval counts").click();
  const intervals = monitor.getByRole("table", { name: /UTC interval/ });
  await expect(intervals.getByRole("cell")).toHaveText(["4", "3"]);
  await monitor.getByLabel("Environment").selectOption("staging");
  await expect(monitor.getByText("New rooms open")).toHaveCount(0);
  await monitor.getByRole("combobox", { name: "Window", exact: true }).selectOption("168");
  await monitor.getByLabel("Build", { exact: true }).fill("0.1.0-dev.5");
  await monitor.getByText("Gameplay filters").click();
  await monitor.getByRole("combobox", { name: /^route$/i }).selectOption("relay");
  await monitor.getByRole("button", { name: "Apply filters" }).click();
  const resume = monitor.getByRole("button", { name: "Resume new rooms" });
  await expect(resume).toBeVisible();
  expect(Object.fromEntries(query)).toEqual({
    environment: "staging",
    hours: "168",
    build: "0.1.0-dev.5",
    route: "relay",
  });
  await expect(monitor.locator(".metric").filter({ hasText: "Observed rooms" })).toContainText(
    "Unavailable",
  );
  await resume.click();
  const dialog = monitor.getByRole("dialog", { name: "Resume new rooms in staging?" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await expect(resume).toBeFocused();
  expect(changes).toEqual([]);
});
