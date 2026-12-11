import type { ListingKind, PetPolicy, PropertyType } from "../schemas/listing";

/** Deterministic text parsers used as fallbacks when structured data is missing. No LLM involved. */

export function parseMoney(s: string): number | null {
  const m = /\$\s?([\d,]+(?:\.\d{2})?)\s*([kK]|[mM])?/.exec(s);
  if (!m?.[1]) return null;
  let n = Number(m[1].replace(/,/g, ""));
  if (m[2]?.toLowerCase() === "k") n *= 1000;
  if (m[2]?.toLowerCase() === "m") n *= 1_000_000;
  return Number.isFinite(n) ? n : null;
}

export function parsePrice(text: string): { price: number; text: string; kind: ListingKind } | null {
  const rent = /\$\s?[\d,]{3,7}(?:\s*[-–]\s*\$?\s?[\d,]{3,7})?\+?\s*(?:\/|per\s+)\s*(?:mo\b|month|mth)/i.exec(text);
  if (rent) {
    const price = parseMoney(rent[0]);
    if (price && price >= 300 && price <= 50_000) return { price, text: rent[0].replace(/\s+/g, " "), kind: "rent" };
  }
  // Keep a range ("$1,669 - $6,214") as the display text; the price is the low end.
  const any = /\$\s?[\d,]{3,11}(?:\.\d{2})?(?:\s*[-–]\s*\$\s?[\d,]{3,11}(?:\.\d{2})?)?\+?/.exec(text);
  if (any) {
    const price = parseMoney(any[0]);
    if (price && price >= 300) return { price, text: any[0].replace(/\s+/g, " ").trim(), kind: price >= 40_000 ? "sale" : "unknown" };
  }
  return null;
}

export function parseBeds(text: string): number | null {
  if (/\bstudio\b/i.test(text) && !/\d\s*(bd|beds?|bedrooms?)\b/i.test(text)) return 0;
  // Building pages list ranges ("1-2 beds", "Studio - 2 bd"): report the smallest option.
  const range = /(studio|\d+)\s*(?:[-–]|to)\s*\d+\s*(?:bd|bds|beds?|bedrooms?|br)\b/i.exec(text);
  if (range?.[1]) return /studio/i.test(range[1]) ? 0 : Number(range[1]);
  const m = /(\d+(?:\.\d)?)\s*(?:bd|bds|beds?|bedrooms?|br)\b/i.exec(text);
  return m?.[1] ? Number(m[1]) : null;
}

export function parseBaths(text: string): number | null {
  const range = /(\d+(?:\.\d+)?)\s*(?:[-–]|to)\s*\d+(?:\.\d+)?\s*(?:ba|bas|baths?|bathrooms?)\b/i.exec(text);
  if (range?.[1]) return Number(range[1]);
  const m = /(\d+(?:\.\d+)?)\s*(?:ba|bas|baths?|bathrooms?)\b/i.exec(text);
  return m?.[1] ? Number(m[1]) : null;
}

export function parseSqft(text: string): number | null {
  const m =
    /([\d,]{3,6})\s*(?:[-–]|to)\s*[\d,]{3,6}\s*(?:sq\.?\s*ft\.?|sqft|square\s+feet|sf\b)/i.exec(text) ??
    /([\d,]{3,6})\s*(?:sq\.?\s*ft\.?|sqft|square\s+feet|sf\b)/i.exec(text);
  if (!m?.[1]) return null;
  const n = Number(m[1].replace(/,/g, ""));
  return n >= 150 && n <= 30_000 ? n : null;
}

