import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, expect, test } from "@playwright/test";

/**
 * OPT-IN live integration test: real extension + real local research server (pnpm dev:server)
 * + live public APIs (Census geocoder, City of Chicago). The listing page itself is still the
 * synthetic Zillow fixture served by Playwright routing.
 *   LEASELENS_LIVE=1 pnpm --filter @leaselens/extension exec playwright test e2e/live.spec.ts
 */
test.skip(!process.env["LEASELENS_LIVE"], "Set LEASELENS_LIVE=1 with the research server running on :8787");

const here = path.dirname(fileURLToPath(import.meta.url));
const EXT = path.resolve(here, "../.output/chrome-mv3");
const FIXTURE = readFileSync(path.resolve(here, "../../../packages/core/test/fixtures/zillow-condo-no-name.html"), "utf8");

test("live: Chicago condo resolves to a named building with City records", async () => {
  test.setTimeout(120_000);
  const context = await chromium.launchPersistentContext("", { channel: "chromium", headless: true, viewport: { width: 400, height: 900 }, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  const sw = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  const extId = new URL(sw.url()).host;
  await context.route("https://www.zillow.com/**", (r) => r.fulfill({ contentType: "text/html", body: FIXTURE }));
  await context.route("https://photos.example.test/**", (r) => r.abort());
  await sw.evaluate(() => chrome.storage.local.set({ settings: { backendUrl: "http://localhost:8787", theme: "light", demoMode: false, aiAnalysis: false, installId: "11111111-1111-4111-8111-111111111111" } }));
  const listing = await context.newPage();
  await listing.goto("https://www.zillow.com/homedetails/400-E-Randolph-St-APT-1204-Chicago-IL-60601/2058840000_zpid/");
  const tabId = await sw.evaluate(async () => (await chrome.tabs.query({ url: "https://www.zillow.com/*" }))[0]!.id!);
  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${extId}/sidepanel.html?tab=${tabId}`);
  await expect(panel.getByRole("heading", { name: "Outer Drive East" })).toBeVisible({ timeout: 60_000 });
  await expect(panel.getByText("Violations (5 yr)")).toBeVisible({ timeout: 90_000 });
  await panel.screenshot({ path: path.resolve(here, "../test-results/screens/live-overview.png") });
  await panel.getByRole("navigation", { name: "Sections" }).getByRole("button", { name: "Building" }).click();
  await expect(panel.getByText("Year built")).toBeVisible();
  await panel.screenshot({ path: path.resolve(here, "../test-results/screens/live-building.png") });
  await context.close();
});
