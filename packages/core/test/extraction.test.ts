import { readFileSync } from "node:fs";
import { join } from "node:path";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { normalizeAddress } from "../src/address/normalize";
import { collectPageSnapshot } from "../src/extraction/snapshot";
import { classifyUrl, extractListing, hintsFor, manualListing } from "../src/extraction/registry";

function snap(fixture: string, url: string) {
  const html = readFileSync(join(__dirname, "fixtures", fixture), "utf8");
  const dom = new JSDOM(html, { url });
  return collectPageSnapshot(hintsFor(url), dom.window.document, url);
}

describe("listing extraction", () => {
  it("Zillow condo without a building name", () => {
    const url = "https://www.zillow.com/homedetails/400-E-Randolph-St-APT-1204-Chicago-IL-60601/2058840000_zpid/";
    const l = extractListing(snap("zillow-condo-no-name.html", url));
    expect(l.site).toBe("zillow");
    const a = normalizeAddress(l.addressText!, { unitHint: l.unitHint });
    expect(a.streetLine).toBe("400 E RANDOLPH ST");
    expect(a.unit).toBe("1204");
    expect(l.advertisedBuildingName).toBeNull();
    expect(l.price).toBe(2150);
    expect(l.kind).toBe("rent");
    expect(l.beds).toBe(1);
    expect(l.baths).toBe(1);
    expect(l.sqft).toBe(780);
    expect(l.propertyType).toBe("condo");
    expect(l.amenities).toEqual(expect.arrayContaining(["Doorman / front desk", "Elevator", "Laundry in building", "Central air"]));
    expect(l.pets).toMatchObject({ cats: true, dogs: false });
    expect(l.parkingFee).toBe(250);
    expect(l.availability).toBe("Available Jan 15, 2027");
    expect(l.fees).toEqual(expect.arrayContaining([{ label: "Move-in fee", amount: 500 }, { label: "Application fee", amount: 60 }]));
    expect(l.managementOrAgent).toBe("Lakefront Realty Group");
    expect(l.geo).toEqual({ lat: 41.88465, lng: -87.61724 });
    expect(l.imageUrl).toBe("https://photos.example.test/zillow-1.jpg");
    expect(l.strategies).toContain("json-ld");
  });

  it("Apartments.com named complex", () => {
    const url = "https://www.apartments.com/the-marlowe-chicago-il/x7k2p9q/";
    const l = extractListing(snap("apartments-named-complex.html", url));
    expect(l.site).toBe("apartments");
    expect(l.advertisedBuildingName).toBe("The Marlowe");
    expect(normalizeAddress(l.addressText!).streetLine).toBe("1550 N CLYBOURN AVE");
    expect(l.price).toBe(1895);
    expect(l.kind).toBe("rent");
    expect(l.amenities).toEqual(expect.arrayContaining(["In-unit laundry", "Controlled access", "Rooftop deck", "Package Service", "Fitness Center"]));
    expect(l.pets).toMatchObject({ cats: true, dogs: true });
    expect(l.fees.map((f) => f.label)).toEqual(expect.arrayContaining(["Application fee", "Admin fee", "Amenity fee"]));
    expect(l.managementOrAgent).toBe("Northline Residential");
  });

  it("Redfin listing with the unit only in the URL", () => {
    const url = "https://www.redfin.com/IL/Chicago/1555-N-Astor-St-60610/unit-12W/home/12345678";
    const l = extractListing(snap("redfin-unit.html", url));
    expect(l.unitHint).toBe("12W");
    const a = normalizeAddress(l.addressText!, { unitHint: l.unitHint });
    expect(a.unit).toBe("12W");
    expect(a.zip).toBe("60610");
    expect(l.price).toBe(3200);
    expect(l.beds).toBe(2);
    expect(l.sqft).toBe(1250);
    expect(l.pets).toMatchObject({ cats: false, dogs: false });
  });

  it("Realtor.com rental from the URL structure", () => {
    const url = "https://www.realtor.com/rentals/details/1830-W-Cortland-St-Unit-2_Chicago_IL_60622_M98765-43210";
    const l = extractListing(snap("realtor-rental.html", url));
    const a = normalizeAddress(l.addressText!);
    expect(a.streetLine).toBe("1830 W CORTLAND ST");
    expect(a.unit).toBe("2");
    expect(l.propertyType).toBe("multi_family");
    expect(l.price).toBe(1750);
  });

  it("generic site via schema.org microdata", () => {
    const url = "https://hawthorne.example.test/units/3b";
    const l = extractListing(snap("generic-microdata.html", url));
    expect(l.site).toBe("generic");
    expect(normalizeAddress(l.addressText!).buildingKey).toBe("712 W HAWTHORNE PL|60657");
    expect(l.price).toBe(1650);
    expect(l.amenities).toEqual(expect.arrayContaining(["Heat included", "Storage"]));
  });

  it("incomplete listing address is reported, not invented", () => {
    const url = "https://www.zillow.com/homedetails/Chicago-IL-60657/123_zpid/";
    const l = extractListing(snap("incomplete-listing.html", url));
    const a = l.addressText ? normalizeAddress(l.addressText) : null;
    expect(a?.isComplete ?? false).toBe(false);
  });

  it("Zillow building page (live structure): scopes text to the listing and ignores other rentals and footers", () => {
    const url = "https://www.zillow.com/apartments/chicago-il/sample-tower/AbC123/";
    const l = extractListing(snap("zillow-building-live-structure.html", url));
    expect(l.advertisedBuildingName).toBe("Sample Tower");
    expect(normalizeAddress(l.addressText!).streetLine).toBe("321 N SAMPLE ST");
    // Structured offers win over the side list's "$2,380/mo" for a different building.
    expect(l.price).toBe(2479);
    expect(l.priceText).toBe("$2,479 - $4,478");
    expect(l.kind).toBe("rent");
    expect(l.propertyType).toBe("apartment"); // not "condo" from the footer or side list
    expect(l.amenities).toContain("Central air");
    expect(l.amenities).not.toContain("In-unit laundry");
    expect(l.amenities).not.toContain("Pool");
    expect(l.amenities).not.toContain("Doorman / front desk");
    expect(l.pets).toMatchObject({ cats: true, dogs: false }); // "Cats only" beats JSON-LD petsAllowed
    expect(l.concessions).toMatch(/1\/2 month free/);
    expect(l.managementOrAgent).toBe("Northline Residential");
    expect(l.geo).toEqual({ lat: 41.8964, lng: -87.6258 });
    expect(l.beds).toBe(1); // "1-2 beds" -> smallest option
  });

  it("parses bedroom and size ranges from building pages", async () => {
    const { parseBeds, parseSqft } = await import("../src/extraction/facts");
    expect(parseBeds("Apartment building · 1-2 beds")).toBe(1);
    expect(parseBeds("Studio - 2 bd")).toBe(0);
    expect(parseBeds("2 beds 2 baths")).toBe(2);
    expect(parseSqft("units from 640 - 1200 sqft")).toBe(640);
  });

  it("Zillow unit opened over search results: ignores other listings' structured offers", () => {
    const url = "https://www.zillow.com/homedetails/1600-S-Sample-Ave-1308-Chicago-IL-60605/123_zpid/";
    const l = extractListing(snap("zillow-unit-over-search.html", url));
    const a = normalizeAddress(l.addressText!, { unitHint: l.unitHint });
    expect(a.streetLine).toBe("1600 S SAMPLE AVE");
    expect(a.unit).toBe("1308");
    expect(l.price).toBe(379900);
    expect(l.priceText).toBe("$379,900");
    expect(l.kind).toBe("sale");
    expect(l.beds).toBe(2);
    expect(l.baths).toBe(2);
    expect(l.sqft).toBe(1200);
    expect(l.propertyType).toBe("condo");
    expect(l.amenities).toEqual(expect.arrayContaining(["Central air", "Elevator"]));
    expect(l.amenities).not.toContain("In-unit laundry"); // "Washer Hookup" is not a washer
    expect(l.pets).toMatchObject({ cats: null, dogs: null }); // "Dogs OK" belongs to another listing
    expect(l.fees).toContainEqual({ label: "HOA dues", amount: 788 });
    expect(l.parking).toMatch(/Garage/);
    expect(l.managementOrAgent).toBe("Jordan Example, Sample & Partners Realty");
  });

  it("classifies supported and unsupported pages", () => {
    expect(classifyUrl("https://www.zillow.com/homes/for_rent/").isListingPage).toBe(false);
    expect(classifyUrl("https://www.zillow.com/chicago-il/rentals/").isListingPage).toBe(false);
    expect(classifyUrl("https://www.zillow.com/chicago-il/apartments/").isListingPage).toBe(false);
    expect(classifyUrl("https://www.zillow.com/homedetails/x/1_zpid/").isListingPage).toBe(true);
    expect(classifyUrl("https://www.zillow.com/apartments/chicago-il/amli-west-loop/CgHq8P/").isListingPage).toBe(true);
    expect(classifyUrl("https://www.zillow.com/b/building/41.888233,-87.6475_ll/").isListingPage).toBe(true);
    expect(classifyUrl("https://example.org/").supported).toBe(false);
  });

  it("manual listing marks everything except the address as missing", () => {
    const l = manualListing("  400 E Randolph St, Chicago, IL ");
    expect(l.addressText).toBe("400 E Randolph St, Chicago, IL");
    expect(l.missing).toContain("price");
  });
});
