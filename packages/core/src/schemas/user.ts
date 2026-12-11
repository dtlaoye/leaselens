import { z } from "zod";
import { LatLng } from "./common";
import { ExtractedListing } from "./listing";
import { Confidence } from "./property";

export const Importance = z.enum(["must", "nice", "off"]);
export type Importance = z.infer<typeof Importance>;

export const RequirementKey = z.enum([
  "budget",
  "bedrooms",
  "moveIn",
  "neighborhoods",
  "centralAir",
  "inUnitLaundry",
  "securePackages",
  "secureEntry",
  "noDoorman",
  "parking",
  "pets",
  "commute",
]);
export type RequirementKey = z.infer<typeof RequirementKey>;

export const Preferences = z.object({
  budgetMax: z.number().nullable(),
  bedroomsMin: z.number().nullable(),
  moveInDate: z.string().nullable(), // yyyy-mm-dd
  neighborhoods: z.array(z.string()),
  pets: z.enum(["none", "cat", "dog", "cat_and_dog"]),
  commuteDestination: z.string().nullable(),
  commuteMaxMinutes: z.number().nullable(),
  commuteMode: z.enum(["transit", "driving", "walking", "bicycling"]),
  importance: z.record(RequirementKey, Importance),
});
export type Preferences = z.infer<typeof Preferences>;

export const DEFAULT_PREFERENCES: Preferences = {
  budgetMax: null,
  bedroomsMin: null,
  moveInDate: null,
  neighborhoods: [],
  pets: "none",
  commuteDestination: null,
  commuteMaxMinutes: null,
  commuteMode: "transit",
  importance: {
    budget: "must",
    bedrooms: "must",
    moveIn: "nice",
    neighborhoods: "off",
    centralAir: "off",
    inUnitLaundry: "off",
    securePackages: "off",
    secureEntry: "off",
    noDoorman: "off",
    parking: "off",
    pets: "off",
    commute: "off",
  },
};

export const RequirementStatus = z.enum(["meets", "fails", "unverified"]);
export type RequirementStatus = z.infer<typeof RequirementStatus>;

export const RequirementResult = z.object({
  key: RequirementKey,
  label: z.string(),
  importance: Importance,
  status: RequirementStatus,
  detail: z.string(),
  /** "listing", "public_record"... so users can see an advertised claim is not a confirmation. */
  basis: z.string().nullable(),
});
export type RequirementResult = z.infer<typeof RequirementResult>;

export const SavedStatus = z.enum([
  "interested",
  "contacted",
  "tour_scheduled",
  "toured",
  "applied",
  "rejected",
  "unavailable",
]);
export type SavedStatus = z.infer<typeof SavedStatus>;

/**
 * A shortlisted property. Only LeaseLens-derived data, listing facts the user viewed,
 * public records summaries and user notes are persisted. Third-party review content
 * (e.g. Google ratings and review text) is never stored; only the Google place ID is kept,
 * which Google terms allow.
 */
export const SavedProperty = z.object({
  id: z.string(),
  savedAt: z.string(),
  updatedAt: z.string(),
  status: SavedStatus,
  notes: z.string(),
  listing: ExtractedListing,
  buildingName: z.string().nullable(),
  addressLine: z.string(),
  buildingKey: z.string().nullable(),
  unit: z.string().nullable(),
  confidence: Confidence.nullable(),
  userConfirmed: z.boolean(),
  googlePlaceId: z.string().nullable(),
  location: LatLng.nullable(),
  redFlagTitles: z.array(z.string()),
  recordCounts: z.object({ violations: z.number(), openViolations: z.number(), complaints: z.number() }).nullable(),
  commuteMinutes: z.number().nullable(),
  costs: z.object({ monthly: z.number().nullable(), moveIn: z.number().nullable() }),
  extraMonthlyCosts: z.number().nullable(),
  demo: z.boolean(),
});
export type SavedProperty = z.infer<typeof SavedProperty>;

export const Settings = z.object({
  backendUrl: z.string(),
  theme: z.enum(["system", "light", "dark"]),
  demoMode: z.boolean(),
  aiAnalysis: z.boolean(),
  installId: z.string(),
});
export type Settings = z.infer<typeof Settings>;
