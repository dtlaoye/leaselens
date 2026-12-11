import { describe, expect, it } from "vitest";
import { compareAddresses, normalizeAddress } from "../src/address/normalize";

describe("normalizeAddress", () => {
  it("parses a full address with an apartment unit", () => {
    const a = normalizeAddress("400 East Randolph Street, Apt. 1204, Chicago, IL 60601");
    expect(a.houseNumber).toBe("400");
    expect(a.preDirectional).toBe("E");
    expect(a.streetName).toBe("RANDOLPH");
    expect(a.streetSuffix).toBe("ST");
    expect(a.unit).toBe("1204");
    expect(a.city).toBe("CHICAGO");
    expect(a.state).toBe("IL");
    expect(a.zip).toBe("60601");
    expect(a.streetLine).toBe("400 E RANDOLPH ST");
    expect(a.buildingKey).toBe("400 E RANDOLPH ST|60601");
    expect(a.display).toBe("400 E Randolph St, Chicago, IL 60601");
    expect(a.isComplete).toBe(true);
  });

  it("separates the unit when it is inline with a hash", () => {
    const a = normalizeAddress("1555 N Astor St #12W, Chicago, IL 60610");
    expect(a.unit).toBe("12W");
    expect(a.streetLine).toBe("1555 N ASTOR ST");
  });

  it("gives every unit in a building the same building key", () => {
    const keys = [
      "400 E Randolph St APT 1204, Chicago, IL 60601",
      "400 E. Randolph St. Unit 3903, Chicago, Illinois 60601",
      "400 East Randolph, #PH, Chicago IL 60601",
    ].map((s) => normalizeAddress(s).buildingKey);
    expect(keys[0]).toBe(keys[1]);
    // missing suffix still compares as the same building
    const a = normalizeAddress("400 E Randolph St, Chicago, IL 60601");
    const b = normalizeAddress("400 East Randolph, #PH, Chicago IL 60601");
    expect(compareAddresses(a, b).relation).toBe("exact");
  });

  it("handles addresses without commas (URL slugs)", () => {
    const a = normalizeAddress("400 E Randolph St APT 1204 Chicago IL 60601");
    expect(a.unit).toBe("1204");
    expect(a.streetSuffix).toBe("ST");
    expect(a.city).toBe("CHICAGO");
    expect(a.zip).toBe("60601");
  });

  it("keeps units that have no designator (Zillow URL slugs and titles)", () => {
    expect(normalizeAddress("1600 S Indiana Ave 1308 Chicago IL 60605")).toMatchObject({ streetLine: "1600 S INDIANA AVE", unit: "1308", city: "CHICAGO" });
    expect(normalizeAddress("1229 N Austin Blvd GN Chicago IL 60651")).toMatchObject({ streetLine: "1229 N AUSTIN BLVD", unit: "GN", city: "CHICAGO" });
    expect(normalizeAddress("1646 W Warren Ave 1 Chicago IL 60612")).toMatchObject({ streetLine: "1646 W WARREN AVE", unit: "1" });
    expect(normalizeAddress("1600 S Indiana Ave 1308, Chicago, IL 60605")).toMatchObject({ streetLine: "1600 S INDIANA AVE", unit: "1308" });
    expect(normalizeAddress("1229 N Austin Blvd GN, Chicago, IL 60651").unit).toBe("GN");
    // A post-directional is not a unit, and a 2-letter city word is not a unit.
    expect(normalizeAddress("1200 Fifth Ave NW, Washington, DC 20005").unit).toBeNull();
    expect(normalizeAddress("100 Main St La Grange IL 60525")).toMatchObject({ unit: null, city: "LA GRANGE" });
  });

  it("handles a multi-word street with a street-word name", () => {
    const a = normalizeAddress("500 W St James Pl, Chicago, IL 60614");
    expect(a.streetName).toBe("ST JAMES");
    expect(a.streetSuffix).toBe("PL");
    const b = normalizeAddress("3600 N Lake Shore Drive Apt 1710 Chicago IL 60613");
    expect(b.streetName).toBe("LAKE SHORE");
    expect(b.streetSuffix).toBe("DR");
    expect(b.unit).toBe("1710");
    expect(b.city).toBe("CHICAGO");
  });

  it("normalizes ordinal words and post-directionals", () => {
    const a = normalizeAddress("1200 Fifth Avenue NW, Washington, DC 20005");
    expect(a.streetName).toBe("5TH");
    expect(a.streetSuffix).toBe("AVE");
    expect(a.postDirectional).toBe("NW");
  });

  it("uses the unit hint only when the text has no unit", () => {
    expect(normalizeAddress("400 E Randolph St, Chicago, IL 60601", { unitHint: "unit-1204" }).unit).toBe("1204");
    expect(normalizeAddress("400 E Randolph St #5, Chicago, IL", { unitHint: "9" }).unit).toBe("5");
  });

  it("parses an address range for buildings with multiple street numbers", () => {
    const a = normalizeAddress("400-410 N State St, Chicago, IL 60654");
    expect(a.houseNumber).toBe("400");
    expect(a.houseNumberTo).toBe("410");
    const b = normalizeAddress("404 N State St, Chicago, IL 60654");
    expect(compareAddresses(b, a).relation).toBe("in_range");
  });

  it("marks incomplete addresses", () => {
    const a = normalizeAddress("Randolph St, Chicago");
    expect(a.isComplete).toBe(false);
    expect(a.houseNumber).toBeNull();
  });

  it("detects different buildings on the same street", () => {
    const a = normalizeAddress("400 E Randolph St, Chicago, IL 60601");
    const b = normalizeAddress("420 E Randolph St, Chicago, IL 60601");
    expect(compareAddresses(a, b).relation).toBe("same_street_other_number");
    expect(compareAddresses(a, b, { from: 400, to: 498 }).relation).toBe("in_range");
  });

  it("flags conflicting localities", () => {
    const a = normalizeAddress("400 E Randolph St, Chicago, IL 60601");
    const b = normalizeAddress("400 E Randolph St, Evanston, IL 60201");
    expect(compareAddresses(a, b).localityMatch).toBe(false);
  });
});
