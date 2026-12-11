import type { Fact } from "../schemas/common";
import type { ExtractedListing } from "../schemas/listing";
import type { Preferences, RequirementKey, RequirementResult, RequirementStatus } from "../schemas/user";

export const REQUIREMENT_LABELS: Record<RequirementKey, string> = {
  budget: "Within budget",
  bedrooms: "Bedrooms",
  moveIn: "Move-in date",
  neighborhoods: "Preferred neighborhood",
  centralAir: "Central air conditioning",
  inUnitLaundry: "In-unit laundry",
  securePackages: "Secure package receiving",
  secureEntry: "Secure building entry",
  noDoorman: "No doorman",
  parking: "Parking",
  pets: "Pet friendly",
  commute: "Commute time",
};

export interface EvaluateContext {
  listing: ExtractedListing | null;
  /** Building facts from public records or confirmed sources. */
  facts: Fact[];
  commuteMinutes: number | null;
  /** Free text that may contain a neighborhood name (address, listing text). */
  locationText: string;
  now?: Date;
}

function has(amenities: string[], label: string): boolean {
  return amenities.some((a) => a.toLowerCase().includes(label.toLowerCase()));
}

function parseAvailableDate(availability: string, now: Date): Date | null {
  if (/now|immediately|today/i.test(availability)) return now;
  const raw = availability.replace(/^Available\s+/i, "");
  const withYear = /\d{4}/.test(raw) ? raw : `${raw} ${now.getFullYear()}`;
  const d = new Date(withYear);
  if (Number.isNaN(d.getTime())) return null;
  // "Jan 15" seen in December means next January.
  if (!/\d{4}/.test(raw) && d.getTime() < now.getTime() - 60 * 86400_000) d.setFullYear(d.getFullYear() + 1);
  return d;
}

/**
 * Classify each enabled requirement as meets / fails / unverified.
 * Unknown information is always "unverified", never a failure.
 */