/** Canonical amenity labels and the phrases that indicate them. */
export const AMENITY_PATTERNS: Array<{ key: string; label: string; re: RegExp }> = [
  { key: "doorman", label: "Doorman / front desk", re: /\b(doorman|door staff|24[- ]?(?:hour|hr)\s+(?:door|front desk|concierge|staff)|concierge|front desk)\b/i },
  { key: "elevator", label: "Elevator", re: /\belevators?\b/i },
  { key: "inUnitLaundry", label: "In-unit laundry", re: /\b(in[- ]unit\s+(?:laundry|washer|w\/d)|washer\s*(?:\/|and|&)\s*dryer\s+in[- ]unit|w\/d\s+in[- ]unit)\b/i },
  { key: "laundryInBuilding", label: "Laundry in building", re: /\b(laundry\s+(?:room|facilities|in building|on[- ]site)|shared laundry|on[- ]site laundry|common laundry)\b/i },
  { key: "centralAir", label: "Central air", re: /\bcentral\s+(?:air|a\/c|ac\b|air conditioning|cooling)|\bair conditioning\s*\(central\)/i },
  { key: "airConditioning", label: "Air conditioning", re: /\b(air conditioning|a\/c\b|wall unit ac|window ac)\b/i },
  { key: "dishwasher", label: "Dishwasher", re: /\bdishwasher\b/i },
  { key: "parking", label: "Parking", re: /\b(garage parking|parking (?:available|included|garage|space|spot)|assigned parking|indoor parking|heated garage)\b/i },
  { key: "gym", label: "Fitness center", re: /\b(fitness (?:center|room|centre)|gym)\b/i },
  { key: "pool", label: "Pool", re: /\b(swimming pool|pool)\b/i },
  { key: "packageRoom", label: "Package room / lockers", re: /\b(package\s+(?:room|lockers?|receiving|concierge|service)|amazon\s+(?:hub|lockers?)|parcel\s+lockers?|luxer)\b/i },
  { key: "rooftop", label: "Rooftop deck", re: /\broof\s?(?:top|deck)\b/i },
  { key: "storage", label: "Storage", re: /\b(storage\s+(?:unit|space|locker|room|cage)|bike\s+(?:storage|room))\b/i },
  { key: "balcony", label: "Balcony / patio", re: /\b(balcony|patio|private terrace)\b/i },
  { key: "secureEntry", label: "Controlled access", re: /\b(controlled access|secured?\s+(?:entry|building|lobby)|key\s?fob|intercom|buzzer entry|gated)\b/i },
  { key: "heatIncluded", label: "Heat included", re: /\bheat(?:ing)?\s+included\b/i },
];

function isNegated(text: string, index: number): boolean {
  const before = text.slice(Math.max(0, index - 14), index).toLowerCase();
  return /\b(no|not|without|lacks)\s+(?:\w+\s+)?$/.test(before);
}

export function findAmenities(text: string, extra: string[] = []): string[] {
  const found = new Set<string>();
  const hay = [text, ...extra].join("\n");
  for (const a of AMENITY_PATTERNS) {
    const m = a.re.exec(hay);
    if (m && !isNegated(hay, m.index)) found.add(a.label);
  }
  // Central air implies air conditioning; avoid listing both.
  if (found.has("Central air")) found.delete("Air conditioning");
  return [...found];
}

export function parsePets(text: string): PetPolicy {
  const t = text.toLowerCase();
  let cats: boolean | null = null;
  let dogs: boolean | null = null;
  if (/\bno pets\b|\bpets not allowed\b|\bpets: no\b/.test(t)) {
    cats = false;
    dogs = false;
  }
  if (/\bcats?\s*(?:ok|allowed|welcome|friendly)\b|\bcats?: (?:yes|allowed)/.test(t)) cats = true;
  if (/\bdogs?\s*(?:ok|allowed|welcome|friendly)\b|\bdogs?: (?:yes|allowed)/.test(t)) dogs = true;
  if (/\bno cats\b/.test(t)) cats = false;
  if (/\bno dogs\b/.test(t)) dogs = false;
  // "Pets - Yes" / "Pets: No" (Realtor.com key facts)
  if (/\bpets\s*[-:]\s*yes\b/.test(t) && cats === null && dogs === null) {
    cats = true;
    dogs = true;
  }
  if (/\bpets\s*[-:]\s*no\b/.test(t)) {
    cats = false;
    dogs = false;
  }
  if (/\bcats only\b/.test(t)) {
    cats = true;
    dogs = false;
  }
  if (/\bdogs only\b/.test(t)) {
    dogs = true;
    cats = false;
  }
  if (cats === null && dogs === null && /\bpet[- ]friendly\b|\bpets?\s+(?:ok|allowed|welcome)\b/.test(t)) {
    cats = true;
    dogs = true;
  }
  const note = /(?:pet (?:policy|rent|fee|deposit)[^.\n]{0,120})/i.exec(text)?.[0]?.trim() ?? null;
  return { cats, dogs, notes: note };
}

