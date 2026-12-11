import { normalizeAddress, titleCase } from "../address/normalize";
import { nameSimilarity } from "../resolution/similarity";
import type { ExtractedListing, ListingKind, ListingSite, PageSnapshot, PropertyType, SnapshotHints } from "../schemas/listing";
import {
  findAddressInText,
  findAmenities,
  parseAvailability,
  parseBaths,
  parseBeds,
  parseConcessions,
  parseFees,
  parseManagement,
  parseParking,
  parsePets,
  parsePrice,
  parsePropertyType,
  parseSqft,
} from "./facts";
import { addressFromNode, amenityNames, geoFromNode, isWithin, listingScope, num, offerKind, offerPrice, offerRange, parseJsonLd, petsAllowed, primaryListingNode, str, typesOf } from "./jsonld";

/** What a site adapter contributes on top of the generic structured-data pipeline. */
export interface AdapterOutput {
  addressText?: string | null;
  unitHint?: string | null;
  advertisedBuildingName?: string | null;
  priceText?: string | null;
  factsText?: string | null;
  amenities?: string[];
  managementOrAgent?: string | null;
  kind?: ListingKind;
  propertyType?: PropertyType;
  imageUrl?: string | null;
  strategies: string[];
}

export interface ListingAdapter {
  id: ListingSite;
  label: string;
  matches(url: URL): boolean;
  /** True when the URL looks like a single listing or building page (not search results). */
  isListingPage(url: URL): boolean;
  hints: SnapshotHints;
  parse(snapshot: PageSnapshot, url: URL): AdapterOutput;
}

export function first(values: string[] | undefined): string | null {
  return values?.find((v) => v.trim().length > 0)?.trim() ?? null;
}

/** "outer-drive-east" -> "Outer Drive East" */
export function slugToTitle(slug: string): string {
  return titleCase(decodeURIComponent(slug).replace(/[-_]+/g, " ").trim());
}

/**
 * True when an advertised "building name" is really just the street address ("750 N. Rush",
 * "1201 N La Salle Dr"). Names that start with a number but are not the address stay ("626 on the Park").
 */
export function nameIsJustAddress(name: string, addressText: string | null): boolean {
  if (!/^\d+\s/.test(name.trim())) return false;
  if (!addressText) return true;
  const n = normalizeAddress(name);
  const a = normalizeAddress(addressText);
  return n.houseNumber === a.houseNumber && n.streetName !== null && n.streetName === a.streetName;
}

function urlPath(u: string | null | undefined): string | null {
  if (!u) return null;
  try {
    return new URL(u.split("#")[0] ?? u, "https://page.invalid").pathname.replace(/\/+$/, "").toLowerCase();
  } catch {
    return null;
  }
}

