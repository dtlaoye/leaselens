import type { LatLng } from "../schemas/common";

const GENERIC_NAME_WORDS = new Set([
  "THE", "APARTMENTS", "APARTMENT", "APTS", "APT", "CONDOMINIUMS", "CONDOMINIUM", "CONDOS", "CONDO",
  "RESIDENCES", "RESIDENCE", "HOMES", "BUILDING", "ASSOCIATION", "ASSN", "HOA", "INC", "LLC", "OF", "AT",
  "COMMUNITY", "RENTALS", "FOR", "RENT",
]);

export function nameTokens(name: string | null | undefined): string[] {
  if (!name) return [];
  return name
    .toUpperCase()
    .replace(/&/g, " AND ")
    .replace(/[^A-Z0-9 ]/g, " ")
    .split(/\s+/)
    .filter((t) => t && !GENERIC_NAME_WORDS.has(t));
}

function bigrams(s: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < s.length - 1; i++) out.push(s.slice(i, i + 2));
  return out;
}

function dice(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const A = bigrams(a);
  const B = bigrams(b);
  if (A.length === 0 || B.length === 0) return 0;
  const counts = new Map<string, number>();
  for (const g of A) counts.set(g, (counts.get(g) ?? 0) + 1);
  let overlap = 0;
  for (const g of B) {
    const c = counts.get(g) ?? 0;
    if (c > 0) {
      overlap++;
      counts.set(g, c - 1);
    }
  }
  return (2 * overlap) / (A.length + B.length);
}

/** 0..1 similarity between two building names, ignoring generic words like "Apartments". */
export function nameSimilarity(a: string | null | undefined, b: string | null | undefined): number {
  const ta = nameTokens(a);
  const tb = nameTokens(b);
  if (ta.length === 0 || tb.length === 0) return 0;
  const sa = new Set(ta);
  const sb = new Set(tb);
  let inter = 0;
  for (const t of sa) if (sb.has(t)) inter++;
  const jaccard = inter / (sa.size + sb.size - inter);
  const smaller = sa.size <= sb.size ? sa : sb;
  const containment = inter === smaller.size ? 0.9 : 0;
  const d = dice(ta.join(""), tb.join(""));
  return Math.max(jaccard, containment, d);
}

/** Great-circle distance in meters. */
export function distanceMeters(a: LatLng, b: LatLng): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Rough walking time: straight-line distance x 1.3 detour factor at 80 m/min. */
export function walkMinutes(meters: number): number {
  return Math.max(1, Math.round((meters * 1.3) / 80));
}

const NON_RESIDENTIAL_NAME =
  /\b(leasing( office| center)?|management|mgmt|realty|realtors?|real estate|property (management|managers?)|properties,? (llc|inc)|sales (office|center|gallery)|brokerage|movers?|storage|insurance|bank)\b/i;
const NON_RESIDENTIAL_TYPES = new Set([
  "real_estate_agency",
  "moving_company",
  "storage",
  "insurance_agency",
  "bank",
  "corporate_office",
  "consultant",
]);
export const RESIDENTIAL_TYPES = new Set([
  "apartment_building",
  "apartment_complex",
  "condominium_complex",
  "housing_complex",
  "premise",
  "subpremise",
]);

/** Explains why a candidate looks like an office or business rather than the residential building. */
export function nonResidentialReason(name: string | null, types: string[]): string | null {
  const t = types.find((x) => NON_RESIDENTIAL_TYPES.has(x));
  if (t) return `Listed as a ${t.replace(/_/g, " ")}, not a residential building`;
  if (name && NON_RESIDENTIAL_NAME.test(name)) {
    return "Name suggests a leasing office, management company or agency";
  }
  return null;
}
