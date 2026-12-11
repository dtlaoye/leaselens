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

  it("Redfin building page (live structure): uses the JSON-LD block for this page, not nearby listings", () => {
    const url = "https://www.redfin.com/IL/Chicago/Sample-Lofts/apartment/111111";
    const l = extractListing(snap("redfin-building-live-structure.html", url));
    expect(l.addressText).toBe("340 E Sample St, Chicago, IL 60611");
    expect(l.advertisedBuildingName).toBe("Sample Lofts");
    expect(l.geo).toEqual({ lat: 41.8897, lng: -87.6188 });
    expect(l.price).toBe(3229);
    expect(l.priceText).toBe("$3,229+ /mo");
    expect(l.kind).toBe("rent");
    expect(l.beds).toBe(0); // Studio-2 bd
    expect(l.baths).toBe(1); // 1-2 ba
    expect(l.sqft).toBe(687);
    expect(l.pets).toMatchObject({ cats: true, dogs: true });
    expect(l.fees).toContainEqual({ label: "Pet rent", amount: 25 });
    expect(l.amenities).toEqual(expect.arrayContaining(["In-unit laundry", "Doorman / front desk", "Fitness center", "Package room / lockers", "Pool"]));
    expect(l.amenities).not.toContain("Laundry in building"); // from the nearby listing
    expect(l.parking).toBeNull(); // "garage parking nearby" is in the lifestyle module
    expect(l.propertyType).not.toBe("condo");
  });

  it("Redfin unit page (live structure)", () => {
    const url = "https://www.redfin.com/IL/Chicago/1201-N-Sample-Dr-60610/unit-2412/home/222222";
    const l = extractListing(snap("redfin-unit-live-structure.html", url));
    const a = normalizeAddress(l.addressText!, { unitHint: l.unitHint });
    expect(a.streetLine).toBe("1201 N SAMPLE DR");
    expect(a.unit).toBe("2412");
    expect(l.advertisedBuildingName).toBeNull();
    expect(l.price).toBe(4219);
    expect(l.kind).toBe("rent");
    expect(l.beds).toBe(1);
    expect(l.sqft).toBe(785);
    expect(l.amenities).toContain("Elevator");
    expect(l.amenities).not.toContain("Pool");
    expect(l.geo).toEqual({ lat: 41.9042, lng: -87.6326 });
  });

  it("Apartments.com property (live structure): keeps a digit-leading name, ignores the site's own address", () => {
    const url = "https://www.apartments.com/626-on-the-sample-chicago-il/abc1234/";
    const l = extractListing(snap("apartments-live-structure.html", url));
    expect(l.advertisedBuildingName).toBe("626 on the Sample");
    expect(l.addressText).toBe("626 S Sample Ave, Chicago, IL 60605");
    expect(l.geo).toEqual({ lat: 41.874, lng: -87.6259 });
    expect(l.price).toBe(1669);
    expect(l.priceText).toBe("$1,669 - $6,214");
    expect(l.beds).toBe(0);
    expect(l.baths).toBe(1);
    expect(l.sqft).toBe(431);
    expect(l.concessions).toMatch(/2 MONTHS FREE|two months FREE/i);
    expect(l.fees).toEqual(expect.arrayContaining([
      { label: "Application fee", amount: 65 },
      { label: "Administrative fee", amount: 450 },
      { label: "Community fee", amount: 50 },
      { label: "Damage liability waiver", amount: 17 },
    ]));
    expect(l.amenities).toEqual(expect.arrayContaining(["Pool", "Fitness center", "Elevator", "Doorman / front desk", "Controlled access", "Package room / lockers"]));
    expect(l.amenities).not.toContain("In-unit laundry"); // nearby section and FAQ
    expect(l.amenities).not.toContain("Rooftop deck");
    expect(l.pets).toMatchObject({ cats: true, dogs: true }); // JSON-LD petsAllowed; "Cats only" is another property
    expect(l.parkingFee).toBeNull();
  });

  it("Realtor.com rental community (live structure): name vs address, priceSpecification, key facts", () => {
    const url = "https://www.realtor.com/rentals/details/3555-S-Sample-Ave_Chicago_IL_60653_M00000-00001";
    const l = extractListing(snap("realtor-community-live-structure.html", url));
    expect(l.advertisedBuildingName).toBe("Lake Sample Village");
    expect(l.addressText).toBe("3555 S Sample Ave, Chicago, IL 60653");
    expect(l.price).toBe(1100);
    expect(l.priceText).toBe("$1,100 - $1,693/mo");
    expect(l.kind).toBe("rent");
    expect(l.beds).toBe(1);
    expect(l.baths).toBe(1);
    expect(l.pets).toMatchObject({ cats: true, dogs: true });
    expect(l.amenities).toEqual(expect.arrayContaining(["Laundry in building", "Elevator"]));
    expect(l.amenities).not.toContain("Pool"); // AI question seeds are excluded
    expect(l.amenities).not.toContain("Doorman / front desk");
    expect(l.amenities).not.toContain("In-unit laundry");
    expect(l.concessions).toMatch(/1 month free/);
    expect(l.geo).toEqual({ lat: 41.82953, lng: -87.60939 });
    expect(l.managementOrAgent).toBeNull(); // never echo the building's own name as "management"
  });

  it("Realtor.com rental unit (live structure): address range, bare unit, glued highlights", () => {
    const url = "https://www.realtor.com/rentals/details/6248-6256-S-Sample-Ave-2400_Chicago_IL_60636_M00000-00002";
    const l = extractListing(snap("realtor-unit-live-structure.html", url));
    const a = normalizeAddress(l.addressText!, { unitHint: l.unitHint });
    expect(a).toMatchObject({ houseNumber: "6248", houseNumberTo: "6256", streetName: "SAMPLE", unit: "2400", zip: "60636" });
    expect(l.price).toBe(1750);
    expect(l.beds).toBe(2);
    expect(l.baths).toBe(1);
    expect(l.sqft).toBe(797);
    expect(l.amenities).toEqual(expect.arrayContaining(["Dishwasher", "In-unit laundry"]));
  });

  it("Realtor.com for-sale (live structure): label-first facts, HOA, agent, no similar-home leakage", () => {
    const url = "https://www.realtor.com/realestateandhomes-detail/363-E-Sample-Dr-Unit-7601_Chicago_IL_60601_M00000-00003";
    const l = extractListing(snap("realtor-sale-live-structure.html", url));
    expect(normalizeAddress(l.addressText!).unit).toBe("7601");
    expect(l.price).toBe(10995000);
    expect(l.priceText).toBe("$10,995,000");
    expect(l.kind).toBe("sale");
    expect(l.beds).toBe(4);
    expect(l.baths).toBe(4.5);
    expect(l.sqft).toBe(5890);
    expect(l.fees).toContainEqual({ label: "HOA dues", amount: 8876 });
    expect(l.managementOrAgent).toBe("Jordan Example, SAMPLE REALTY");
    expect(l.propertyType).toBe("condo"); // JSON-LD says SingleFamilyResidence, but it is a unit with HOA dues
    expect(l.amenities).not.toContain("Doorman / front desk");
    expect(l.amenities).not.toContain("Pool");
  });

  it("Realtor.com URL slugs: shorthand ranges and whole-home listings", () => {
    const n = (u: string) => {
      const l = extractListing({ url: u, title: "", canonical: null, jsonLd: [], meta: {}, h1: null, hints: {}, text: "", capturedAt: "2026-12-11T00:00:00Z" });
      return normalizeAddress(l.addressText!);
    };
    expect(n("https://www.realtor.com/rentals/details/3432-40-W-Franklin-Blvd_Chicago_IL_60624_M1-2")).toMatchObject({ houseNumber: "3432", houseNumberTo: "3440", streetSuffix: "BLVD" });
    expect(n("https://www.realtor.com/rentals/details/4958-S-Kedvale-Ave-Full_Chicago_IL_60632_M1-2")).toMatchObject({ streetLine: "4958 S KEDVALE AVE", unit: null });
    expect(n("https://www.realtor.com/rentals/details/5671-N-Clark-St-Apt-2R_Chicago_IL_60660_M1-2")).toMatchObject({ streetLine: "5671 N CLARK ST", unit: "2R" });
  });

  it("parking text is a whole segment, never cut mid-word", async () => {
    const { parseParking } = await import("../src/extraction/facts");
    const r = parseParking("NEW SPECIAL ALERT: Sign now & receive up to two months FREE (on select floor plans)| Parking special available | Apply Today");
    expect(r.parking).toBe("Parking special available");
    expect(parseParking("Parking\nParking features: Yes, Attached, Garage").parking).toBe("Parking features: Yes, Attached, Garage");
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
