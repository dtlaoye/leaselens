import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test as base, chromium, expect } from "@playwright/test";
import type { BrowserContext, Page, Route, Worker } from "@playwright/test";
import { normalizeAddress, resolveBuilding } from "@leaselens/core";

/**
 * End-to-end tests against the real built extension (.output/chrome-mv3).
 * Listing pages are SYNTHETIC fixtures served at real listing URLs by Playwright routing,
 * so no live listing site is contacted. The research server is mocked the same way.
 */

const here = path.dirname(fileURLToPath(import.meta.url));
const EXT = path.resolve(here, "../.output/chrome-mv3");
const FIXTURES = path.resolve(here, "../../../packages/core/test/fixtures");
const SHOTS = path.resolve(here, "../test-results/screens");
const BACKEND = "http://localhost:8787";

const ZILLOW = "https://www.zillow.com/homedetails/400-E-Randolph-St-APT-1204-Chicago-IL-60601/2058840000_zpid/";
const REDFIN = "https://www.redfin.com/IL/Chicago/1555-N-Astor-St-60610/unit-12W/home/12345678";
const UNSUPPORTED = "https://listings.example-realty.test/unit/42";

const test = base.extend<{ context: BrowserContext; sw: Worker; extId: string }>({
  // eslint-disable-next-line no-empty-pattern
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext("", {
      channel: "chromium",
      headless: true,
      viewport: { width: 400, height: 900 },
      args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
    });
    await use(context);
    await context.close();
  },
  sw: async ({ context }, use) => {
    const sw = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
    await use(sw);
  },
  extId: async ({ sw }, use) => {
    await use(new URL(sw.url()).host);
  },
});

function fixture(name: string) {
  return readFileSync(path.join(FIXTURES, name), "utf8");
}

async function serveFixtures(context: BrowserContext) {
  await context.route("https://www.zillow.com/**", (r) => r.fulfill({ contentType: "text/html", body: fixture("zillow-condo-no-name.html") }));
  await context.route("https://www.redfin.com/**", (r) => r.fulfill({ contentType: "text/html", body: fixture("redfin-unit.html") }));
  await context.route("https://listings.example-realty.test/**", (r) => r.fulfill({ contentType: "text/html", body: fixture("generic-microdata.html") }));
  await context.route("https://photos.example.test/**", (r) => r.abort());
}

