/** Helpers for schema.org JSON-LD, the most stable structured source on listing pages. */

export type JsonObject = Record<string, unknown>;

function isObject(v: unknown): v is JsonObject {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Parent object of each parsed node, so offers can be tied to the listing they belong to. */
const PARENTS = new WeakMap<JsonObject, JsonObject>();
const SKIP_KEYS = new Set(["@context", "publisher", "isPartOf", "author", "provider", "brand", "parentOrganization", "breadcrumb", "mentions", "potentialAction"]);

/** True when `node` is `ancestor` or nested anywhere inside it. */
export function isWithin(node: JsonObject, ancestor: JsonObject): boolean {
  for (let x: JsonObject | undefined = node; x; x = PARENTS.get(x)) if (x === ancestor) return true;
  return false;
}

/** Parse every JSON-LD block and flatten arrays and @graph into a list of nodes (depth-first, nested included). */
export function parseJsonLd(blocks: string[]): JsonObject[] {
  const out: JsonObject[] = [];
  const visit = (v: unknown, depth: number, parent: JsonObject | null) => {
    if (depth > 8) return;
    if (Array.isArray(v)) {
      v.forEach((x) => visit(x, depth + 1, parent));
      return;
    }
    if (!isObject(v)) return;
    if (parent) PARENTS.set(v, parent);
    out.push(v);
    for (const [k, child] of Object.entries(v)) {
      // Skip context and the site's own metadata (publisher address, brand, breadcrumbs, mentions).
      if (SKIP_KEYS.has(k)) continue;
      if (isObject(child) || Array.isArray(child)) visit(child, depth + 1, v);
    }
  };
  for (const block of blocks) {
    try {
      visit(JSON.parse(block.trim().replace(/^<!--|-->$/g, "")), 0, null);
    } catch {
      // Some sites emit invalid JSON-LD; skip it.
    }
  }
  return out;
}

export function typesOf(node: JsonObject): string[] {
  const t = node["@type"];
  if (typeof t === "string") return [t];
  if (Array.isArray(t)) return t.filter((x): x is string => typeof x === "string");
  return [];
}

export function str(v: unknown): string | null {
  if (typeof v === "string") return v.trim() || null;
  if (typeof v === "number") return String(v);
  if (isObject(v)) {
    if (typeof v["value"] === "string" || typeof v["value"] === "number") return String(v["value"]);
    if (typeof v["name"] === "string") return v["name"];
    if (typeof v["@value"] === "string") return v["@value"];
  }
  return null;
}

export function num(v: unknown): number | null {
  const s = str(v);
  if (!s) return null;
  const m = /-?\d[\d,]*(\.\d+)?/.exec(s);
  if (!m) return null;
  const n = Number(m[0].replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}

export interface JsonLdAddress {
  streetAddress: string | null;
  locality: string | null;
  region: string | null;
  postalCode: string | null;
  full: string | null;
}

export function addressFromNode(node: JsonObject): JsonLdAddress | null {
  const a = node["address"];
  if (typeof a === "string") return { streetAddress: null, locality: null, region: null, postalCode: null, full: a };
  if (!isObject(a)) return null;
  const streetAddress = str(a["streetAddress"]);
  if (!streetAddress) return null;
  const locality = str(a["addressLocality"]);
  const region = str(a["addressRegion"]);
  const postalCode = str(a["postalCode"]);
  const full = [streetAddress, locality, [region, postalCode].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  return { streetAddress, locality, region, postalCode, full };
}

export function geoFromNode(node: JsonObject): { lat: number; lng: number } | null {
  const g = node["geo"];
  if (!isObject(g)) return null;
  const lat = num(g["latitude"]);
  const lng = num(g["longitude"]);
  if (lat === null || lng === null || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

const RESIDENCE_TYPES = [
  "Apartment", "ApartmentComplex", "Residence", "SingleFamilyResidence", "House", "Accommodation",
  "GatedResidenceCommunity", "Place", "RealEstateListing", "Product", "Offer", "LodgingBusiness",
];

/** Pick the node most likely to describe the listed property. */
export function primaryListingNode(nodes: JsonObject[]): JsonObject | null {
  const withAddress = nodes.filter((n) => addressFromNode(n));
  const scored = withAddress
    .map((n) => {
      const types = typesOf(n);
      let score = 0;
      if (types.some((t) => RESIDENCE_TYPES.includes(t))) score += 5;
      if (types.includes("Organization") || types.includes("RealEstateAgent") || types.includes("LocalBusiness")) score -= 4;
      if (geoFromNode(n)) score += 1;
      if (n["floorSize"] || n["numberOfRooms"] || n["numberOfBedrooms"]) score += 2;
      return { n, score };
    })
    .sort((a, b) => b.score - a.score);
  return scored[0]?.n ?? null;
}

export function offerPrice(nodes: JsonObject[]): number | null {
  for (const n of nodes) {
    const types = typesOf(n);
    if (types.includes("Offer") || types.includes("AggregateOffer") || n["price"] !== undefined) {
      const p = num(n["price"]) ?? num(n["lowPrice"]);
      if (p && p >= 300) return p;
    }
  }
  return null;
}

const COLLECTION_TYPES = new Set(["ItemList", "ListItem", "SearchResultsPage", "CollectionPage", "OfferCatalog"]);

/**
 * Nodes that belong to the same listing as `primary`: everything under its top-level listing object,
 * stopping at list containers. Pages that show a listing over search results also embed other
 * listings' offers; this keeps their prices out.
 */
export function listingScope(nodes: JsonObject[], primary: JsonObject | null): JsonObject[] {
  if (!primary) return nodes;
  let root = primary;
  for (let p = PARENTS.get(root); p && !typesOf(p).some((t) => COLLECTION_TYPES.has(t)); p = PARENTS.get(p)) root = p;
  const inScope = (n: JsonObject): boolean => {
    for (let x: JsonObject | undefined = n; x; x = PARENTS.get(x)) if (x === root) return true;
    return false;
  };
  return nodes.filter(inScope);
}

function isOffer(n: JsonObject): boolean {
  const types = typesOf(n);
  return types.includes("Offer") || types.includes("AggregateOffer");
}

/** Lowest and highest advertised price across all offers (unit tables list one offer per floor plan). */
export function offerRange(nodes: JsonObject[]): { low: number; high: number } | null {
  const prices: number[] = [];
  for (const n of nodes) {
    if (!isOffer(n)) continue;
    // Realtor.com puts rent in offers.priceSpecification (minPrice/maxPrice or price).
    const spec = isObject(n["priceSpecification"]) ? (n["priceSpecification"] as JsonObject) : {};
    for (const v of [n["price"], n["lowPrice"], n["highPrice"], spec["price"], spec["minPrice"], spec["maxPrice"]]) {
      const p = num(v);
      if (p !== null && p >= 300) prices.push(p);
    }
  }
  if (prices.length === 0) return null;
  return { low: Math.min(...prices), high: Math.max(...prices) };
}

/** schema.org GoodRelations businessFunction: LeaseOut = rental, Sell = sale. */
export function offerKind(nodes: JsonObject[]): "rent" | "sale" | null {
  for (const n of nodes) {
    if (!isOffer(n)) continue;
    const f = str(n["businessFunction"]) ?? "";
    if (/LeaseOut/i.test(f)) return "rent";
    if (/Sell/i.test(f)) return "sale";
  }
  return null;
}

export function petsAllowed(nodes: JsonObject[]): boolean | null {
  for (const n of nodes) {
    const v = n["petsAllowed"];
    if (typeof v === "boolean") return v;
    if (typeof v === "string" && /^(true|yes)$/i.test(v)) return true;
    if (typeof v === "string" && /^(false|no)$/i.test(v)) return false;
  }
  return null;
}

export function amenityNames(node: JsonObject | null): string[] {
  if (!node) return [];
  const f = node["amenityFeature"];
  const list = Array.isArray(f) ? f : f ? [f] : [];
  return list
    .map((x) => (isObject(x) ? (x["value"] === false ? null : str(x["name"])) : str(x)))
    .filter((x): x is string => Boolean(x));
}
