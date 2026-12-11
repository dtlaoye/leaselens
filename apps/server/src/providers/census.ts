import { normalizeAddress } from "@leaselens/core";
import type { LatLng, NormalizedAddress } from "@leaselens/core";
import { fetchJson } from "../lib/http";
import { POLICIES } from "./policies";
import type { ProviderContext } from "./policies";

interface CensusResponse {
  result?: {
    addressMatches?: Array<{
      matchedAddress: string;
      coordinates: { x: number; y: number };
    }>;
  };
}

export interface GeocodeResult {
  location: LatLng;
  standardized: NormalizedAddress;
  providerName: string;
}

/**
 * Free US Census geocoder. Only the building address is sent (never the unit number).
 */
export async function censusGeocode(ctx: ProviderContext, address: NormalizedAddress): Promise<GeocodeResult | null> {
  if (!ctx.env.CENSUS_GEOCODER_ENABLED || !address.streetLine) return null;
  const query = [address.streetLine, address.city, [address.state, address.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  const policy = POLICIES["census"]!;
  return ctx.cache.getOrLoad(`census:${query}`, policy.cacheTtlMs, async () => {
    ctx.usage.reserve("census");
    const url = `https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?address=${encodeURIComponent(query)}&benchmark=Public_AR_Current&format=json`;
    try {
      const data = await fetchJson<CensusResponse>(url, { provider: "census", timeoutMs: 12_000 });
      const match = data.result?.addressMatches?.[0];
      if (!match) return null;
      return {
        location: { lat: match.coordinates.y, lng: match.coordinates.x },
        standardized: normalizeAddress(match.matchedAddress),
        providerName: policy.name,
      };
    } catch (e) {
      ctx.usage.error("census");
      throw e;
    }
  });
}
