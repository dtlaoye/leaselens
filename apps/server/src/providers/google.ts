import { distanceMeters, walkMinutes } from "@leaselens/core";
import type { CandidateObservation, LatLng, NearbyPlace, PlaceCategory, ReviewSourceResult } from "@leaselens/core";
import { fetchJson } from "../lib/http";
import { CapReachedError } from "../lib/limits";
import { POLICIES } from "./policies";
import type { ProviderContext } from "./policies";

/**
 * Google Places API (New).
 * - Text Search uses Pro-tier fields only (no rating/reviews) to keep it at the Pro SKU.
 * - Place Details with rating, reviews and reviewSummary is one Enterprise + Atmosphere call,
 *   made only after the user has a confirmed building and opens reviews.
 * - Nothing except the place ID is cached (Google Maps Platform terms); concurrent calls are deduped.
 */

const TEXT_SEARCH_FIELDS = "places.id,places.displayName,places.formattedAddress,places.location,places.types,places.primaryType,places.googleMapsUri";
const DETAILS_FIELDS = "id,displayName,rating,userRatingCount,googleMapsUri,reviews,reviewSummary";

interface LocalizedText {
  text?: string;
  languageCode?: string;
}

interface GPlace {
  id: string;
  displayName?: LocalizedText;
  formattedAddress?: string;
  location?: { latitude: number; longitude: number };
  types?: string[];
  primaryType?: string;
  googleMapsUri?: string;
  rating?: number;
  userRatingCount?: number;
  reviews?: Array<{
    name?: string;
    rating?: number;
    text?: LocalizedText;
    originalText?: LocalizedText;
    relativePublishTimeDescription?: string;
    publishTime?: string;
    googleMapsUri?: string;
    authorAttribution?: { displayName?: string; uri?: string; photoUri?: string };
  }>;
  reviewSummary?: {
    text?: LocalizedText;
    disclosureText?: LocalizedText | string;
    reviewsUri?: string;
    flagContentUri?: string;
  };
}

export function googleEnabled(ctx: ProviderContext): boolean {
  return ctx.env.GOOGLE_MAPS_API_KEY.length > 0;
}

export async function googleTextSearch(ctx: ProviderContext, textQuery: string, bias: LatLng | null): Promise<CandidateObservation[]> {
  if (!googleEnabled(ctx)) return [];
  const key = `gts:${textQuery}:${bias ? `${bias.lat.toFixed(4)},${bias.lng.toFixed(4)}` : ""}`;
  return ctx.cache.getOrLoad(key, 0, async () => {
    if (!ctx.usage.reserve("google_text_search")) throw new CapReachedError("google_text_search");
    const body: Record<string, unknown> = { textQuery, pageSize: 5, languageCode: "en", regionCode: "US" };
    if (bias) body["locationBias"] = { circle: { center: { latitude: bias.lat, longitude: bias.lng }, radius: 400 } };
    try {
      const data = await fetchJson<{ places?: GPlace[] }>("https://places.googleapis.com/v1/places:searchText", {
        method: "POST",
        provider: "google_places",
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": ctx.env.GOOGLE_MAPS_API_KEY,
          "X-Goog-FieldMask": TEXT_SEARCH_FIELDS,
        },
        body: JSON.stringify(body),
      });
      return (data.places ?? []).map((p) => toObservation(p));
    } catch (e) {
      ctx.usage.error("google_text_search");
      throw e;
    }
  });
}

function toObservation(p: GPlace): CandidateObservation {
  const types = [...new Set([...(p.types ?? []), ...(p.primaryType ? [p.primaryType] : [])])];
  return {
    providerId: "google_places",
    source: "business_listing",
    sourceName: "Google Maps",
    externalId: p.id,
    name: p.displayName?.text ?? null,
    altNames: [],
    addressText: p.formattedAddress ?? null,
    rangeFrom: null,
    rangeTo: null,
    location: p.location ? { lat: p.location.latitude, lng: p.location.longitude } : null,
    types,
    attributes: {},
    url: p.googleMapsUri ?? null,
  };
}

function textOf(t: LocalizedText | string | undefined): string | null {
  if (!t) return null;
  return typeof t === "string" ? t : (t.text ?? null);
}

