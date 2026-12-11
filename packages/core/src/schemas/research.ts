import { z } from "zod";
import { Attribution, Fact, LatLng, ProviderNote, SourceKind } from "./common";

// ---------- Evidence (anything a theme, red flag or AI claim can cite) ----------

export const EvidenceItem = z.object({
  id: z.string(),
  source: SourceKind,
  providerId: z.string(),
  providerName: z.string(),
  /** What the item is about: the building, its management, a unit, or the area. */
  subject: z.enum(["building", "management", "unit", "area", "unknown"]),
  title: z.string(),
  text: z.string(),
  date: z.string().nullable(), // ISO date
  url: z.string().nullable(),
  /** Whether provider terms allow derived analysis (keyword or AI) of this text. */
  analysisAllowed: z.boolean(),
  /** Whether provider terms allow sending this text to a third-party LLM. */
  aiAllowed: z.boolean(),
});
export type EvidenceItem = z.infer<typeof EvidenceItem>;

// ---------- Reviews ----------

export const ReviewExcerpt = z.object({
  id: z.string(),
  rating: z.number().nullable(),
  text: z.string(),
  date: z.string().nullable(),
  relativeDate: z.string().nullable(),
  authorName: z.string().nullable(),
  authorUrl: z.string().nullable(),
  /** Provider-hosted author photo, shown for attribution where required (Google). */
  authorPhotoUrl: z.string().nullable().optional(),
  url: z.string().nullable(),
});
export type ReviewExcerpt = z.infer<typeof ReviewExcerpt>;

export const ReviewSourceResult = z.object({
  providerId: z.string(),
  providerName: z.string(),
  /** What the rating describes. Keeps management-company ratings apart from building ratings. */
  subject: z.enum(["building", "management", "unknown"]),
  subjectName: z.string(),
  rating: z.number().nullable(),
  ratingScale: z.number(),
  ratingCount: z.number().nullable(),
  url: z.string().nullable(),
  /** Provider-approved summary (e.g. Google review summary) with its required disclosure. */
  summary: z.object({ text: z.string(), disclosure: z.string().nullable(), url: z.string().nullable() }).nullable(),
  reviews: z.array(ReviewExcerpt),
  attribution: Attribution,
  /** False when terms forbid LeaseLens from running its own analysis on this content. */
  analysisAllowed: z.boolean(),
});
export type ReviewSourceResult = z.infer<typeof ReviewSourceResult>;

export const ReviewsResponse = z.object({
  sources: z.array(ReviewSourceResult),
  notes: z.array(ProviderNote),
});
export type ReviewsResponse = z.infer<typeof ReviewsResponse>;

// ---------- Public records ----------

export const RecordCategory = z.enum([
  "elevator",
  "pests",
  "heating_cooling",
  "plumbing_water",
  "access_security",
  "fire_life_safety",
  "maintenance",
  "electrical",
  "construction",
  "sanitation",
  "other",
]);
export type RecordCategory = z.infer<typeof RecordCategory>;

export const PublicRecord = z.object({
  id: z.string(),
  kind: z.enum(["violation", "permit", "complaint_311"]),
  category: RecordCategory,
  title: z.string(),
  detail: z.string().nullable(),
  status: z.string().nullable(), // OPEN / COMPLIED / Completed...
  date: z.string().nullable(),
  address: z.string().nullable(),
  url: z.string().nullable(),
  cost: z.number().nullable(),
});
export type PublicRecord = z.infer<typeof PublicRecord>;

export const BuildingProfile = z.object({
  facts: z.array(Fact),
  records: z.array(PublicRecord),
  /** Window that record queries covered, so "none found" is honest about scope. */
  recordsWindow: z.object({ from: z.string(), to: z.string() }).nullable(),
  /** Addresses that were searched (multi-address buildings). */
  searchedAddresses: z.array(z.string()),
  attributions: z.array(Attribution),
  notes: z.array(ProviderNote),
  cityAdapter: z.string().nullable(), // "chicago" | null
});
export type BuildingProfile = z.infer<typeof BuildingProfile>;

