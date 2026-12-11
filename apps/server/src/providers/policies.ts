import type { Env } from "../env";
import type { TtlCache } from "../lib/cache";
import type { UsageTracker } from "../lib/limits";

export interface ProviderContext {
  env: Env;
  cache: TtlCache;
  usage: UsageTracker;
}

/**
 * Provider terms encoded as data. The server, not the client, is the authority on what may be
 * cached, analyzed or sent to an LLM. See docs/api-integrations.md for sources.
 */
export interface ProviderPolicy {
  id: string;
  name: string;
  /** Max cache lifetime for this provider's content (0 = dedupe only). */
  cacheTtlMs: number;
  /** LeaseLens may run its own keyword analysis on the content. */
  analysisAllowed: boolean;
  /** Content may be sent to a third-party LLM. */
  aiAllowed: boolean;
  attribution: string;
}

const H = 3_600_000;

export const POLICIES: Record<string, ProviderPolicy> = {
  census: { id: "census", name: "US Census Geocoder", cacheTtlMs: 30 * 24 * H, analysisAllowed: true, aiAllowed: true, attribution: "Address matching by the U.S. Census Bureau Geocoder" },
  google_places: { id: "google_places", name: "Google Maps", cacheTtlMs: 0, analysisAllowed: false, aiAllowed: false, attribution: "Google Maps" },
  google_routes: { id: "google_routes", name: "Google Maps", cacheTtlMs: 0, analysisAllowed: false, aiAllowed: false, attribution: "Google Maps" },
  chicago_footprints: { id: "chicago_footprints", name: "Chicago Building Footprints", cacheTtlMs: 7 * 24 * H, analysisAllowed: true, aiAllowed: true, attribution: "City of Chicago Data Portal" },
  chicago_violations: { id: "chicago_violations", name: "Chicago Building Violations", cacheTtlMs: 12 * H, analysisAllowed: true, aiAllowed: true, attribution: "City of Chicago Data Portal" },
  chicago_permits: { id: "chicago_permits", name: "Chicago Building Permits", cacheTtlMs: 12 * H, analysisAllowed: true, aiAllowed: true, attribution: "City of Chicago Data Portal" },
  chicago_311: { id: "chicago_311", name: "Chicago 311 Service Requests", cacheTtlMs: 12 * H, analysisAllowed: true, aiAllowed: true, attribution: "City of Chicago Data Portal" },
  chicago_crimes: { id: "chicago_crimes", name: "Chicago Police Department crime data", cacheTtlMs: 12 * H, analysisAllowed: true, aiAllowed: false, attribution: "City of Chicago Data Portal" },
  osm: { id: "osm", name: "OpenStreetMap", cacheTtlMs: 7 * 24 * H, analysisAllowed: true, aiAllowed: false, attribution: "© OpenStreetMap contributors" },
  /** Text the user pasted or typed themselves. */
  user_notes: { id: "user_notes", name: "Your notes", cacheTtlMs: 0, analysisAllowed: true, aiAllowed: true, attribution: "Added by you" },
  yelp: { id: "yelp", name: "Yelp", cacheTtlMs: 24 * H, analysisAllowed: false, aiAllowed: false, attribution: "Yelp" },
  reddit: { id: "reddit", name: "Reddit", cacheTtlMs: 0, analysisAllowed: false, aiAllowed: false, attribution: "Reddit" },
};

/** Exact disclaimer the City of Chicago requires for applications using its data. */
export const CHICAGO_DISCLAIMER =
  "This site provides applications using data that has been modified for use from its original source, www.cityofchicago.org, the official website of the City of Chicago. The City of Chicago makes no claims as to the content, accuracy, timeliness, or completeness of any of the data provided at this site. The data provided at this site is subject to change at any time. It is understood that the data provided at this site is being used at one's own risk.";

export function policyFor(providerId: string): ProviderPolicy | null {
  return POLICIES[providerId] ?? null;
}
