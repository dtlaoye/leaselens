import { manualListing } from "@leaselens/core";
import type { BuildingCandidate, PublicRecord } from "@leaselens/core";
import { describe, expect, it } from "vitest";
import { amenityGroups, buildingFacts } from "./facts";

const candidate: BuildingCandidate = {
  id: "chicago_footprints:1",
  displayName: "Outer Drive East",
  officialName: "Outer Drive East",
  altNames: [],
  addressLine: "400 E Randolph St, Chicago, IL",
  buildingKey: "400 E RANDOLPH ST|60601",
  location: null,
  score: 90,
  confidence: "medium",
  evidence: [{ code: "GEO_SAME_SITE", label: "", weight: 20, source: "geocoder", sourceName: "Census" }],
  observations: [{ providerId: "chicago_footprints", source: "public_record", sourceName: "Chicago Building Footprints", externalId: "1", name: "OUTER DRIVE EAST", altNames: [], addressText: null, rangeFrom: 400, rangeTo: 400, location: null, types: [], attributes: { yearBuilt: 1963, units: 940, stories: 0 }, url: null }],
  nonResidentialReason: null,
  googlePlaceId: null,
  chicagoBuildingId: "1",
};
const elevatorRecord: PublicRecord = { id: "v", kind: "violation", category: "elevator", title: "x", detail: null, status: "OPEN", date: null, address: null, url: null, cost: null };

describe("buildingFacts", () => {
  it("labels public records as confirmed and listing claims as advertised, skipping unknown values", () => {
    const listing = { ...manualListing("400 E Randolph St, Chicago, IL"), propertyType: "condo" as const, managementOrAgent: "Lakefront Realty" };
    const facts = buildingFacts(candidate, listing, [elevatorRecord]);
    const by = Object.fromEntries(facts.map((f) => [f.key, f]));
    expect(by["yearBuilt"]).toMatchObject({ value: "1963", status: "confirmed" });
    expect(by["units"]).toMatchObject({ value: "940", status: "confirmed" });
    expect(by["stories"]).toBeUndefined(); // 0 means unknown in the City dataset
    expect(by["elevator"]).toMatchObject({ status: "confirmed" });
    expect(by["type"]).toMatchObject({ value: "Condominium", status: "advertised" });
    expect(by["management"]).toMatchObject({ status: "advertised" });
  });
});

describe("amenityGroups", () => {
  it("separates confirmed, advertised and not-mentioned amenities", () => {
    const listing = { ...manualListing("x"), amenities: ["Elevator", "Central air"] };
    const g = amenityGroups(listing, [elevatorRecord]);
    expect(g.confirmed.map((c) => c.label)).toEqual(["Elevator"]);
    expect(g.advertised).toEqual(["Central air"]);
    expect(g.unverified).toContain("In-unit laundry");
    expect(g.unverified).not.toContain("Central air");
  });
});