/** Canned research server built from the real core resolver, so the payloads match production shapes. */
async function mockBackend(page: Page, calls: string[]) {
  await page.route(`${BACKEND}/v1/**`, async (route: Route) => {
    const url = new URL(route.request().url());
    calls.push(url.pathname);
    const body = route.request().postDataJSON() as Record<string, unknown> | null;
    const json = (data: unknown) => route.fulfill({ contentType: "application/json", body: JSON.stringify(data) });
    switch (url.pathname) {
      case "/v1/health":
        return json({ ok: true, version: "test", providers: { census: { enabled: true, name: "US Census Geocoder" }, google_places: { enabled: true, name: "Google Maps" }, anthropic: { enabled: false, name: "Claude" } } });
      case "/v1/resolve": {
        const address = normalizeAddress(String(body?.["address"] ?? ""));
        const isRandolph = address.streetName === "RANDOLPH";
        const loc = isRandolph ? { lat: 41.8846, lng: -87.6166 } : { lat: 41.9105, lng: -87.6268 };
        const match = resolveBuilding({
          listingAddress: address,
          advertisedName: null,
          listingLocation: null,
          geocoded: { location: loc, standardized: normalizeAddress(address.display), providerName: "US Census Geocoder" },
          observations: isRandolph
            ? [
                { providerId: "chicago_footprints", source: "public_record", sourceName: "Chicago Building Footprints", externalId: "353511", name: "OUTER DRIVE EAST", altNames: [], addressText: "400 E RANDOLPH ST, CHICAGO, IL", rangeFrom: 400, rangeTo: 400, location: loc, types: [], attributes: { yearBuilt: 1963, units: 940, stories: null }, url: null },
                { providerId: "google_places", source: "business_listing", sourceName: "Google Maps", externalId: "ChIJ_test_outer_drive", name: "Outer Drive East", addressText: "400 E Randolph St, Chicago, IL 60601, USA", altNames: [], rangeFrom: null, rangeTo: null, location: loc, types: ["condominium_complex"], attributes: {}, url: null },
              ]
            : [],
        });
        return json({ match, notes: [] });
      }
      case "/v1/building":
        return json({
          facts: [],
          records: [
            { id: "v1", kind: "violation", category: "elevator", title: "Maintain Or Repair Elect Eleva", detail: "Car G", status: "OPEN", date: "2026-07-27T00:00:00.000", address: "400 E RANDOLPH ST", url: null, cost: null },
            { id: "v2", kind: "violation", category: "elevator", title: "Maintain Or Repair Elect Eleva", detail: "Car F", status: "OPEN", date: "2026-07-20T00:00:00.000", address: "400 E RANDOLPH ST", url: null, cost: null },
            { id: "c1", kind: "complaint_311", category: "heating_cooling", title: "No Air Conditioning", detail: null, status: "Completed", date: "2026-05-18T00:00:00.000", address: "400 E RANDOLPH ST", url: null, cost: null },
          ],
          recordsWindow: { from: "2021-12-11T00:00:00", to: "2026-12-11T00:00:00Z" },
          searchedAddresses: ["400 E Randolph St"],
          attributions: [{ providerId: "chicago_violations", providerName: "Chicago Building Violations", notice: "City disclaimer text", retrievedAt: "2026-12-11T00:00:00Z" }],
          notes: [],
          cityAdapter: "chicago",
        });
      case "/v1/reviews":
        return json({ sources: [{ providerId: "google_places", providerName: "Google Maps", subject: "building", subjectName: "Outer Drive East", rating: 4.1, ratingScale: 5, ratingCount: 87, url: "https://maps.google.com/?cid=1", summary: null, reviews: [{ id: "r1", rating: 4, text: "Test review text.", date: null, relativeDate: "a month ago", authorName: "Test Author", authorUrl: null, url: null }], attribution: { providerId: "google_places", providerName: "Google Maps", notice: "Google Maps", retrievedAt: "2026-12-11T00:00:00Z" }, analysisAllowed: false }], notes: [] });
      case "/v1/neighborhood":
        return json({ center: { lat: 41.88, lng: -87.61 }, radiusMeters: 1200, places: [{ name: "Test Market", category: "grocery", distanceMeters: 215, walkMinutes: 3, location: { lat: 41.88, lng: -87.61 }, detail: null }], counts: { grocery: 5 }, safety: null, attributions: [], notes: [] });
      default:
        return route.fulfill({ status: 404, body: "{}" });
    }
  });
}

async function setSettings(sw: Worker, settings: Record<string, unknown>) {
  await sw.evaluate(async (s) => {
    await chrome.storage.local.set({ settings: { backendUrl: "http://localhost:8787", theme: "light", demoMode: false, aiAnalysis: false, installId: "00000000-0000-4000-8000-000000000000", ...s } });
  }, settings);
}

async function tabIdFor(sw: Worker, urlPattern: string): Promise<number> {
  return sw.evaluate(async (pattern) => {
    const tabs = await chrome.tabs.query({ url: pattern });
    return tabs[0]!.id!;
  }, urlPattern);
}

test("extracts a Zillow condo, identifies the building and loads research", async ({ context, sw, extId }) => {
  await serveFixtures(context);
  await setSettings(sw, {});
  const listing = await context.newPage();
  await listing.goto(ZILLOW);
  const tabId = await tabIdFor(sw, "https://www.zillow.com/*");

  const panel = await context.newPage();
  const calls: string[] = [];
  await mockBackend(panel, calls);
  await panel.goto(`chrome-extension://${extId}/sidepanel.html?tab=${tabId}`);

  await expect(panel.getByText("400 E Randolph St", { exact: false }).first()).toBeVisible();
  await expect(panel.getByText("Unit 1204")).toBeVisible();
  await expect(panel.getByText("$2,150/mo")).toBeVisible();
  await expect(panel.getByRole("heading", { name: "Outer Drive East" })).toBeVisible();
  await expect(panel.getByText("High confidence", { exact: true })).toBeVisible();
  await expect(panel.getByText("Elevator violations on record (2)", { exact: true })).toBeVisible();
  await expect(panel.getByText("Questions for your tour")).toBeVisible();
  await expect(panel.getByText("4.1")).toBeVisible(); // Google rating loads for a high-confidence match

  // The unit number is never sent to the backend for building research.
  expect(calls).toEqual(expect.arrayContaining(["/v1/health", "/v1/resolve", "/v1/building", "/v1/reviews", "/v1/neighborhood"]));

  await panel.screenshot({ path: `${SHOTS}/overview-light.png`, fullPage: true });
  await panel.getByRole("navigation", { name: "Sections" }).getByRole("button", { name: "Building" }).click();
  await expect(panel.getByText("Building code violations")).toBeVisible();
  await expect(panel.getByText("Year built")).toBeVisible();
  await panel.screenshot({ path: `${SHOTS}/building-light.png`, fullPage: true });
  await panel.getByRole("navigation", { name: "Sections" }).getByRole("button", { name: "Reviews" }).click();
  await expect(panel.getByText("Test review text.")).toBeVisible();
  await panel.screenshot({ path: `${SHOTS}/reviews-light.png`, fullPage: true });

  // Navigate the listing tab to a different listing: no stale data may remain.
  await panel.getByRole("navigation", { name: "Sections" }).getByRole("button", { name: "Overview" }).click();
  await listing.goto(REDFIN);
  await expect(panel.getByText("1555 N Astor St", { exact: false }).first()).toBeVisible({ timeout: 15_000 });
  await expect(panel.getByText("Unit 12W")).toBeVisible();
  await expect(panel.getByText("Outer Drive East")).toHaveCount(0);
  await expect(panel.getByText("Randolph")).toHaveCount(0);
  await expect(panel.getByText("Building not named")).toBeVisible();
});

