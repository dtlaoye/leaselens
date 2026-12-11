import { analyzeThemesKeyword, manualListing, normalizeAddress, resolveBuilding } from "@leaselens/core";
import type { ExtractedListing, PublicRecord } from "@leaselens/core";
import type { ResearchApi } from "./api";

/**
 * DEMO MODE ONLY. Everything here is fabricated for a fictional building at a fictional
 * address so the interface can be explored without API keys. The UI labels all of it as demo data.
 * It is never used unless the user turns on Demo mode in Settings.
 */

export const DEMO_ADDRESS = "100 W Sample St APT 1204, Chicago, IL 60600";
const LOC = { lat: 41.8869, lng: -87.6318 };

export function demoListing(): ExtractedListing {
  return {
    ...manualListing(DEMO_ADDRESS),
    site: "manual",
    url: "https://leaselens.invalid/demo",
    price: 2150,
    priceText: "$2,150/mo",
    kind: "rent",
    beds: 1,
    baths: 1,
    sqft: 780,
    propertyType: "condo",
    amenities: ["Doorman / front desk", "Elevator", "Laundry in building", "Fitness center"],
    parking: "Garage parking available",
    parkingFee: 250,
    pets: { cats: true, dogs: false, notes: null },
    availability: "Available now",
    concessions: "1 month free on a 13-month lease",
    managementOrAgent: "Sample Realty (demo)",
    fees: [
      { label: "Application fee", amount: 60 },
      { label: "Move-in fee", amount: 500 },
      { label: "Amenity fee", amount: 40 },
    ],
    strategies: ["demo"],
    missing: ["management or agent"],
  };
}

const daysAgo = (n: number) => new Date(Date.now() - n * 86400_000).toISOString();

const DEMO_RECORDS: PublicRecord[] = [
  { id: "demo-v1", kind: "violation", category: "elevator", title: "Maintain Or Repair Elevator (demo)", detail: "Car B out of service during inspection.", status: "OPEN", date: daysAgo(40), address: "100 W Sample St", url: null, cost: null },
  { id: "demo-v2", kind: "violation", category: "elevator", title: "Maintain Or Repair Elevator (demo)", detail: "Door restrictor missing.", status: "COMPLIED", date: daysAgo(120), address: "100 W Sample St", url: null, cost: null },
  { id: "demo-v3", kind: "violation", category: "elevator", title: "Elevator Annual Inspection Overdue (demo)", detail: null, status: "OPEN", date: daysAgo(200), address: "100 W Sample St", url: null, cost: null },
  { id: "demo-c1", kind: "complaint_311", category: "heating_cooling", title: "No Air Conditioning (demo)", detail: null, status: "Completed", date: daysAgo(160), address: "100 W Sample St", url: null, cost: null },
  { id: "demo-p1", kind: "permit", category: "construction", title: "Renovation/Alteration (demo)", detail: "Facade masonry repairs, scaffold on north side.", status: "ACTIVE", date: daysAgo(70), address: "100 W Sample St", url: null, cost: 480000 },
];

const DEMO_REVIEW_TEXT = [
  "Packages were stolen from the lobby twice last winter. The front desk is friendly though.",
  "One of the elevators is always broken, sometimes for a week. Great location close to the train.",
  "Maintenance was quick to fix our leak. Thin walls, you can hear neighbors.",
];

function wait<T>(ms: number, v: T, signal?: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => resolve(v), ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(t);
      reject(new DOMException("Aborted", "AbortError"));
    });
  });
}

