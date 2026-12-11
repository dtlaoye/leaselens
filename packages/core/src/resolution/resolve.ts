import { compareAddresses, normalizeAddress, titleCase } from "../address/normalize";
import type { AddressRelation } from "../address/normalize";
import type { NormalizedAddress } from "../schemas/address";
import type { LatLng } from "../schemas/common";
import type {
  BuildingCandidate,
  CandidateObservation,
  Confidence,
  MatchEvidence,
  MatchResult,
} from "../schemas/property";
import { RESIDENTIAL_TYPES, distanceMeters, nameSimilarity, nonResidentialReason } from "./similarity";

export interface ResolveInput {
  listingAddress: NormalizedAddress;
  advertisedName: string | null;
  /** Coordinates published by the listing page (JSON-LD geo), if any. */
  listingLocation: LatLng | null;
  /** Geocoder result for the listing address. */
  geocoded: { location: LatLng; standardized: NormalizedAddress; providerName: string } | null;
  /** Building observations from providers (Google Places, city footprints...). */
  observations: CandidateObservation[];
}

const RELATION_RANK: Record<AddressRelation, number> = {
  exact: 3,
  in_range: 2,
  same_street_other_number: 1,
  different: 0,
};

interface Cluster {
  observations: CandidateObservation[];
}

function obsAddress(o: CandidateObservation): NormalizedAddress | null {
  return o.addressText ? normalizeAddress(o.addressText) : null;
}

function sameBuilding(a: CandidateObservation, b: CandidateObservation): boolean {
  if (a.providerId === b.providerId && a.externalId && a.externalId === b.externalId) return true;
  const aa = obsAddress(a);
  const bb = obsAddress(b);
  const addrRel = aa && bb ? compareAddresses(aa, bb, { from: b.rangeFrom, to: b.rangeTo }).relation : "different";
  const addrRel2 = aa && bb ? compareAddresses(bb, aa, { from: a.rangeFrom, to: a.rangeTo }).relation : "different";
  const addressMatch = RELATION_RANK[addrRel] >= 2 || RELATION_RANK[addrRel2] >= 2;
  const dist = a.location && b.location ? distanceMeters(a.location, b.location) : null;
  const nameSim = a.name && b.name ? nameSimilarity(a.name, b.name) : null;
  if (nonResidentialReason(a.name, a.types) || nonResidentialReason(b.name, b.types)) {
    // Never merge a leasing office into a building: keep them as separate, visible candidates.
    return a.providerId === b.providerId && a.externalId === b.externalId;
  }
  if (addressMatch && (nameSim === null || nameSim >= 0.5)) return dist === null || dist < 150;
  if (nameSim !== null && nameSim >= 0.8 && dist !== null && dist < 80) return true;
  return false;
}

function cluster(observations: CandidateObservation[]): Cluster[] {
  const clusters: Cluster[] = [];
  for (const o of observations) {
    const target = clusters.find((c) => c.observations.some((x) => sameBuilding(x, o)));
    if (target) target.observations.push(o);
    else clusters.push({ observations: [o] });
  }
  return clusters;
}

function pickName(c: Cluster): { official: string | null; alts: string[] } {
  // Prefer public-record names, then business listings. Titles are cased for display.
  const ordered = [...c.observations].sort((a, b) => sourceRank(b.source) - sourceRank(a.source));
  const names: string[] = [];
  for (const o of ordered) {
    for (const n of [o.name, ...o.altNames]) {
      if (!n) continue;
      const display = n === n.toUpperCase() ? titleCase(n) : n;
      if (!names.some((x) => nameSimilarity(x, display) >= 0.95)) names.push(display);
    }
  }
  return { official: names[0] ?? null, alts: names.slice(1) };
}

function sourceRank(s: CandidateObservation["source"]): number {
  return s === "public_record" ? 3 : s === "business_listing" ? 2 : 1;
}

function confidenceFor(score: number, bestRelation: AddressRelation, independentSources: number, nameMatch: boolean, nonRes: boolean): Confidence {
  const addressOk = RELATION_RANK[bestRelation] >= 2;
  if (!nonRes && addressOk && score >= 75 && (independentSources >= 2 || nameMatch)) return "high";
  if (!nonRes && addressOk && score >= 45) return "medium";
  return "low";
}

