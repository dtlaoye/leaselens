import { normalizeAddress } from "@leaselens/core";
import type { BuildingCandidate, ExtractedListing, Fact, PublicRecord } from "@leaselens/core";

const PROPERTY_TYPE_LABEL: Record<ExtractedListing["propertyType"], string> = {
  condo: "Condominium",
  apartment: "Apartment",
  townhouse: "Townhouse",
  single_family: "Single-family home",
  multi_family: "Multi-unit building",
  unknown: "Unknown",
};

/** Building facts with provenance. Public records are "confirmed"; listing claims are "advertised". */
export function buildingFacts(candidate: BuildingCandidate | null, listing: ExtractedListing | null, records: PublicRecord[]): Fact[] {
  const facts: Fact[] = [];
  if (candidate?.officialName) {
    const src = candidate.observations.find((o) => o.name);
    facts.push({ key: "name", label: "Building name", value: candidate.officialName, status: src?.source === "public_record" ? "confirmed" : "unverified", source: src?.source ?? "derived", sourceName: src?.sourceName ?? "LeaseLens" });
  }
  if (candidate && candidate.altNames.length > 0) {
    facts.push({ key: "aliases", label: "Also known as", value: candidate.altNames.join(", "), status: "unverified", source: "derived", sourceName: "Multiple sources" });
  }
  if (candidate) {
    const a = normalizeAddress(candidate.addressLine);
    facts.push({ key: "address", label: "Address", value: a.display, status: candidate.evidence.some((e) => e.code === "GEOCODED" || e.code === "GEO_SAME_SITE") ? "confirmed" : "unverified", source: "geocoder", sourceName: "Address verification" });
  }

  const fp = candidate?.observations.find((o) => o.providerId === "chicago_footprints");
  if (fp) {
    const attr = fp.attributes;
    const note = "City building footprint data, last updated 2015";
    if (typeof attr["yearBuilt"] === "number" && attr["yearBuilt"] > 1800) facts.push({ key: "yearBuilt", label: "Year built", value: String(attr["yearBuilt"]), status: "confirmed", source: "public_record", sourceName: note, url: fp.url ?? undefined });
    if (typeof attr["stories"] === "number" && attr["stories"] > 0) facts.push({ key: "stories", label: "Floors", value: String(attr["stories"]), status: "confirmed", source: "public_record", sourceName: note, url: fp.url ?? undefined });
    if (typeof attr["units"] === "number" && attr["units"] > 0) facts.push({ key: "units", label: "Residential units", value: attr["units"].toLocaleString("en-US"), status: "confirmed", source: "public_record", sourceName: note, url: fp.url ?? undefined });
  }

  if (records.some((r) => r.category === "elevator")) {
    facts.push({ key: "elevator", label: "Elevator", value: "Yes", status: "confirmed", source: "public_record", sourceName: "City elevator inspection and permit records" });
  }

  if (listing) {
    if (listing.propertyType !== "unknown") facts.push({ key: "type", label: "Property type", value: PROPERTY_TYPE_LABEL[listing.propertyType], status: "advertised", source: "listing", sourceName: "Listing" });
    if (listing.managementOrAgent) facts.push({ key: "management", label: "Listed by / management", value: listing.managementOrAgent, status: "advertised", source: "listing", sourceName: "Listing" });
    if (listing.parking) facts.push({ key: "parking", label: "Parking", value: listing.parkingFee && !listing.parking.includes("$") ? `${listing.parking.slice(0, 80)} ($${listing.parkingFee}/mo)` : listing.parking.slice(0, 100), status: "advertised", source: "listing", sourceName: "Listing" });
    const pets = listing.pets.cats === null && listing.pets.dogs === null ? null : `Cats ${listing.pets.cats === null ? "unknown" : listing.pets.cats ? "allowed" : "not allowed"}, dogs ${listing.pets.dogs === null ? "unknown" : listing.pets.dogs ? "allowed" : "not allowed"}`;
    if (pets) facts.push({ key: "pets", label: "Pets", value: pets, status: "advertised", source: "listing", sourceName: "Listing" });
    for (const f of listing.fees) {
      if (/move[- ](in|out)|elevator/i.test(f.label)) facts.push({ key: `fee-${f.label}`, label: f.label, value: f.amount !== null ? `$${f.amount.toLocaleString("en-US")}` : "Mentioned, amount not listed", status: "advertised", source: "listing", sourceName: "Listing" });
    }
  }
  return facts;
}

/** Amenity checklist split by verification level. */
export function amenityGroups(listing: ExtractedListing | null, records: PublicRecord[]) {
  const confirmed: Array<{ label: string; basis: string }> = [];
  if (records.some((r) => r.category === "elevator")) confirmed.push({ label: "Elevator", basis: "City inspection records" });
  const advertised = (listing?.amenities ?? []).filter((a) => !confirmed.some((c) => c.label.toLowerCase() === a.toLowerCase()));
  const watch = ["Central air", "In-unit laundry", "Package room / lockers", "Doorman / front desk", "Controlled access", "Parking", "Laundry in building"];
  const unverified = watch.filter((w) => !advertised.some((a) => a.toLowerCase().includes(w.toLowerCase().split(" ")[0]!)) && !confirmed.some((c) => c.label === w));
  return { confirmed, advertised, unverified };
}