export function evaluateRequirements(prefs: Preferences, ctx: EvaluateContext): RequirementResult[] {
  const now = ctx.now ?? new Date();
  const l = ctx.listing;
  const amenities = l?.amenities ?? [];
  const confirmed = ctx.facts.filter((f) => f.status === "confirmed").map((f) => `${f.label}: ${f.value}`);
  const results: RequirementResult[] = [];

  const push = (key: RequirementKey, status: RequirementStatus, detail: string, basis: string | null) => {
    const importance = prefs.importance[key] ?? "off";
    if (importance === "off") return;
    results.push({ key, label: REQUIREMENT_LABELS[key], importance, status, detail, basis });
  };

  // Budget
  if (prefs.budgetMax !== null) {
    const monthly = l?.price !== null && l?.price !== undefined && l.kind !== "sale" ? l.price + (l.parkingFee && prefs.importance.parking !== "off" ? l.parkingFee : 0) : null;
    if (monthly === null) push("budget", "unverified", "Monthly rent is not listed", null);
    else push("budget", monthly <= prefs.budgetMax ? "meets" : "fails", `$${monthly.toLocaleString("en-US")}/mo vs budget $${prefs.budgetMax.toLocaleString("en-US")}`, "Listing");
  }

  if (prefs.bedroomsMin !== null) {
    if (l?.beds === null || l?.beds === undefined) push("bedrooms", "unverified", "Bedroom count not listed", null);
    else push("bedrooms", l.beds >= prefs.bedroomsMin ? "meets" : "fails", `${l.beds === 0 ? "Studio" : `${l.beds} bd`} (want ${prefs.bedroomsMin}+)`, "Listing");
  }

  if (prefs.moveInDate) {
    const desired = new Date(prefs.moveInDate + "T00:00:00");
    const avail = l?.availability ? parseAvailableDate(l.availability, now) : null;
    if (!avail) push("moveIn", "unverified", "Availability not listed", null);
    else push("moveIn", avail.getTime() <= desired.getTime() + 86400_000 ? "meets" : "fails", `${l?.availability} (want ${prefs.moveInDate})`, "Listing");
  }

  if (prefs.neighborhoods.length > 0) {
    const hit = prefs.neighborhoods.find((n) => ctx.locationText.toLowerCase().includes(n.toLowerCase()));
    push("neighborhoods", hit ? "meets" : "unverified", hit ? `Mentions ${hit}` : "Neighborhood not confirmed", hit ? "Listing" : null);
  }

  if (has(amenities, "Central air") || confirmed.some((c) => /central air/i.test(c))) push("centralAir", "meets", "Central air advertised", "Listing (advertised)");
  else if (has(amenities, "Air conditioning")) push("centralAir", "unverified", "AC advertised, but not confirmed as central air", "Listing");
  else push("centralAir", "unverified", "Not mentioned in the listing", null);

  if (has(amenities, "In-unit laundry")) push("inUnitLaundry", "meets", "In-unit laundry advertised", "Listing (advertised)");
  else if (has(amenities, "Laundry in building")) push("inUnitLaundry", "unverified", "Only shared laundry is mentioned", "Listing");
  else push("inUnitLaundry", "unverified", "Not mentioned in the listing", null);

  if (has(amenities, "Package")) push("securePackages", "meets", "Package room or lockers advertised", "Listing (advertised)");
  else if (has(amenities, "Doorman")) push("securePackages", "unverified", "Door staff advertised; package handling not confirmed", "Listing");
  else push("securePackages", "unverified", "Not mentioned in the listing", null);

  if (has(amenities, "Controlled access") || has(amenities, "Doorman")) push("secureEntry", "meets", "Controlled access or door staff advertised", "Listing (advertised)");
  else push("secureEntry", "unverified", "Not mentioned in the listing", null);

  if (has(amenities, "Doorman")) push("noDoorman", "fails", "Door staff advertised", "Listing");
  else push("noDoorman", "unverified", "No door staff mentioned", null);

  if (l?.parking && /no parking/i.test(l.parking)) push("parking", "fails", "Listing says no parking", "Listing");
  else if (has(amenities, "Parking") || l?.parking) push("parking", "meets", l?.parkingFee ? `Parking advertised ($${l.parkingFee}/mo)` : "Parking advertised", "Listing (advertised)");
  else push("parking", "unverified", "Not mentioned in the listing", null);

  if (prefs.pets !== "none") {
    const needCat = prefs.pets === "cat" || prefs.pets === "cat_and_dog";
    const needDog = prefs.pets === "dog" || prefs.pets === "cat_and_dog";
    const cats = l?.pets.cats ?? null;
    const dogs = l?.pets.dogs ?? null;
    const fails = (needCat && cats === false) || (needDog && dogs === false);
    const meets = (!needCat || cats === true) && (!needDog || dogs === true);
    push("pets", fails ? "fails" : meets ? "meets" : "unverified", fails ? "Listing restricts your pet" : meets ? "Your pet is allowed per listing" : "Pet policy not confirmed", fails || meets ? "Listing" : null);
  }

  if (prefs.commuteMaxMinutes !== null && prefs.commuteDestination) {
    if (ctx.commuteMinutes === null) push("commute", "unverified", "Commute not calculated", null);
    else push("commute", ctx.commuteMinutes <= prefs.commuteMaxMinutes ? "meets" : "fails", `${ctx.commuteMinutes} min (max ${prefs.commuteMaxMinutes})`, "Google Maps");
  }

  return results;
}

export function summarizeRequirements(results: RequirementResult[]) {
  return {
    meets: results.filter((r) => r.status === "meets").length,
    fails: results.filter((r) => r.status === "fails").length,
    unverified: results.filter((r) => r.status === "unverified").length,
    mustFails: results.filter((r) => r.status === "fails" && r.importance === "must").length,
  };
}