export function buildListing(site: ListingSite, snapshot: PageSnapshot, out: AdapterOutput): ExtractedListing {
  const strategies = [...out.strategies];
  const nodes = parseJsonLd(snapshot.jsonLd);
  // Prefer structured data that declares this page as its URL. Pages often embed dozens of
  // blocks for nearby or similar listings (Redfin embeds about 35), each with its own price.
  const pagePaths = new Set([urlPath(snapshot.url), urlPath(snapshot.canonical)].filter((p): p is string => Boolean(p) && p !== ""));
  const pageNodes = nodes.filter((n) => {
    const p = urlPath(str(n["url"]) ?? str(n["@id"]));
    return p !== null && pagePaths.has(p);
  });
  const pageScope = nodes.filter((n) => pageNodes.some((p) => isWithin(n, p)));
  const primary = (pageScope.length > 0 ? primaryListingNode(pageScope) : null) ?? primaryListingNode(nodes);
  if (nodes.length > 0) strategies.push("json-ld");
  if (pageNodes.length > 0) strategies.push("json-ld-page-match");
  const ldTypes = primary ? typesOf(primary) : [];
  const ldAddress = primary ? addressFromNode(primary) : null;

  const metaAddress =
    snapshot.meta["og:street-address"] && snapshot.meta["og:locality"]
      ? `${snapshot.meta["og:street-address"]}, ${snapshot.meta["og:locality"]}, ${snapshot.meta["og:region"] ?? ""} ${snapshot.meta["og:postal-code"] ?? ""}`.trim()
      : null;

  let addressText = out.addressText ?? ldAddress?.full ?? metaAddress ?? null;
  if (!out.addressText && ldAddress?.full) strategies.push("json-ld-address");
  if (!addressText) {
    addressText = findAddressInText([snapshot.title, snapshot.h1 ?? "", snapshot.meta["og:title"] ?? "", snapshot.text].join("\n"));
    if (addressText) strategies.push("text-address");
  }

  let advertisedBuildingName = out.advertisedBuildingName ?? null;
  if (!advertisedBuildingName && primary && ldTypes.some((t) => t === "ApartmentComplex" || t === "Residence" || t === "GatedResidenceCommunity")) {
    const n = str(primary["name"]);
    if (n && !nameIsJustAddress(n, addressText)) advertisedBuildingName = n;
  }
  if (advertisedBuildingName && nameIsJustAddress(advertisedBuildingName, addressText)) advertisedBuildingName = null;

  const haystack = [out.priceText ?? "", out.factsText ?? "", snapshot.meta["og:title"] ?? "", snapshot.meta["description"] ?? "", snapshot.title, snapshot.text].join("\n");
  // Price precedence: the adapter's price element, then structured offers, then free text.
  // Free text is last because pages often show other listings' prices nearby.
  const scoped = [...new Set([...listingScope(nodes, primary), ...pageScope])];
  const adapterPrice = out.priceText ? parsePrice(out.priceText) : null;
  const range = offerRange(scoped);
  const ldPrice = range?.low ?? offerPrice(scoped);
  const textPrice = adapterPrice || ldPrice !== null ? null : parsePrice([out.factsText ?? "", snapshot.text].join("\n"));
  const price = adapterPrice?.price ?? ldPrice ?? textPrice?.price ?? null;
  const money = (n: number) => `$${n.toLocaleString("en-US")}`;
  const priceText = adapterPrice
    ? adapterPrice.text
    : range
      ? range.low === range.high
        ? money(range.low)
        : `${money(range.low)} - ${money(range.high)}`
      : ldPrice !== null
        ? money(ldPrice)
        : (textPrice?.text ?? null);
  const priceFromText = adapterPrice ?? textPrice;

  const factHay = [out.factsText ?? "", snapshot.meta["og:title"] ?? "", snapshot.meta["description"] ?? "", snapshot.title, snapshot.text].join("\n");
  const beds = (primary ? (num(primary["numberOfBedrooms"]) ?? num(primary["numberOfRooms"])) : null) ?? parseBeds(factHay);
  const baths = (primary ? (num(primary["numberOfBathroomsTotal"]) ?? num(primary["numberOfFullBathrooms"])) : null) ?? parseBaths(factHay);
  const sqft = (primary ? num(primary["floorSize"]) : null) ?? parseSqft(factHay);

  const text = snapshot.text;
  // Recognized amenities first; structured extras (often kitchen finishes) are deduped and capped.
  // Chips that render without separators ("DishwasherIn-unit laundry") are split at case changes
  // for amenity matching only.
  const unglue = (s: string) => s.replace(/([a-z])([A-Z])/g, "$1\n$2");
  const recognized = findAmenities(unglue(text), (out.amenities ?? []).map(unglue));
  const key = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
  const seen = new Set(recognized.map(key));
  const extras: string[] = [];
  for (const name of amenityNames(primary)) {
    if (seen.has(key(name))) continue;
    seen.add(key(name));
    extras.push(name);
  }
  const amenities = [...recognized, ...extras.slice(0, 8)];
  const parking = parseParking([text, ...(out.amenities ?? [])].join("\n"));
  const pets = parsePets([text, ...(out.amenities ?? [])].join("\n"));
  const ldPets = petsAllowed(scoped);
  if (pets.cats === null && pets.dogs === null && ldPets !== null) {
    pets.cats = ldPets;
    pets.dogs = ldPets;
  }

  let kind: ListingKind = out.kind ?? offerKind(scoped) ?? (priceFromText && priceFromText.kind !== "unknown" ? priceFromText.kind : "unknown");
  if (kind === "unknown") {
    if (/\bfor rent\b|\/mo\b|per month|\brental\b/i.test(haystack)) kind = "rent";
    else if (/\bfor sale\b/i.test(haystack)) kind = "sale";
  }

  const geo =
    (primary ? geoFromNode(primary) : null) ??
    scoped.map(geoFromNode).find(Boolean) ??
    (snapshot.meta["place:location:latitude"] && snapshot.meta["place:location:longitude"]
      ? { lat: Number(snapshot.meta["place:location:latitude"]), lng: Number(snapshot.meta["place:location:longitude"]) }
      : null);

  const listing: ExtractedListing = {
    site,
    url: snapshot.canonical && /^https?:/.test(snapshot.canonical) ? snapshot.canonical : snapshot.url,
    addressText,
    unitHint: out.unitHint ?? null,
    advertisedBuildingName,
    price,
    priceText,
    kind,
    beds,
    baths,
    sqft,
    propertyType: out.propertyType ?? parsePropertyType([snapshot.title, out.factsText ?? "", text.slice(0, 4000)].join(" "), ldTypes),
    amenities,
    parking: parking.parking,
    parkingFee: parking.fee,
    pets,
    availability: parseAvailability(text),
    concessions: parseConcessions(text),
    managementOrAgent: out.managementOrAgent ?? parseManagement(text),
    imageUrl: out.imageUrl ?? snapshot.meta["og:image"] ?? (primary ? str(Array.isArray(primary["image"]) ? primary["image"][0] : primary["image"]) : null),
    geo: geo && Number.isFinite(geo.lat) && Number.isFinite(geo.lng) ? geo : null,
    fees: parseFees([text, ...(out.amenities ?? [])].join("\n")),
    strategies: [...new Set(strategies)],
    missing: [],
    extractedAt: snapshot.capturedAt,
  };

  const checks: Array<[string, unknown]> = [
    ["address", listing.addressText],
    ["price", listing.price],
    ["bedrooms", listing.beds],
    ["bathrooms", listing.baths],
    ["square footage", listing.sqft],
    ["parking", listing.parking],
    ["pet policy", listing.pets.cats ?? listing.pets.dogs],
    ["availability", listing.availability],
    ["management or agent", listing.managementOrAgent],
  ];
  listing.missing = checks.filter(([, v]) => v === null || v === undefined).map(([k]) => k);

  // "Listed by <the building itself>" is not management information.
  if (listing.managementOrAgent && listing.advertisedBuildingName && nameSimilarity(listing.managementOrAgent, listing.advertisedBuildingName) >= 0.85) {
    listing.managementOrAgent = null;
    listing.missing.push("management or agent");
  }

  // Some sites label every home "SingleFamilyResidence" in structured data. A unit number rules that
  // out: with HOA dues it is almost certainly a condo; otherwise leave the type unknown.
  if (listing.propertyType === "single_family" && listing.addressText) {
    const hasUnit = normalizeAddress(listing.addressText, { unitHint: listing.unitHint }).unit !== null;
    if (hasUnit) listing.propertyType = listing.fees.some((f) => f.label === "HOA dues") ? "condo" : "unknown";
  }
  return listing;
}
