import { z } from "zod";
import { LatLng } from "./common";
import { EvidenceItem } from "./research";

/** Request/response contracts between the extension and the LeaseLens backend. */

export const ResolveRequest = z.object({
  address: z.string().min(3).max(300),
  unit: z.string().max(40).nullable().optional(),
  advertisedName: z.string().max(200).nullable().optional(),
  listingLocation: LatLng.nullable().optional(),
});
export type ResolveRequest = z.infer<typeof ResolveRequest>;

export const BuildingRequest = z.object({
  addressLine: z.string().min(3).max(200), // street line without unit
  city: z.string().max(80).nullable(),
  state: z.string().max(2).nullable(),
  zip: z.string().max(10).nullable(),
  location: LatLng.nullable(),
  chicagoBuildingId: z.string().max(40).nullable().optional(),
  rangeFrom: z.number().nullable().optional(),
  rangeTo: z.number().nullable().optional(),
});
export type BuildingRequest = z.infer<typeof BuildingRequest>;

export const ReviewsRequest = z.object({
  googlePlaceId: z.string().max(300).nullable(),
  buildingName: z.string().max(200),
});
export type ReviewsRequest = z.infer<typeof ReviewsRequest>;

export const NeighborhoodRequest = z.object({
  location: LatLng,
  city: z.string().max(80).nullable(),
  state: z.string().max(2).nullable(),
});
export type NeighborhoodRequest = z.infer<typeof NeighborhoodRequest>;

export const CommuteRequest = z.object({
  origin: LatLng,
  destination: z.string().min(2).max(200),
  mode: z.enum(["transit", "driving", "walking", "bicycling"]),
});
export type CommuteRequest = z.infer<typeof CommuteRequest>;

export const AnalyzeRequest = z.object({
  evidence: z.array(EvidenceItem).max(60),
  preferAi: z.boolean(),
});
export type AnalyzeRequest = z.infer<typeof AnalyzeRequest>;

export const HealthResponse = z.object({
  ok: z.boolean(),
  version: z.string(),
  providers: z.record(
    z.string(),
    z.object({ enabled: z.boolean(), name: z.string(), reason: z.string().optional() }),
  ),
});
export type HealthResponse = z.infer<typeof HealthResponse>;

export const ApiError = z.object({
  error: z.object({ code: z.string(), message: z.string(), retryAfterSeconds: z.number().optional() }),
});
export type ApiError = z.infer<typeof ApiError>;
