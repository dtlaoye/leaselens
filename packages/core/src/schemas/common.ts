import { z } from "zod";

/** Where a piece of information came from. Used for attribution and for trust labels in the UI. */
export const SourceKind = z.enum([
  "listing", // advertised by the listing page the user is viewing
  "public_record", // government dataset (inspection finding, permit, footprint)
  "resident_report", // complaint or review written by a resident (unverified allegation)
  "business_listing", // Google Places or similar directory entry
  "geocoder", // address standardization service
  "map_data", // OpenStreetMap and similar
  "user", // entered by the user
  "derived", // computed by LeaseLens from other evidence
  "demo", // fabricated fixture data, only in explicitly labeled demo mode
]);
export type SourceKind = z.infer<typeof SourceKind>;

export const Attribution = z.object({
  providerId: z.string(),
  providerName: z.string(),
  /** Required attribution text (e.g. "© OpenStreetMap contributors"). */
  notice: z.string().optional(),
  url: z.string().url().optional(),
  retrievedAt: z.string(), // ISO timestamp
});
export type Attribution = z.infer<typeof Attribution>;

export const LatLng = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });
export type LatLng = z.infer<typeof LatLng>;

/** Verification level for a single fact about a building or unit. */
export const FactStatus = z.enum(["confirmed", "advertised", "unverified"]);
export type FactStatus = z.infer<typeof FactStatus>;

/** A fact with provenance. `value` is display-ready text. */
export const Fact = z.object({
  key: z.string(),
  label: z.string(),
  value: z.string(),
  status: FactStatus,
  source: SourceKind,
  sourceName: z.string(),
  url: z.string().optional(),
});
export type Fact = z.infer<typeof Fact>;

/** Standard envelope for provider calls so the UI can show partial failures per source. */
export const ProviderStatus = z.enum(["ok", "empty", "disabled", "error", "rate_limited", "not_applicable"]);
export type ProviderStatus = z.infer<typeof ProviderStatus>;

export const ProviderNote = z.object({
  providerId: z.string(),
  status: ProviderStatus,
  message: z.string().optional(),
});
export type ProviderNote = z.infer<typeof ProviderNote>;