export async function googlePlaceReviews(ctx: ProviderContext, placeId: string, subjectName: string): Promise<ReviewSourceResult | null> {
  if (!googleEnabled(ctx)) return null;
  if (!/^[A-Za-z0-9_-]{10,300}$/.test(placeId)) return null;
  return ctx.cache.getOrLoad(`gpd:${placeId}`, 0, async () => {
    if (!ctx.usage.reserve("google_details")) throw new CapReachedError("google_details");
    let p: GPlace;
    try {
      p = await fetchJson<GPlace>(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}?languageCode=en`, {
        provider: "google_places",
        headers: { "X-Goog-Api-Key": ctx.env.GOOGLE_MAPS_API_KEY, "X-Goog-FieldMask": DETAILS_FIELDS },
      });
    } catch (e) {
      ctx.usage.error("google_details");
      throw e;
    }
    const summaryText = textOf(p.reviewSummary?.text);
    return {
      providerId: "google_places",
      providerName: "Google Maps",
      subject: "building",
      subjectName: p.displayName?.text ?? subjectName,
      rating: p.rating ?? null,
      ratingScale: 5,
      ratingCount: p.userRatingCount ?? null,
      url: p.googleMapsUri ?? null,
      summary: summaryText
        ? {
            text: summaryText,
            disclosure: textOf(p.reviewSummary?.disclosureText) ?? "Summarized with Gemini",
            url: p.reviewSummary?.reviewsUri ?? p.googleMapsUri ?? null,
          }
        : null,
      reviews: (p.reviews ?? []).slice(0, 5).map((r, i) => ({
        id: r.name ?? `g-${i}`,
        rating: r.rating ?? null,
        text: textOf(r.text) ?? textOf(r.originalText) ?? "",
        date: r.publishTime ?? null,
        relativeDate: r.relativePublishTimeDescription ?? null,
        authorName: r.authorAttribution?.displayName ?? null,
        authorUrl: r.authorAttribution?.uri ?? null,
        authorPhotoUrl: r.authorAttribution?.photoUri ?? null,
        url: r.googleMapsUri ?? p.googleMapsUri ?? null,
      })),
      attribution: {
        providerId: "google_places",
        providerName: "Google Maps",
        notice: POLICIES["google_places"]!.attribution,
        url: p.googleMapsUri,
        retrievedAt: new Date().toISOString(),
      },
      analysisAllowed: false,
    };
  });
}

/** Google Routes API compute routes (optional; commute estimates). */
export async function googleCommute(ctx: ProviderContext, origin: LatLng, destination: string, mode: "transit" | "driving" | "walking" | "bicycling"): Promise<{ minutes: number; meters: number } | null> {
  if (!googleEnabled(ctx)) return null;
  if (!ctx.usage.reserve("google_routes")) throw new CapReachedError("google_routes");
  const travelMode = { transit: "TRANSIT", driving: "DRIVE", walking: "WALK", bicycling: "BICYCLE" }[mode];
  try {
    const data = await fetchJson<{ routes?: Array<{ duration?: string; distanceMeters?: number }> }>(
      "https://routes.googleapis.com/directions/v2:computeRoutes",
      {
        method: "POST",
        provider: "google_routes",
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": ctx.env.GOOGLE_MAPS_API_KEY,
          "X-Goog-FieldMask": "routes.duration,routes.distanceMeters",
        },
        body: JSON.stringify({
          origin: { location: { latLng: { latitude: origin.lat, longitude: origin.lng } } },
          destination: { address: destination },
          travelMode,
        }),
      },
    );
    const r = data.routes?.[0];
    if (!r?.duration) return null;
    return { minutes: Math.round(Number(r.duration.replace("s", "")) / 60), meters: r.distanceMeters ?? 0 };
  } catch (e) {
    ctx.usage.error("google_routes");
    throw e;
  }
}

const NEARBY_TYPES: Record<string, PlaceCategory> = {
  grocery_store: "grocery",
  supermarket: "grocery",
  subway_station: "transit",
  train_station: "transit",
  transit_station: "transit",
  light_rail_station: "transit",
  bus_station: "transit",
  pharmacy: "pharmacy",
  drugstore: "pharmacy",
  gym: "gym",
  fitness_center: "gym",
  park: "park",
  hospital: "hospital",
};

/**
 * Nearby essentials via one Places Nearby Search (Pro SKU) ranked by distance.
 * Used when no Overpass instance is configured. Not cached (Google terms).
 */
export async function googleNearby(ctx: ProviderContext, center: LatLng, radius: number): Promise<NearbyPlace[]> {
  if (!googleEnabled(ctx)) return [];
  return ctx.cache.getOrLoad(`gnb:${center.lat.toFixed(4)},${center.lng.toFixed(4)}`, 0, async () => {
    if (!ctx.usage.reserve("google_nearby")) throw new CapReachedError("google_nearby");
    let data: { places?: GPlace[] };
    try {
      data = await fetchJson<{ places?: GPlace[] }>("https://places.googleapis.com/v1/places:searchNearby", {
        method: "POST",
        provider: "google_places",
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": ctx.env.GOOGLE_MAPS_API_KEY,
          "X-Goog-FieldMask": "places.displayName,places.location,places.types,places.primaryType",
        },
        body: JSON.stringify({
          includedTypes: Object.keys(NEARBY_TYPES),
          maxResultCount: 20,
          rankPreference: "DISTANCE",
          locationRestriction: { circle: { center: { latitude: center.lat, longitude: center.lng }, radius } },
        }),
      });
    } catch (e) {
      ctx.usage.error("google_nearby");
      throw e;
    }
    return (data.places ?? [])
      .map((p) => {
        const type = [p.primaryType, ...(p.types ?? [])].find((t) => t && NEARBY_TYPES[t]);
        if (!type || !p.location || !p.displayName?.text) return null;
        const location = { lat: p.location.latitude, lng: p.location.longitude };
        const d = distanceMeters(center, location);
        return { name: p.displayName.text, category: NEARBY_TYPES[type]!, distanceMeters: Math.round(d), walkMinutes: walkMinutes(d), location, detail: null };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  });
}