function scoreCluster(c: Cluster, input: ResolveInput, idx: number): BuildingCandidate {
  const evidence: MatchEvidence[] = [];
  const listing = input.listingAddress;
  const ref = input.geocoded?.location ?? input.listingLocation;
  const first = c.observations[0]!;
  const { official, alts } = pickName(c);

  // Address relation: best across observations.
  let bestRelation: AddressRelation = "different";
  let bestObs: CandidateObservation | null = null;
  let localityConflict = false;
  for (const o of c.observations) {
    const addr = obsAddress(o);
    if (!addr) continue;
    const cmp = compareAddresses(listing, addr, { from: o.rangeFrom, to: o.rangeTo });
    if (cmp.localityMatch === false) localityConflict = true;
    if (RELATION_RANK[cmp.relation] > RELATION_RANK[bestRelation]) {
      bestRelation = cmp.relation;
      bestObs = o;
    }
  }

  const location = c.observations.find((o) => o.location)?.location ?? null;
  const dist = location && ref ? distanceMeters(location, ref) : null;

  switch (bestRelation) {
    case "exact":
      evidence.push({ code: "ADDRESS_EXACT", label: `Street address matches (${bestObs?.sourceName})`, weight: 40, source: bestObs!.source, sourceName: bestObs!.sourceName });
      break;
    case "in_range":
      evidence.push({ code: "ADDRESS_IN_RANGE", label: `Address falls within this building's address range (${bestObs?.sourceName})`, weight: 35, source: bestObs!.source, sourceName: bestObs!.sourceName });
      break;
    case "same_street_other_number":
      if (dist !== null && dist <= 60) {
        evidence.push({ code: "ADDRESS_OTHER_ENTRANCE", label: "Different number on the same street at the same location (possible second entrance)", weight: 10, source: "derived", sourceName: "LeaseLens" });
      } else {
        evidence.push({ code: "ADDRESS_DIFFERENT_NUMBER", label: "Different street number on the same street", weight: -25, source: "derived", sourceName: "LeaseLens" });
      }
      break;
    case "different":
      evidence.push({ code: "ADDRESS_MISMATCH", label: "Street address does not match the listing", weight: -35, source: "derived", sourceName: "LeaseLens" });
      break;
  }
  if (localityConflict) {
    evidence.push({ code: "LOCALITY_CONFLICT", label: "ZIP code or city differs from the listing", weight: -20, source: "derived", sourceName: "LeaseLens" });
  }

  if (dist !== null) {
    const where = input.geocoded ? input.geocoded.providerName : "listing coordinates";
    if (dist <= 40) evidence.push({ code: "GEO_SAME_SITE", label: `Within ${Math.round(dist)} m of the geocoded address (${where})`, weight: 20, source: "geocoder", sourceName: where });
    else if (dist <= 100) evidence.push({ code: "GEO_NEAR", label: `${Math.round(dist)} m from the geocoded address`, weight: 10, source: "geocoder", sourceName: where });
    else if (dist > 1000) evidence.push({ code: "GEO_FAR", label: `${(dist / 1000).toFixed(1)} km from the geocoded address`, weight: -50, source: "geocoder", sourceName: where });
    else if (dist > 250) evidence.push({ code: "GEO_FAR", label: `${Math.round(dist)} m from the geocoded address`, weight: -25, source: "geocoder", sourceName: where });
  }

  let nameMatch = false;
  if (input.advertisedName && official) {
    const sim = Math.max(...[official, ...alts].map((n) => nameSimilarity(n, input.advertisedName)));
    if (sim >= 0.85) {
      nameMatch = true;
      evidence.push({ code: "NAME_MATCHES_LISTING", label: `Name matches the listing ("${input.advertisedName}")`, weight: 25, source: "listing", sourceName: "Listing" });
    } else if (sim >= 0.6) {
      evidence.push({ code: "NAME_PARTIAL", label: `Name partially matches the listing ("${input.advertisedName}")`, weight: 12, source: "listing", sourceName: "Listing" });
    } else {
      evidence.push({ code: "NAME_DIFFERS", label: `Listing calls it "${input.advertisedName}" (possible former or marketing name)`, weight: -5, source: "listing", sourceName: "Listing" });
    }
  }

  const providers = new Set(c.observations.map((o) => o.providerId));
  const named = c.observations.filter((o) => o.name);
  const corroborated =
    named.length >= 2 &&
    named.some((a, i) => named.some((b, j) => j > i && a.providerId !== b.providerId && nameSimilarity(a.name, b.name) >= 0.75));
  if (corroborated) {
    evidence.push({ code: "NAME_CORROBORATED", label: "Same name reported by independent sources", weight: 15, source: "derived", sourceName: "LeaseLens" });
  }
  const record = c.observations.find((o) => o.source === "public_record");
  if (record) {
    evidence.push({ code: "PUBLIC_RECORD", label: `Found in ${record.sourceName}`, weight: 10, source: "public_record", sourceName: record.sourceName });
  }

  const types = c.observations.flatMap((o) => o.types);
  const nonRes = c.observations.map((o) => nonResidentialReason(o.name, o.types)).find(Boolean) ?? null;
  if (nonRes) {
    evidence.push({ code: "NON_RESIDENTIAL", label: nonRes, weight: -40, source: "derived", sourceName: "LeaseLens" });
  } else if (types.some((t) => RESIDENTIAL_TYPES.has(t) && t !== "premise" && t !== "subpremise")) {
    evidence.push({ code: "RESIDENTIAL_TYPE", label: "Categorized as a residential building", weight: 10, source: "business_listing", sourceName: "Google Places" });
  }

  const score = Math.max(0, Math.min(100, 20 + evidence.reduce((s, e) => s + e.weight, 0)));
  const addressLine =
    (bestObs?.addressText ? normalizeAddress(bestObs.addressText).display : null) ??
    first.addressText ??
    listing.display;
  const google = c.observations.find((o) => o.providerId === "google_places");
  const chicago = c.observations.find((o) => o.providerId === "chicago_footprints");

  return {
    id: `${first.providerId}:${first.externalId ?? idx}`,
    displayName: official ?? addressLine.split(",")[0] ?? addressLine,
    officialName: official,
    altNames: alts,
    addressLine,
    buildingKey: bestRelation === "exact" || bestRelation === "in_range" ? listing.buildingKey : null,
    location,
    score,
    confidence: confidenceFor(score, bestRelation, providers.size, nameMatch, Boolean(nonRes)),
    evidence,
    observations: c.observations,
    nonResidentialReason: nonRes,
    googlePlaceId: google?.externalId ?? null,
    chicagoBuildingId: chicago?.externalId ?? null,
  };
}

