import { z } from "zod";
import { LatLng } from "./common";

/** Selector hints that an adapter asks the injected snapshot script to read. */
export const SnapshotHints = z.record(z.string(), z.string());
export type SnapshotHints = z.infer<typeof SnapshotHints>;

/**
 * Raw, minimal page snapshot captured by the injected script.
 * It only contains public, on-page listing content. Adapters parse it into an ExtractedListing.
 */
export const PageSnapshot = z.object({
  url: z.string(),
  title: z.string(),
  canonical: z.string().nullable(),
  jsonLd: z.array(z.string()),
  meta: z.record(z.string(), z.string()),
  h1: z.string().nullable(),
  /** Text for each requested hint key (first few matches). */
  hints: z.record(z.string(), z.array(z.string())),
  /** Visible text of the main region, truncated. Used for regex fallbacks. */
  text: z.string(),
  capturedAt: z.string(),
});
export type PageSnapshot = z.infer<typeof PageSnapshot>;

export const ListingSite = z.enum(["zillow", "redfin", "apartments", "realtor", "generic", "manual"]);
export type ListingSite = z.infer<typeof ListingSite>;

export const PropertyType = z.enum(["condo", "apartment", "townhouse", "single_family", "multi_family", "unknown"]);
export type PropertyType = z.infer<typeof PropertyType>;

export const ListingKind = z.enum(["rent", "sale", "unknown"]);
export type ListingKind = z.infer<typeof ListingKind>;

export const PetPolicy = z.object({
  cats: z.boolean().nullable(),
  dogs: z.boolean().nullable(),
  notes: z.string().nullable(),
});
export type PetPolicy = z.infer<typeof PetPolicy>;

export const ExtractedListing = z.object({
  site: ListingSite,
  url: z.string(),
  /** Full address string as advertised, possibly including unit. */
  addressText: z.string().nullable(),
  /** Unit parsed from adapter-specific sources (e.g. URL slugs) when the address text lacks it. */
  unitHint: z.string().nullable(),
  advertisedBuildingName: z.string().nullable(),
  price: z.number().nullable(),
  priceText: z.string().nullable(),
  kind: ListingKind,
  beds: z.number().nullable(),
  baths: z.number().nullable(),
  sqft: z.number().nullable(),
  propertyType: PropertyType,
  amenities: z.array(z.string()),
  parking: z.string().nullable(),
  parkingFee: z.number().nullable(),
  pets: PetPolicy,
  availability: z.string().nullable(),
  /** Advertised concession text ("1 month free on 12-month lease"). */
  concessions: z.string().nullable(),
  managementOrAgent: z.string().nullable(),
  imageUrl: z.string().nullable(),
  geo: LatLng.nullable(),
  /** Fee lines found on the page ("Application fee $50"). */
  fees: z.array(z.object({ label: z.string(), amount: z.number().nullable() })),
  /** Which extraction strategies produced data, for debugging and trust. */
  strategies: z.array(z.string()),
  /** Fields the adapter could not find. Drives tour questions and "not yet verified" states. */
  missing: z.array(z.string()),
  extractedAt: z.string(),
});
export type ExtractedListing = z.infer<typeof ExtractedListing>;
