import { describe, expect, it } from "vitest";
import { normalizeAddress } from "../src/address/normalize";
import type { CandidateObservation } from "../src/schemas/property";
import { resolveBuilding } from "../src/resolution/resolve";

const SITE = { lat: 41.8846, lng: -87.6172 };

function obs(partial: Partial<CandidateObservation> & Pick<CandidateObservation, "providerId">): CandidateObservation {
  const isRecord = partial.providerId === "chicago_footprints";
  return {
    source: isRecord ? "public_record" : "business_listing",
    sourceName: isRecord ? "Chicago Building Footprints" : "Google Places",
    externalId: Math.random().toString(36).slice(2),
    name: null,
    altNames: [],
    addressText: null,
    rangeFrom: null,
    rangeTo: null,
    location: null,
    types: [],
    attributes: {},
    url: null,
    ...partial,
  };
}

const geocoded = (addr: string, loc = SITE) => ({
  location: loc,
  standardized: normalizeAddress(addr),
  providerName: "US Census Geocoder",
});

describe("resolveBuilding", () => {
  it("names an unnamed condo listing from corroborating public record + business listing (high)", () => {
    const r = resolveBuilding({
      listingAddress: normalizeAddress("400 E Randolph St APT 1204, Chicago, IL 60601"),
      advertisedName: null,
      listingLocation: null,
      geocoded: geocoded("400 E RANDOLPH ST, CHICAGO, IL, 60601"),
      observations: [
        obs({ providerId: "chicago_footprints", externalId: "353511", name: "OUTER DRIVE EAST", addressText: "400 E RANDOLPH ST, CHICAGO, IL", rangeFrom: 400, rangeTo: 400, location: { lat: 41.88465, lng: -87.61725 } }),
        obs({ providerId: "google_places", externalId: "gp1", name: "Outer Drive East Condominiums", addressText: "400 E Randolph St, Chicago, IL 60601, USA", location: { lat: 41.8847, lng: -87.6171 }, types: ["condominium_complex"] }),
      ],
    });
    const best = r.candidates.find((c) => c.id === r.bestId)!;
    expect(best.officialName).toBe("Outer Drive East");
    expect(best.observations).toHaveLength(2);
    expect(r.confidence).toBe("high");
    expect(r.requiresConfirmation).toBe(false);
    expect(best.googlePlaceId).toBe("gp1");
    expect(best.evidence.map((e) => e.code)).toContain("NAME_CORROBORATED");
  });

  it("matches a named complex whose listing name agrees", () => {
    const r = resolveBuilding({
      listingAddress: normalizeAddress("1 W Superior St, Chicago, IL 60654"),
      advertisedName: "One Superior Place Apartments",
      listingLocation: { lat: 41.8956, lng: -87.6283 },
      geocoded: null,
      observations: [obs({ providerId: "google_places", externalId: "osp", name: "One Superior Place", addressText: "1 W Superior St, Chicago, IL 60654", location: { lat: 41.8957, lng: -87.6282 }, types: ["apartment_complex"] })],
    });
    expect(r.candidates[0]!.officialName).toBe("One Superior Place");
    expect(r.confidence).toBe("high");
  });

  it("recognizes a building with multiple street numbers via its address range", () => {
    const r = resolveBuilding({
      listingAddress: normalizeAddress("405 N Wabash Ave #2201, Chicago, IL 60611"),
      advertisedName: null,
      listingLocation: null,
      geocoded: geocoded("405 N WABASH AVE, CHICAGO, IL, 60611", { lat: 41.8893, lng: -87.6265 }),
      observations: [obs({ providerId: "chicago_footprints", externalId: "b1", name: "RIVER PLAZA", addressText: "401 N WABASH AVE, CHICAGO, IL", rangeFrom: 401, rangeTo: 409, location: { lat: 41.8894, lng: -87.6266 } })],
    });
    const best = r.candidates[0]!;
    expect(best.officialName).toBe("River Plaza");
    expect(best.evidence.map((e) => e.code)).toContain("ADDRESS_IN_RANGE");
    expect(r.confidence).not.toBe("low");
  });

  it("keeps an outdated listing name as an alias signal, not a blocker", () => {
    const r = resolveBuilding({
      listingAddress: normalizeAddress("400 E Randolph St, Chicago, IL 60601"),
      advertisedName: "Harbor Point Tower",
      listingLocation: null,
      geocoded: geocoded("400 E RANDOLPH ST, CHICAGO, IL, 60601"),
      observations: [obs({ providerId: "chicago_footprints", externalId: "x", name: "OUTER DRIVE EAST", altNames: ["HARBOR POINT TOWER"], addressText: "400 E RANDOLPH ST, CHICAGO, IL", rangeFrom: 400, rangeTo: 400, location: SITE })],
    });
    const best = r.candidates[0]!;
    expect(best.altNames).toContain("Harbor Point Tower");
    expect(best.evidence.map((e) => e.code)).toContain("NAME_MATCHES_LISTING");
  });

  it("asks the user to choose between two similarly scored buildings", () => {
    const r = resolveBuilding({
      listingAddress: normalizeAddress("200 N Lake St, Chicago, IL 60601"),
      advertisedName: null,
      listingLocation: null,
      geocoded: geocoded("200 N LAKE ST, CHICAGO, IL, 60601", { lat: 41.886, lng: -87.62 }),
      observations: [
        obs({ providerId: "google_places", externalId: "a", name: "Lakeview Tower", addressText: "200 N Lake St, Chicago, IL 60601", location: { lat: 41.886, lng: -87.6201 }, types: ["apartment_building"] }),
        obs({ providerId: "google_places", externalId: "b", name: "Lakeshore Commons", addressText: "200 N Lake St, Chicago, IL 60601", location: { lat: 41.8861, lng: -87.62 }, types: ["apartment_building"] }),
      ],
    });
    expect(r.requiresConfirmation).toBe(true);
    expect(r.confidence).toBe("low");
  });

  it("does not mistake a nearby leasing/management office for the building", () => {
    const r = resolveBuilding({
      listingAddress: normalizeAddress("2300 N Lincoln Park W APT 5, Chicago, IL 60614"),
      advertisedName: null,
      listingLocation: null,
      geocoded: geocoded("2300 N LINCOLN PARK W, CHICAGO, IL, 60614", { lat: 41.924, lng: -87.636 }),
      observations: [
        obs({ providerId: "google_places", externalId: "mgmt", name: "Lincoln Park Property Management", addressText: "2310 N Lincoln Park W, Chicago, IL 60614", location: { lat: 41.9242, lng: -87.6361 }, types: ["real_estate_agency"] }),
      ],
    });
    const mgmt = r.candidates.find((c) => c.id === "google_places:mgmt")!;
    expect(mgmt.nonResidentialReason).not.toBeNull();
    expect(mgmt.confidence).toBe("low");
    expect(r.bestId).toMatch(/^address:/);
    expect(r.confidence).toBe("medium");
  });

  it("falls back to the physical address when no building name exists", () => {
    const r = resolveBuilding({
      listingAddress: normalizeAddress("1830 W Cortland St, Chicago, IL 60622"),
      advertisedName: null,
      listingLocation: null,
      geocoded: geocoded("1830 W CORTLAND ST, CHICAGO, IL, 60622", { lat: 41.916, lng: -87.674 }),
      observations: [],
    });
    expect(r.candidates).toHaveLength(1);
    expect(r.candidates[0]!.displayName).toBe("1830 W Cortland St");
    expect(r.confidence).toBe("medium");
    expect(r.requiresConfirmation).toBe(false);
  });

  it("requires confirmation when the listing address is incomplete", () => {
    const r = resolveBuilding({
      listingAddress: normalizeAddress("Randolph St, Chicago"),
      advertisedName: "Outer Drive East",
      listingLocation: null,
      geocoded: null,
      observations: [obs({ providerId: "google_places", externalId: "z", name: "Outer Drive East", addressText: "400 E Randolph St, Chicago, IL 60601", location: SITE })],
    });
    expect(r.confidence).toBe("low");
    expect(r.requiresConfirmation).toBe(true);
  });

  it("penalizes a same-name building far away", () => {
    const r = resolveBuilding({
      listingAddress: normalizeAddress("400 E Randolph St, Chicago, IL 60601"),
      advertisedName: "The Parkview",
      listingLocation: null,
      geocoded: geocoded("400 E RANDOLPH ST, CHICAGO, IL, 60601"),
      observations: [obs({ providerId: "google_places", externalId: "far", name: "The Parkview", addressText: "5000 S Cornell Ave, Chicago, IL 60615", location: { lat: 41.8027, lng: -87.5866 } })],
    });
    const far = r.candidates.find((c) => c.id === "google_places:far")!;
    expect(far.confidence).toBe("low");
    expect(r.bestId).toMatch(/^address:/);
  });
});