// ---------- Neighborhood ----------

export const PlaceCategory = z.enum(["grocery", "transit", "restaurant", "cafe", "gym", "park", "pharmacy", "hospital"]);
export type PlaceCategory = z.infer<typeof PlaceCategory>;

export const NearbyPlace = z.object({
  name: z.string(),
  category: PlaceCategory,
  distanceMeters: z.number(),
  walkMinutes: z.number(),
  location: LatLng,
  detail: z.string().nullable(),
});
export type NearbyPlace = z.infer<typeof NearbyPlace>;

export const SafetyStat = z.object({
  category: z.string(),
  count: z.number(),
});
export type SafetyStat = z.infer<typeof SafetyStat>;

export const SafetySummary = z.object({
  providerName: z.string(),
  boundary: z.string(), // "Within 500 m of the building"
  from: z.string(),
  to: z.string(),
  dataUpdatedAt: z.string().nullable(),
  total: z.number(),
  stats: z.array(SafetyStat),
  context: z.string(),
  url: z.string(),
});
export type SafetySummary = z.infer<typeof SafetySummary>;

export const NeighborhoodResponse = z.object({
  center: LatLng,
  radiusMeters: z.number(),
  places: z.array(NearbyPlace),
  counts: z.record(z.string(), z.number()),
  safety: SafetySummary.nullable(),
  attributions: z.array(Attribution),
  notes: z.array(ProviderNote),
});
export type NeighborhoodResponse = z.infer<typeof NeighborhoodResponse>;

export const CommuteResponse = z.object({
  mode: z.enum(["transit", "driving", "walking", "bicycling"]),
  durationMinutes: z.number().nullable(),
  distanceMeters: z.number().nullable(),
  mapsUrl: z.string(),
  attribution: Attribution.nullable(),
  note: z.string().nullable(),
});
export type CommuteResponse = z.infer<typeof CommuteResponse>;

// ---------- Themes and red flags ----------

export const ThemeCategory = z.enum([
  "maintenance",
  "management",
  "responsiveness",
  "packages",
  "access_security",
  "noise",
  "pests",
  "cleanliness",
  "elevators",
  "heating_cooling",
  "parking",
  "internet",
  "plumbing_water",
  "fees",
  "move_in_out",
  "amenities",
  "location",
]);
export type ThemeCategory = z.infer<typeof ThemeCategory>;

export const ThemeFinding = z.object({
  category: ThemeCategory,
  sentiment: z.enum(["positive", "negative", "mixed", "neutral"]),
  mentions: z.number(),
  /** Number of distinct evidence items, used to separate isolated reports from patterns. */
  distinctSources: z.number(),
  pattern: z.enum(["isolated", "recurring"]),
  positives: z.array(z.string()),
  negatives: z.array(z.string()),
  evidenceIds: z.array(z.string()),
  newestDate: z.string().nullable(),
  oldestDate: z.string().nullable(),
  method: z.enum(["keyword", "ai"]),
});
export type ThemeFinding = z.infer<typeof ThemeFinding>;

export const RedFlag = z.object({
  id: z.string(),
  title: z.string(),
  detail: z.string(),
  severity: z.enum(["high", "medium", "low"]),
  /** Documented public record vs. unverified resident allegation vs. listing inconsistency. */
  basis: z.enum(["public_record", "resident_report", "listing_inconsistency", "derived"]),
  count: z.number(),
  newestDate: z.string().nullable(),
  evidenceIds: z.array(z.string()),
  question: z.string().nullable(),
});
export type RedFlag = z.infer<typeof RedFlag>;

export const AnalyzeResponse = z.object({
  themes: z.array(ThemeFinding),
  method: z.enum(["keyword", "ai"]),
  droppedClaims: z.number(),
  notes: z.array(ProviderNote),
});
export type AnalyzeResponse = z.infer<typeof AnalyzeResponse>;