export function createDemoApi(): ResearchApi {
  return {
    health: (signal) => wait(100, { ok: true, version: "demo", providers: { demo: { enabled: true, name: "Demo data" } } }, signal),
    resolve: (req, signal) => {
      const address = normalizeAddress(req.address);
      const match = resolveBuilding({
        listingAddress: address,
        advertisedName: null,
        listingLocation: null,
        geocoded: { location: LOC, standardized: normalizeAddress("100 W SAMPLE ST, CHICAGO, IL, 60600"), providerName: "Demo geocoder" },
        observations: [
          { providerId: "chicago_footprints", source: "demo", sourceName: "Demo public record", externalId: "demo-1", name: "SAMPLE STREET TOWER", altNames: ["HARBOR DEMO"], addressText: "100 W SAMPLE ST, CHICAGO, IL", rangeFrom: 100, rangeTo: 100, location: LOC, types: [], attributes: { yearBuilt: 1972, stories: 38, units: 412 }, url: null },
          { providerId: "google_places", source: "demo", sourceName: "Demo business listing", externalId: "demo-place-0001", name: "Sample Street Tower Condominiums", altNames: [], addressText: "100 W Sample St, Chicago, IL 60600", rangeFrom: null, rangeTo: null, location: { lat: 41.88695, lng: -87.63175 }, types: ["condominium_complex"], attributes: {}, url: null },
        ],
      });
      return wait(500, { match, notes: [] }, signal);
    },
    building: (_req, signal) =>
      wait(700, { facts: [], records: DEMO_RECORDS, recordsWindow: { from: daysAgo(5 * 365), to: daysAgo(0) }, searchedAddresses: ["100 W Sample St"], attributions: [{ providerId: "demo", providerName: "Demo data", notice: "Fabricated demo records", retrievedAt: daysAgo(0) }], notes: [], cityAdapter: "chicago" }, signal),
    reviews: (_req, signal) =>
      wait(800, {
        sources: [
          {
            providerId: "demo",
            providerName: "Demo reviews",
            subject: "building",
            subjectName: "Sample Street Tower",
            rating: 3.6,
            ratingScale: 5,
            ratingCount: 41,
            url: null,
            summary: { text: "Demo summary: residents like the location and staff, and mention elevator outages and package theft.", disclosure: "Demo text, not a real summary", url: null },
            reviews: DEMO_REVIEW_TEXT.map((text, i) => ({ id: `demo-r${i}`, rating: [3, 2, 4][i] ?? 3, text, date: daysAgo(30 * (i + 1)), relativeDate: `${i + 1} months ago`, authorName: `Demo resident ${i + 1}`, authorUrl: null, url: null })),
            attribution: { providerId: "demo", providerName: "Demo reviews", notice: "Fabricated for demo mode", retrievedAt: daysAgo(0) },
            analysisAllowed: true,
          },
        ],
        notes: [],
      }, signal),
    neighborhood: (_req, signal) =>
      wait(600, {
        center: LOC,
        radiusMeters: 1200,
        places: [
          { name: "Demo Market", category: "grocery", distanceMeters: 260, walkMinutes: 4, location: LOC, detail: null },
          { name: "Sample St Station", category: "transit", distanceMeters: 180, walkMinutes: 3, location: LOC, detail: "Demo line" },
          { name: "Example Park", category: "park", distanceMeters: 400, walkMinutes: 7, location: LOC, detail: null },
          { name: "Demo Pharmacy", category: "pharmacy", distanceMeters: 520, walkMinutes: 8, location: LOC, detail: null },
          { name: "Demo Fitness", category: "gym", distanceMeters: 610, walkMinutes: 10, location: LOC, detail: null },
          { name: "Sample Cafe", category: "cafe", distanceMeters: 90, walkMinutes: 1, location: LOC, detail: null },
        ],
        counts: { grocery: 3, transit: 9, park: 4, pharmacy: 2, gym: 3, cafe: 12, restaurant: 25 },
        safety: { providerName: "Demo data", boundary: "Within 500 m of the building", from: daysAgo(97).slice(0, 10), to: daysAgo(7).slice(0, 10), dataUpdatedAt: null, total: 58, stats: [{ category: "Theft", count: 31 }, { category: "Deceptive Practice", count: 9 }, { category: "Battery", count: 8 }, { category: "Other", count: 10 }], context: "Demo numbers. Real data shows reported incidents only and is not a measure of personal risk.", url: "https://leaselens.invalid/demo" },
        attributions: [],
        notes: [],
      }, signal),
    commute: (req, signal) => wait(400, { mode: req.mode, durationMinutes: 24, distanceMeters: 5200, mapsUrl: "https://www.google.com/maps", attribution: null, note: "Demo value" }, signal),
    analyze: (req, signal) => wait(500, { themes: analyzeThemesKeyword(req.evidence.map((e) => ({ ...e, analysisAllowed: true }))), method: "keyword", droppedClaims: 0, notes: [] }, signal),
  };
}

export const DEMO_REVIEW_EVIDENCE = DEMO_REVIEW_TEXT;
