import { distanceMeters, walkMinutes } from "@leaselens/core";
import type { LatLng, NearbyPlace, PlaceCategory } from "@leaselens/core";
import { fetchJson } from "../lib/http";
import { POLICIES } from "./policies";
import type { ProviderContext } from "./policies";

interface OverpassElement {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

function categorize(tags: Record<string, string>): PlaceCategory | null {
  if (["supermarket", "greengrocer", "grocery"].includes(tags["shop"] ?? "")) return "grocery";
  if (tags["railway"] === "station" || tags["public_transport"] === "station" || tags["highway"] === "bus_stop" || tags["railway"] === "subway_entrance") return "transit";
  if (tags["amenity"] === "restaurant") return "restaurant";
  if (tags["amenity"] === "cafe") return "cafe";
  if (tags["leisure"] === "fitness_centre") return "gym";
  if (tags["leisure"] === "park") return "park";
  if (tags["amenity"] === "pharmacy") return "pharmacy";
  if (tags["amenity"] === "hospital") return "hospital";
  return null;
}

export function overpassEnabled(ctx: ProviderContext): boolean {
  return ctx.env.OVERPASS_URL.length > 0;
}

/** Nearby essentials from OpenStreetMap. One query per location; results cached for 7 days (ODbL permits). */
export async function nearbyPlaces(ctx: ProviderContext, center: LatLng, radius = 1200): Promise<{ places: NearbyPlace[]; counts: Record<string, number> }> {
  if (!overpassEnabled(ctx)) return { places: [], counts: {} };
  const lat = center.lat.toFixed(5);
  const lng = center.lng.toFixed(5);
  const a = `around:${radius},${lat},${lng}`;
  const query = `[out:json][timeout:25];(
nwr(${a})[shop~"^(supermarket|greengrocer|grocery)$"];
nwr(${a})[railway=station];
nwr(${a})[public_transport=station];
node(around:450,${lat},${lng})[highway=bus_stop];
nwr(${a})[amenity~"^(restaurant|cafe|pharmacy|hospital)$"];
nwr(${a})[leisure~"^(fitness_centre|park)$"];
);out center tags 600;`;
  return ctx.cache.getOrLoad(`osm:${lat},${lng},${radius}`, POLICIES["osm"]!.cacheTtlMs, async () => {
    ctx.usage.reserve("osm");
    let data: { elements?: OverpassElement[] };
    try {
      data = await fetchJson<{ elements?: OverpassElement[] }>(ctx.env.OVERPASS_URL, {
        method: "POST",
        provider: "osm",
        timeoutMs: 30_000,
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: `data=${encodeURIComponent(query)}`,
      });
    } catch (e) {
      ctx.usage.error("osm");
      throw e;
    }
    const all: NearbyPlace[] = [];
    const counts: Record<string, number> = {};
    for (const el of data.elements ?? []) {
      const tags = el.tags ?? {};
      const category = categorize(tags);
      const loc = el.center ?? (el.lat !== undefined && el.lon !== undefined ? { lat: el.lat, lon: el.lon } : null);
      if (!category || !loc) continue;
      counts[category] = (counts[category] ?? 0) + 1;
      const name = tags["name"];
      if (!name) continue;
      const location = { lat: loc.lat, lng: loc.lon };
      const d = distanceMeters(center, location);
      const detail = category === "transit" ? (tags["route_ref"] ?? tags["network"] ?? (tags["highway"] === "bus_stop" ? "Bus stop" : "Station")) : (tags["brand"] ?? tags["cuisine"] ?? null);
      all.push({ name, category, distanceMeters: Math.round(d), walkMinutes: walkMinutes(d), location, detail });
    }
    // Keep the nearest few per category, de-duplicated by name.
    const places: NearbyPlace[] = [];
    const perCategory: Record<string, number> = {};
    const seen = new Set<string>();
    for (const p of all.sort((x, y) => x.distanceMeters - y.distanceMeters)) {
      const key = `${p.category}:${p.name.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const limit = p.category === "transit" ? 5 : 3;
      if ((perCategory[p.category] ?? 0) >= limit) continue;
      perCategory[p.category] = (perCategory[p.category] ?? 0) + 1;
      places.push(p);
    }
    return { places, counts };
  });
}
