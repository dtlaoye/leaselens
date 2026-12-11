import type { ExtractedListing, PageSnapshot, SnapshotHints } from "../schemas/listing";
import { buildListing } from "./build";
import type { ListingAdapter } from "./build";
import { SITE_ADAPTERS, genericAdapter } from "./adapters/sites";

export function safeUrl(raw: string): URL | null {
  try {
    return new URL(raw);
  } catch {
    return null;
  }
}

export function adapterFor(rawUrl: string): ListingAdapter {
  const url = safeUrl(rawUrl);
  if (!url) return genericAdapter;
  return SITE_ADAPTERS.find((a) => a.matches(url)) ?? genericAdapter;
}

/** Selector hints to pass to the injected snapshot script for this URL. */
export function hintsFor(rawUrl: string): SnapshotHints {
  const a = adapterFor(rawUrl);
  return a.id === "generic" ? genericAdapter.hints : { ...genericAdapter.hints, ...a.hints };
}

export interface PageClassification {
  site: ListingAdapter["id"];
  label: string;
  supported: boolean;
  isListingPage: boolean;
}

export function classifyUrl(rawUrl: string): PageClassification {
  const url = safeUrl(rawUrl);
  const a = adapterFor(rawUrl);
  return {
    site: a.id,
    label: a.label,
    supported: a.id !== "generic",
    isListingPage: url ? a.isListingPage(url) : false,
  };
}

/** Parse a page snapshot into a listing using the matching site adapter, then the generic pipeline. */
export function extractListing(snapshot: PageSnapshot): ExtractedListing {
  const url = safeUrl(snapshot.url) ?? new URL("https://unknown.invalid/");
  const adapter = adapterFor(snapshot.url);
  const out = adapter.parse(snapshot, url);
  if (adapter.id !== "generic" && !out.addressText) {
    const generic = genericAdapter.parse(snapshot, url);
    if (generic.addressText) {
      out.addressText = generic.addressText;
      out.strategies.push(...generic.strategies);
    }
  }
  return buildListing(adapter.id, snapshot, out);
}

/** Build a listing from a manually typed address (unsupported sites, failed extraction). */
export function manualListing(address: string, buildingName: string | null = null): ExtractedListing {
  return {
    site: "manual",
    url: "",
    addressText: address.trim(),
    unitHint: null,
    advertisedBuildingName: buildingName?.trim() || null,
    price: null,
    priceText: null,
    kind: "unknown",
    beds: null,
    baths: null,
    sqft: null,
    propertyType: "unknown",
    amenities: [],
    parking: null,
    parkingFee: null,
    pets: { cats: null, dogs: null, notes: null },
    availability: null,
    concessions: null,
    managementOrAgent: null,
    imageUrl: null,
    geo: null,
    fees: [],
    strategies: ["manual"],
    missing: ["price", "bedrooms", "bathrooms", "square footage", "parking", "pet policy", "availability", "management or agent"],
    extractedAt: new Date().toISOString(),
  };
}
