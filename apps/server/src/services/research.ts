import { analyzeThemesKeyword, normalizeAddress, resolveBuilding } from "@leaselens/core";
import type {
  AnalyzeRequest,
  AnalyzeResponse,
  Attribution,
  BuildingProfile,
  BuildingRequest,
  CandidateObservation,
  CommuteRequest,
  CommuteResponse,
  MatchResult,
  NearbyPlace,
  NeighborhoodRequest,
  NeighborhoodResponse,
  ProviderNote,
  ResolveRequest,
  ReviewsRequest,
  ReviewsResponse,
} from "@leaselens/core";
import { mapsDirectionsUrl } from "@leaselens/core";
import { CapReachedError, UpstreamError } from "../lib/limits";
import { censusGeocode } from "../providers/census";
import type { GeocodeResult } from "../providers/census";
import { chicagoFootprints, chicagoRecords, chicagoSafety, isChicago } from "../providers/chicago";
import { aiEnabled, aiThemes } from "../providers/claude";
import { googleCommute, googleEnabled, googleNearby, googlePlaceReviews, googleTextSearch } from "../providers/google";
import { nearbyPlaces, overpassEnabled } from "../providers/overpass";
import { CHICAGO_DISCLAIMER, POLICIES, policyFor } from "../providers/policies";
import type { ProviderContext } from "../providers/policies";

function note(providerId: string, e: unknown): ProviderNote {
  if (e instanceof CapReachedError) return { providerId, status: "rate_limited", message: "Daily limit reached for this source. Try again tomorrow." };
  if (e instanceof UpstreamError && e.status === 429) return { providerId, status: "rate_limited", message: "The source is rate limiting requests. Try again shortly." };
  return { providerId, status: "error", message: "This source could not be reached." };
}

/** Run a provider call; failures become notes so one source never breaks the whole response. */
async function attempt<T>(providerId: string, notes: ProviderNote[], fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    notes.push(note(providerId, e));
    return fallback;
  }
}

function attribution(id: string): Attribution {
  const p = POLICIES[id]!;
  return { providerId: id, providerName: p.name, notice: p.attribution, retrievedAt: new Date().toISOString() };
}

export interface ResolveResponse {
  match: MatchResult;
  notes: ProviderNote[];
}

