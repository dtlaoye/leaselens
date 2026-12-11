import { z } from "zod";
import { LatLng, SourceKind } from "./common";

export const Confidence = z.enum(["high", "medium", "low"]);
export type Confidence = z.infer<typeof Confidence>;

/** One piece of evidence for or against a building candidate. */
export const MatchEvidence = z.object({
  code: z.string(), // ADDRESS_EXACT, NAME_CORROBORATED...
  label: z.string(), // human-readable explanation
  weight: z.number(), // contribution to score (can be negative)
  source: SourceKind,
  sourceName: z.string(),
});
export type MatchEvidence = z.infer<typeof MatchEvidence>;

/** A raw observation about a possible building, from one provider. */
export const CandidateObservation = z.object({
  providerId: z.string(), // "google_places", "chicago_footprints", "census", "listing"
  source: SourceKind,
  sourceName: z.string(),
  externalId: z.string().nullable(), // place id, bldg_id...
  name: z.string().nullable(),
  altNames: z.array(z.string()),
  addressText: z.string().nullable(),
  /** Address range covered by this observation (footprints), inclusive. */
  rangeFrom: z.number().nullable(),
  rangeTo: z.number().nullable(),
  location: LatLng.nullable(),
  types: z.array(z.string()),
  attributes: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])),
  url: z.string().nullable(),
});
export type CandidateObservation = z.infer<typeof CandidateObservation>;

export const BuildingCandidate = z.object({
  id: z.string(),
  /** Best display name, or the street line when no name is known. */
  displayName: z.string(),
  officialName: z.string().nullable(),
  altNames: z.array(z.string()),
  addressLine: z.string(),
  buildingKey: z.string().nullable(),
  location: LatLng.nullable(),
  score: z.number(),
  confidence: Confidence,
  evidence: z.array(MatchEvidence),
  observations: z.array(CandidateObservation),
  /** Present when the candidate looks like a leasing office, management company or agent. */
  nonResidentialReason: z.string().nullable(),
  googlePlaceId: z.string().nullable(),
  chicagoBuildingId: z.string().nullable(),
});
export type BuildingCandidate = z.infer<typeof BuildingCandidate>;

export const MatchResult = z.object({
  queryBuildingKey: z.string().nullable(),
  candidates: z.array(BuildingCandidate),
  bestId: z.string().nullable(),
  confidence: Confidence,
  requiresConfirmation: z.boolean(),
  reason: z.string(),
  /** Geocoded location of the listing address itself, when known. */
  addressLocation: LatLng.nullable(),
  standardizedAddress: z.string().nullable(),
  city: z.string().nullable(),
  state: z.string().nullable(),
});
export type MatchResult = z.infer<typeof MatchResult>;