function addressOnlyCandidate(input: ResolveInput): BuildingCandidate {
  const listing = input.listingAddress;
  const evidence: MatchEvidence[] = [];
  const std = input.geocoded?.standardized;
  if (std) {
    const cmp = compareAddresses(listing, std);
    if (RELATION_RANK[cmp.relation] >= 2 && cmp.localityMatch !== false) {
      evidence.push({ code: "GEOCODED", label: `Address verified by ${input.geocoded!.providerName}`, weight: 30, source: "geocoder", sourceName: input.geocoded!.providerName });
    } else {
      evidence.push({ code: "GEOCODE_MISMATCH", label: `${input.geocoded!.providerName} matched a different address (${std.display})`, weight: -20, source: "geocoder", sourceName: input.geocoded!.providerName });
    }
  } else {
    evidence.push({ code: "NOT_GEOCODED", label: "Address could not be verified by a geocoder", weight: 0, source: "derived", sourceName: "LeaseLens" });
  }
  const display = std && evidence[0]?.code === "GEOCODED" ? std.display : listing.display;
  const score = Math.max(0, Math.min(100, 25 + evidence.reduce((s, e) => s + e.weight, 0)));
  return {
    id: `address:${listing.buildingKey ?? listing.display}`,
    displayName: display.split(",")[0] ?? display,
    officialName: null,
    altNames: [],
    addressLine: display,
    buildingKey: listing.buildingKey,
    location: input.geocoded?.location ?? input.listingLocation,
    score,
    confidence: evidence[0]?.code === "GEOCODED" ? "medium" : "low",
    evidence,
    observations: [],
    nonResidentialReason: null,
    googlePlaceId: null,
    chicagoBuildingId: null,
  };
}

/**
 * Deterministic building entity resolution.
 * Clusters provider observations into buildings, scores each against the listing with
 * explainable evidence, and decides whether the user must confirm the match.
 */
export function resolveBuilding(input: ResolveInput): MatchResult {
  const named = cluster(input.observations).map((c, i) => scoreCluster(c, input, i));
  const addressOnly = addressOnlyCandidate(input);
  const ranked = [...named].sort((a, b) => b.score - a.score);
  const topNamed = ranked[0];

  // A named building must actually sit at the listing address to beat the plain address.
  const namedQualifies =
    topNamed !== undefined &&
    topNamed.confidence !== "low" &&
    topNamed.evidence.some((e) => e.code === "ADDRESS_EXACT" || e.code === "ADDRESS_IN_RANGE");

  const candidates = namedQualifies ? [...ranked, addressOnly] : [addressOnly, ...ranked];
  const best = candidates[0]!;

  const plausible = ranked.filter(
    (c) => c.confidence !== "low" && !c.nonResidentialReason && c.id !== best.id,
  );
  const runnerUp = plausible[0];
  const ambiguous =
    namedQualifies &&
    runnerUp !== undefined &&
    best.score - runnerUp.score < 12 &&
    nameSimilarity(best.officialName, runnerUp.officialName) < 0.75;

  let confidence: Confidence = best.confidence;
  let reason: string;
  if (!input.listingAddress.isComplete) {
    confidence = "low";
    reason = "The listing address is incomplete, so the building could not be identified with certainty.";
  } else if (ambiguous) {
    confidence = "low";
    reason = `Two buildings match closely: ${best.displayName} and ${runnerUp!.displayName}. Choose the correct one.`;
  } else if (namedQualifies) {
    reason =
      confidence === "high"
        ? `Address and building identity are corroborated by ${new Set(best.observations.map((o) => o.sourceName)).size} sources.`
        : "Likely match, but supporting evidence is incomplete.";
  } else {
    reason = topNamed
      ? "No named building could be verified at this address. Researching by street address instead."
      : "No building name found. Researching by street address.";
  }

  return {
    queryBuildingKey: input.listingAddress.buildingKey,
    candidates,
    bestId: best.id,
    confidence,
    requiresConfirmation: confidence === "low" || ambiguous,
    reason,
    addressLocation: input.geocoded?.location ?? input.listingLocation,
    standardizedAddress: input.geocoded?.standardized.display ?? null,
    city: input.geocoded?.standardized.city ?? input.listingAddress.city,
    state: input.geocoded?.standardized.state ?? input.listingAddress.state,
  };
}