test("saves a property to the shortlist and shows it in Saved", async ({ context, sw, extId }) => {
  await serveFixtures(context);
  await setSettings(sw, {});
  const listing = await context.newPage();
  await listing.goto(ZILLOW);
  const tabId = await tabIdFor(sw, "https://www.zillow.com/*");
  const panel = await context.newPage();
  await mockBackend(panel, []);
  await panel.goto(`chrome-extension://${extId}/sidepanel.html?tab=${tabId}`);
  await expect(panel.getByRole("heading", { name: "Outer Drive East" })).toBeVisible();
  await panel.getByRole("button", { name: "Save to shortlist" }).click();
  await panel.getByRole("navigation", { name: "Sections" }).getByRole("button", { name: /Saved/ }).click();
  await expect(panel.getByRole("combobox", { name: "Status", exact: true })).toHaveValue("interested");
  await expect(panel.getByText("Outer Drive East")).toBeVisible();
  const stored = await sw.evaluate(async () => (await chrome.storage.local.get("saved"))["saved"] as unknown[]);
  expect(stored).toHaveLength(1);
});

test("unsupported site asks for permission and offers manual lookup (free mode)", async ({ context, sw, extId }) => {
  await serveFixtures(context);
  await setSettings(sw, { backendUrl: "" });
  const listing = await context.newPage();
  await listing.goto(UNSUPPORTED);
  // Without host permission the extension cannot see this tab's URL, so pick the newest tab.
  const tabId = await sw.evaluate(async () => Math.max(...(await chrome.tabs.query({})).map((t) => t.id ?? 0)));
  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${extId}/sidepanel.html?tab=${tabId}`);
  // Without a host permission, the page URL itself is hidden from the extension.
  await expect(panel.getByText(/Open LeaseLens on a listing|needs your permission/)).toBeVisible();
  await panel.getByLabel("Look up an address").fill("1830 W Cortland St Unit 2, Chicago, IL 60622");
  await panel.getByRole("button", { name: "Research this address" }).click();
  await expect(panel.getByText("1830 W Cortland St", { exact: false }).first()).toBeVisible();
  await expect(panel.getByText("Free mode", { exact: true })).toBeVisible();
  await expect(panel.getByText("Research further")).toBeVisible();
  await panel.screenshot({ path: `${SHOTS}/manual-free-mode.png`, fullPage: true });
});

test("demo mode is clearly labeled and works without a server (dark theme)", async ({ context, sw, extId }) => {
  await setSettings(sw, { demoMode: true, theme: "dark" });
  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${extId}/sidepanel.html`);
  await expect(panel.getByText("Demo mode is on", { exact: false })).toBeVisible();
  await expect(panel.getByText("Demo listing", { exact: true })).toBeVisible();
  await expect(panel.getByRole("heading", { name: "Sample Street Tower" })).toBeVisible();
  await panel.screenshot({ path: `${SHOTS}/demo-dark.png`, fullPage: true });
  await panel.getByRole("navigation", { name: "Sections" }).getByRole("button", { name: "Area" }).click();
  await expect(panel.getByText("Nearby essentials")).toBeVisible();
  await panel.screenshot({ path: `${SHOTS}/area-dark.png`, fullPage: true });
});
