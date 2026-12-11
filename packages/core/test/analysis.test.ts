import { describe, expect, it } from "vitest";
import {
  DEFAULT_PREFERENCES,
  analyzeThemesKeyword,
  categorizeRecord,
  composeInquiry,
  deriveRedFlags,
  effectiveRent,
  estimateCosts,
  evaluateRequirements,
  generateTourQuestions,
  manualListing,
} from "../src";
import type { EvidenceItem, ExtractedListing, PublicRecord } from "../src";

const NOW = new Date("2026-12-11T12:00:00Z");

function ev(id: string, text: string, date = "2026-10-01", analysisAllowed = true): EvidenceItem {
  return { id, source: "resident_report", providerId: "user_notes", providerName: "Your notes", subject: "building", title: "", text, date, url: null, analysisAllowed, aiAllowed: analysisAllowed };
}

function listing(over: Partial<ExtractedListing> = {}): ExtractedListing {
  return { ...manualListing("400 E Randolph St, Chicago, IL 60601"), ...over };
}

describe("keyword themes", () => {
  it("separates recurring patterns from isolated reports and keeps quotes traceable", () => {
    const themes = analyzeThemesKeyword([
      ev("a", "Packages were stolen from the lobby twice. The gym is great."),
      ev("b", "We had a package theft problem last winter."),
      ev("c", "I saw a roach once in the laundry room."),
    ]);
    const pk = themes.find((t) => t.category === "packages")!;
    expect(pk.pattern).toBe("recurring");
    expect(pk.distinctSources).toBe(2);
    expect(pk.sentiment).toBe("negative");
    expect(pk.evidenceIds.sort()).toEqual(["a", "b"]);
    const pests = themes.find((t) => t.category === "pests")!;
    expect(pests.pattern).toBe("isolated");
    expect(themes.find((t) => t.category === "amenities")?.sentiment).toBe("positive");
  });

  it("never analyzes content whose provider forbids it", () => {
    expect(analyzeThemesKeyword([ev("g", "Packages were stolen constantly.", "2026-01-01", false)])).toEqual([]);
  });
});

describe("record categorization", () => {
  it.each([
    ["MAINTAIN OR REPAIR ELECT ELEVA", "ELEVATOR", "elevator"],
    ["Rodent Baiting/Rat Complaint", null, "pests"],
    ["No Air Conditioning", null, "heating_cooling"],
    ["Water in Basement Complaint", null, "plumbing_water"],
    ["SMOKE DETECTORS REQUIRED", null, "fire_life_safety"],
  ])("%s -> %s", (text, bureau, cat) => {
    expect(categorizeRecord(text, bureau)).toBe(cat);
  });
});

describe("red flags", () => {
  const rec = (id: string, kind: PublicRecord["kind"], category: PublicRecord["category"], date: string, status: string | null = "OPEN", cost: number | null = null): PublicRecord => ({
    id, kind, category, title: "x", detail: null, status, date, address: null, url: null, cost,
  });

  it("flags recurring elevator violations as documented records with a question", () => {
    const flags = deriveRedFlags({
      listing: listing(),
      records: [
        rec("v1", "violation", "elevator", "2026-07-27"),
        rec("v2", "violation", "elevator", "2026-07-20"),
        rec("v3", "violation", "elevator", "2026-03-01", "COMPLIED"),
        rec("old", "violation", "elevator", "2019-01-01"),
      ],
      themes: [],
      officialName: "Outer Drive East",
      altNames: [],
      unit: "1204",
      now: NOW,
    });
    const f = flags.find((x) => x.id === "record-elevator")!;
    expect(f.basis).toBe("public_record");
    expect(f.count).toBe(3);
    expect(f.severity).toBe("high");
    expect(f.question).toMatch(/elevator/i);
  });

  it("labels 311 complaints and resident themes as unverified reports", () => {
    const themes = analyzeThemesKeyword([ev("a", "Packages were stolen."), ev("b", "Stolen packages again.")]);
    const flags = deriveRedFlags({
      listing: listing(),
      records: [rec("c1", "complaint_311", "pests", "2026-09-01", "Completed")],
      themes,
      officialName: null,
      altNames: [],
      unit: null,
      now: NOW,
    });
    expect(flags.every((f) => f.basis === "resident_report")).toBe(true);
    expect(flags.map((f) => f.id)).toEqual(expect.arrayContaining(["complaint-pests", "theme-packages"]));
  });

  it("returns no flags when there is no evidence (absence is not proof, the UI says so)", () => {
    expect(deriveRedFlags({ listing: listing(), records: [], themes: [], officialName: null, altNames: [], unit: "1", now: NOW })).toEqual([]);
  });

  it("flags a listing name that conflicts with records", () => {
    const flags = deriveRedFlags({ listing: listing({ advertisedBuildingName: "Skyline Lofts" }), records: [], themes: [], officialName: "Outer Drive East", altNames: [], unit: "1", now: NOW });
    expect(flags[0]?.basis).toBe("listing_inconsistency");
  });
});

describe("preferences", () => {
  it("treats unknowns as unverified, never as failures", () => {
    const prefs = {
      ...DEFAULT_PREFERENCES,
      budgetMax: 2000,
      bedroomsMin: 1,
      pets: "cat" as const,
      importance: { ...DEFAULT_PREFERENCES.importance, centralAir: "must" as const, pets: "must" as const, noDoorman: "nice" as const },
    };
    const results = evaluateRequirements(prefs, {
      listing: listing({ price: 2150, kind: "rent", beds: 1, amenities: ["Doorman / front desk"], pets: { cats: true, dogs: false, notes: null } }),
      facts: [],
      commuteMinutes: null,
      locationText: "",
      now: NOW,
    });
    const by = Object.fromEntries(results.map((r) => [r.key, r.status]));
    expect(by).toMatchObject({ budget: "fails", bedrooms: "meets", centralAir: "unverified", pets: "meets", noDoorman: "fails" });
  });
});

describe("tour questions and costs", () => {
  it("generates condo, missing-info and preference questions", () => {
    const l = listing({ propertyType: "condo" });
    const qs = generateTourQuestions({ listing: l, flags: [], requirements: [{ key: "centralAir", label: "Central air", importance: "must", status: "unverified", detail: "", basis: null }], buildingName: null, unit: "1204" });
    const ids = qs.map((q) => q.id);
    expect(ids).toEqual(expect.arrayContaining(["req-centralAir", "condo-maintenance", "condo-hoa-fees", "missing-parking"]));
    expect(qs[0]!.id).toBe("req-centralAir");
    const msg = composeInquiry({ addressLine: "400 E Randolph St", unit: "1204", buildingName: "Outer Drive East", questions: [qs[0]!.question] });
    expect(msg).toContain("Outer Drive East at 400 E Randolph St, unit 1204");
  });

  it("estimates monthly and move-in cost and lists unknowns", () => {
    const l = listing({ price: 2000, kind: "rent", parkingFee: 250, fees: [{ label: "Application fee", amount: 50 }, { label: "Amenity fee", amount: 75 }, { label: "Move-in fee", amount: 500 }], concessions: "1 month free on a 12-month lease" });
    const c = estimateCosts(l, { needsParking: true, hasPet: false, extraMonthly: 120 });
    expect(c.monthly).toBe(2000 + 250 + 75 + 120);
    expect(c.moveIn).toBe(2000 + 50 + 500);
    expect(c.unknowns).toContain("security deposit");
    expect(c.effectiveMonthlyRent).toBe(1833);
    expect(effectiveRent(2000, "6 weeks free")).toBe(1770);
  });
});