export function parseParking(text: string): { parking: string | null; fee: number | null } {
  // Split into whole sentences/segments (never mid-word), skip bare headings like "Parking", and
  // prefer a segment that actually describes the parking (garage, spaces, cost, included...).
  const segments = text
    .split(/[.\n|•]+/)
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter((s) => /\bparking\b/i.test(s) && s.length >= 14);
  const line = segments.find((s) => /garage|space|spot|assigned|covered|included|\$|available|lot|permit/i.test(s)) ?? segments[0] ?? null;
  const feeMatch = /parking[^$\n]{0,50}(\$\s?[\d,]{2,5})(?:\s*(?:\/|per)\s*(?:mo|month))?/i.exec(text);
  const fee = feeMatch?.[1] ? parseMoney(feeMatch[1]) : null;
  if (line && /\bno parking\b/i.test(line)) return { parking: "No parking advertised", fee: null };
  return { parking: line ? line.slice(0, 160) : null, fee: fee && fee < 2000 ? fee : null };
}

export function parseAvailability(text: string): string | null {
  const now = /\b(available\s+(?:now|immediately|today))\b/i.exec(text);
  if (now?.[1]) return "Available now";
  const date =
    /\b(?:available|move[- ]in(?: date)?|date available)\s*(?:on|from|:)?\s*((?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(?:,?\s+\d{4})?|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)/i.exec(
      text,
    );
  return date?.[1] ? `Available ${date[1]}` : null;
}

const FEE_RE =
  /\b(application fee|admin(?:istrative)? fee|move[- ]in fee|move[- ]out fee|amenity fee|community fee|damage (?:liability )?waiver|security deposit|holding deposit|pet (?:rent|fee|deposit)|elevator (?:reservation )?(?:fee|deposit)|hoa (?:fee|dues)|utility fee|trash fee|reservation fee|lease (?:initiation|processing) fee)\b[^$\n]{0,30}(\$\s?[\d,]+(?:\.\d{2})?)?/gi;

export function parseFees(text: string): Array<{ label: string; amount: number | null }> {
  const out = new Map<string, number | null>();
  for (const m of text.matchAll(FEE_RE)) {
    const label = (m[1] ?? "").toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
    const amount = m[2] ? parseMoney(m[2]) : null;
    const key = /^hoa/i.test(label) ? "HOA dues" : label;
    if (!out.has(key) || (out.get(key) === null && amount !== null)) out.set(key, amount);
  }
  // "$788/mo HOA" (amount before the label, as Zillow shows it)
  const hoa = /(\$\s?[\d,]+)\s*(?:\/\s*mo(?:nth)?|monthly|per month)\s*HOA\b/i.exec(text);
  if (hoa?.[1] && out.get("HOA dues") == null) out.set("HOA dues", parseMoney(hoa[1]));
  // "HOA $8,876/mo" (label before amount)
  const hoa2 = /\bHOA\s*(?:fee|dues)?\s*:?\s*(\$\s?[\d,]+)\s*(?:\/\s*mo(?:nth)?|monthly|per month)/i.exec(text);
  if (hoa2?.[1] && out.get("HOA dues") == null) out.set("HOA dues", parseMoney(hoa2[1]));
  // "$25/mo Monthly pet rent" (Redfin policies)
  const petRent = /(\$\s?[\d,]+)\s*\/\s*mo\s+monthly pet rent/i.exec(text);
  if (petRent?.[1] && out.get("Pet rent") == null) out.set("Pet rent", parseMoney(petRent[1]));
  return [...out.entries()].map(([label, amount]) => ({ label, amount }));
}

export function parsePropertyType(text: string, jsonLdTypes: string[] = []): PropertyType {
  if (jsonLdTypes.includes("SingleFamilyResidence")) return "single_family";
  const t = text.toLowerCase();
  if (/\bcondo(minium)?s?\b/.test(t)) return "condo";
  if (/\btown\s?(house|home)\b/.test(t)) return "townhouse";
  if (/\b(multi[- ]family|two[- ]flat|2[- ]flat|three[- ]flat|3[- ]flat|duplex)\b/.test(t)) return "multi_family";
  if (/\bsingle[- ]family\b/.test(t)) return "single_family";
  if (jsonLdTypes.includes("Apartment") || jsonLdTypes.includes("ApartmentComplex") || /\bapartments?\b/.test(t)) return "apartment";
  return "unknown";
}

export function parseManagement(text: string): string | null {
  const m =
    /\b(?:listed by|managed by|courtesy of|listing provided by|property management(?: company)?:?|management company:?|leasing agent:?)\s*:?\s*([A-Z][A-Za-z0-9&.,' -]{2,60}?)(?=\s*(?:\n|\||·|$|\(|\d{3}[-. ]\d{3}))/i.exec(
      text,
    );
  const name = m?.[1]?.trim().replace(/[.,]$/, "") ?? null;
  // "Listed by management company" names a role, not a company.
  if (!name || /^(?:the\s+)?(?:management company|property manager|owner|agent|landlord|broker)$/i.test(name)) return null;
  return name;
}

const ADDRESS_RE =
  /\b\d{1,6}(?:-\d{1,6})?\s+(?:[NSEW]\.?\s+)?(?:[A-Za-z0-9.']+\s){0,4}?(?:St|Street|Ave|Avenue|Blvd|Boulevard|Dr|Drive|Rd|Road|Ln|Lane|Pl|Place|Ct|Court|Pkwy|Parkway|Ter|Terrace|Way|Sq|Square|Cir|Circle|Hwy|Highway)\.?(?:\s+[NSEW]{1,2}\b)?(?:,?\s*(?:Apt|Apartment|Unit|#|Ste|Suite)\.?\s*#?[A-Za-z0-9-]+)?,?\s+[A-Z][A-Za-z .'-]{1,30},?\s+[A-Z]{2}\s+\d{5}\b/;

export function findAddressInText(text: string): string | null {
  return ADDRESS_RE.exec(text)?.[0]?.replace(/\s+/g, " ").trim() ?? null;
}

const QTY = String.raw`(?:up to\s+)?(\d+\/\d+|\d*\.\d+|\d+|one|two|three|four|six|eight|half(?:\s+an?)?)`;

/** "1 month free", "up to 1/2 month free", "6 weeks free", "$500 off first month" */
export function parseConcessions(text: string): string | null {
  const m = new RegExp(
    String.raw`\b(${QTY}\s+(?:weeks?|months?)\s+(?:of\s+rent\s+)?free[^.\n]{0,60}|\$[\d,]+\s+off[^.\n]{0,60}|(?:free|reduced)\s+(?:rent|month)[^.\n]{0,40})`,
    "i",
  ).exec(text);
  return m?.[1]?.trim() ?? null;
}

const WORD_NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, six: 6, eight: 8, half: 0.5, "half a": 0.5, "half an": 0.5 };

function quantity(raw: string): number {
  const w = WORD_NUM[raw.toLowerCase().replace(/\s+/g, " ")];
  if (w !== undefined) return w;
  const frac = /^(\d+)\/(\d+)$/.exec(raw);
  if (frac?.[1] && frac[2]) return Number(frac[1]) / Number(frac[2]);
  return Number(raw);
}

/**
 * Effective monthly rent for a weeks/months-free concession over a lease term (default 12 months).
 * "Up to" offers are computed at the advertised maximum, so treat the result as a best case.
 */
export function effectiveRent(rent: number, concession: string | null, leaseMonths = 12): number | null {
  if (!concession) return null;
  const m = new RegExp(String.raw`${QTY}\s+(weeks?|months?)\s+(?:of\s+rent\s+)?free`, "i").exec(concession);
  if (!m?.[1] || !m[2]) return null;
  const qty = quantity(m[1]);
  const freeMonths = /week/i.test(m[2]) ? (qty * 7) / 30.44 : qty;
  if (!(freeMonths > 0) || freeMonths >= leaseMonths) return null;
  return Math.round((rent * (leaseMonths - freeMonths)) / leaseMonths);
}