export async function resolve(ctx: ProviderContext, req: ResolveRequest): Promise<ResolveResponse> {
  const notes: ProviderNote[] = [];
  const address = normalizeAddress(req.address, { unitHint: req.unit ?? null });

  const geocoded = await attempt<GeocodeResult | null>("census", notes, () => censusGeocode(ctx, address), null);
  if (!ctx.env.CENSUS_GEOCODER_ENABLED) notes.push({ providerId: "census", status: "disabled" });
  const loc = geocoded?.location ?? req.listingLocation ?? null;
  const city = geocoded?.standardized.city ?? address.city;
  const state = geocoded?.standardized.state ?? address.state;
  const zip = geocoded?.standardized.zip ?? address.zip;
  const chicago = isChicago(city, state, zip);

  const tasks: Array<Promise<CandidateObservation[]>> = [];
  if (chicago) {
    tasks.push(attempt("chicago_footprints", notes, () => chicagoFootprints(ctx, geocoded?.standardized ?? address, loc), []));
  } else {
    notes.push({ providerId: "chicago_footprints", status: "not_applicable" });
  }
  if (googleEnabled(ctx) && address.streetLine) {
    const place = [address.streetLine, city, [state, zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
    tasks.push(attempt("google_places", notes, () => googleTextSearch(ctx, place, loc), []));
    if (req.advertisedName) {
      tasks.push(attempt("google_places", notes, () => googleTextSearch(ctx, `${req.advertisedName}, ${[city, state].filter(Boolean).join(", ")}`, loc), []));
    }
  } else if (!googleEnabled(ctx)) {
    notes.push({ providerId: "google_places", status: "disabled", message: "Google Places is not configured on the server." });
  }
  const observations = (await Promise.all(tasks)).flat();

  const match = resolveBuilding({
    listingAddress: address,
    advertisedName: req.advertisedName ?? null,
    listingLocation: req.listingLocation ?? null,
    geocoded,
    observations,
  });
  return { match, notes };
}

export async function building(ctx: ProviderContext, req: BuildingRequest): Promise<BuildingProfile> {
  const notes: ProviderNote[] = [];
  const address = normalizeAddress([req.addressLine, req.city, [req.state, req.zip].filter(Boolean).join(" ")].filter(Boolean).join(", "));
  const chicago = isChicago(address.city ?? req.city, address.state ?? req.state, address.zip ?? req.zip);
  if (!chicago) {
    return {
      facts: [],
      records: [],
      recordsWindow: null,
      searchedAddresses: [],
      attributions: [],
      notes: [{ providerId: "city_records", status: "not_applicable", message: "Public building records are currently available for Chicago only." }],
      cityAdapter: null,
    };
  }
  const result = await attempt("chicago_violations", notes, () => chicagoRecords(ctx, address, { from: req.rangeFrom ?? null, to: req.rangeTo ?? null }), null);
  return {
    facts: [],
    records: result?.records ?? [],
    recordsWindow: result?.window ?? null,
    searchedAddresses: result?.searchedAddresses ?? [],
    attributions: [
      { ...attribution("chicago_violations"), notice: CHICAGO_DISCLAIMER, url: "https://www.chicago.gov/city/en/narr/foia/data_disclaimer.html" },
    ],
    notes,
    cityAdapter: "chicago",
  };
}

export async function reviews(ctx: ProviderContext, req: ReviewsRequest): Promise<ReviewsResponse> {
  const notes: ProviderNote[] = [];
  if (!googleEnabled(ctx)) {
    notes.push({ providerId: "google_places", status: "disabled", message: "Google ratings are not configured on the server." });
    return { sources: [], notes };
  }
  if (!req.googlePlaceId) {
    notes.push({ providerId: "google_places", status: "not_applicable", message: "No verified Google listing for this building." });
    return { sources: [], notes };
  }
  const g = await attempt("google_places", notes, () => googlePlaceReviews(ctx, req.googlePlaceId!, req.buildingName), null);
  if (g) notes.push({ providerId: "google_places", status: g.rating === null && g.reviews.length === 0 ? "empty" : "ok" });
  return { sources: g ? [g] : [], notes };
}

export async function neighborhood(ctx: ProviderContext, req: NeighborhoodRequest): Promise<NeighborhoodResponse> {
  const notes: ProviderNote[] = [];
  const radius = 1200;
  let osm: { places: NearbyPlace[]; counts: Record<string, number> } = { places: [], counts: {} };
  let placesProvider: "osm" | "google_places" | null = null;
  if (overpassEnabled(ctx)) {
    osm = await attempt("osm", notes, () => nearbyPlaces(ctx, req.location, radius), osm);
    placesProvider = "osm";
  } else if (googleEnabled(ctx)) {
    const places = await attempt("google_places", notes, () => googleNearby(ctx, req.location, radius), []);
    osm = { places, counts: {} };
    placesProvider = "google_places";
  } else {
    notes.push({ providerId: "osm", status: "disabled", message: "Nearby places are not configured on the server." });
  }
  const chicago = isChicago(req.city, req.state, null);
  const safety = chicago ? await attempt("chicago_crimes", notes, () => chicagoSafety(ctx, req.location), null) : null;
  if (!chicago) notes.push({ providerId: "chicago_crimes", status: "not_applicable", message: "Public safety data is currently available for Chicago only." });
  const attributions: Attribution[] = [];
  if (osm.places.length > 0 && placesProvider === "osm") attributions.push({ ...attribution("osm"), url: "https://www.openstreetmap.org/copyright" });
  if (osm.places.length > 0 && placesProvider === "google_places") attributions.push(attribution("google_places"));
  if (safety) attributions.push({ ...attribution("chicago_crimes"), notice: CHICAGO_DISCLAIMER });
  return { center: req.location, radiusMeters: radius, places: osm.places, counts: osm.counts, safety, attributions, notes };
}

export async function commute(ctx: ProviderContext, req: CommuteRequest): Promise<CommuteResponse> {
  const mapsUrl = mapsDirectionsUrl(req.origin, req.destination, req.mode);
  if (!googleEnabled(ctx)) return { mode: req.mode, durationMinutes: null, distanceMeters: null, mapsUrl, attribution: null, note: "Open Google Maps for directions." };
  try {
    const r = await googleCommute(ctx, req.origin, req.destination, req.mode);
    return {
      mode: req.mode,
      durationMinutes: r?.minutes ?? null,
      distanceMeters: r?.meters ?? null,
      mapsUrl,
      attribution: attribution("google_routes"),
      note: r ? "Typical travel time for a departure now. It varies by time of day." : "No route found.",
    };
  } catch (e) {
    const n = note("google_routes", e);
    return { mode: req.mode, durationMinutes: null, distanceMeters: null, mapsUrl, attribution: null, note: n.message ?? null };
  }
}

export async function analyze(ctx: ProviderContext, req: AnalyzeRequest): Promise<AnalyzeResponse> {
  const notes: ProviderNote[] = [];
  // The server's policy table is authoritative; client-provided flags are ignored.
  const evidence = req.evidence
    .map((e) => {
      const p = policyFor(e.providerId);
      return p ? { ...e, analysisAllowed: p.analysisAllowed, aiAllowed: p.aiAllowed } : null;
    })
    .filter((e): e is NonNullable<typeof e> => e !== null && e.analysisAllowed);
  const withheld = req.evidence.length - evidence.length;
  if (withheld > 0) notes.push({ providerId: "policy", status: "not_applicable", message: `${withheld} item(s) excluded because the source does not allow analysis.` });

  if (req.preferAi && aiEnabled(ctx)) {
    const aiItems = evidence.filter((e) => e.aiAllowed);
    try {
      const r = await aiThemes(ctx, aiItems);
      if (r) return { themes: r.themes, method: "ai", droppedClaims: r.droppedClaims, notes };
      notes.push({ providerId: "anthropic", status: "empty", message: "AI analysis returned nothing usable; showing keyword analysis." });
    } catch (e) {
      notes.push({ ...note("anthropic", e), message: "AI analysis is unavailable; showing keyword analysis." });
    }
  } else if (req.preferAi) {
    notes.push({ providerId: "anthropic", status: "disabled", message: "AI analysis is not configured; showing keyword analysis." });
  }
  return { themes: analyzeThemesKeyword(evidence), method: "keyword", droppedClaims: 0, notes };
}
