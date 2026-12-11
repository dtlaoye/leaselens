import { effectiveRent } from "../extraction/facts";
import type { ExtractedListing } from "../schemas/listing";

export interface CostLine {
  label: string;
  amount: number | null; // null = unknown, ask
  basis: "listing" | "user" | "estimate";
}

export interface CostEstimate {
  monthly: number | null;
  monthlyLines: CostLine[];
  effectiveMonthlyRent: number | null;
  moveIn: number | null;
  moveInLines: CostLine[];
  unknowns: string[];
}

export interface CostOptions {
  needsParking: boolean;
  hasPet: boolean;
  /** User's own estimate for utilities and other recurring costs. */
  extraMonthly: number | null;
}

const MONTHLY_FEE = /pet rent|amenity fee|community fee|damage (?:liability )?waiver|utility fee|trash fee|hoa (?:fee|dues)/i;
const UPFRONT_FEE = /application|admin|move[- ]in|security deposit|holding deposit|pet (?:fee|deposit)|elevator|reservation|lease (?:initiation|processing)/i;

/** Estimate total monthly cost and move-in cost from advertised numbers. Unknowns are listed, not guessed. */
export function estimateCosts(l: ExtractedListing, opts: CostOptions): CostEstimate {
  const unknowns: string[] = [];
  const rent = l.kind !== "sale" ? l.price : null;
  const monthlyLines: CostLine[] = [{ label: "Rent", amount: rent, basis: "listing" }];
  if (rent === null) unknowns.push("rent");

  if (opts.needsParking) {
    monthlyLines.push({ label: "Parking", amount: l.parkingFee, basis: "listing" });
    if (l.parkingFee === null) unknowns.push("parking cost");
  }
  for (const f of l.fees) {
    if (!MONTHLY_FEE.test(f.label)) continue;
    if (/pet/i.test(f.label) && !opts.hasPet) continue;
    monthlyLines.push({ label: f.label, amount: f.amount, basis: "listing" });
    if (f.amount === null) unknowns.push(f.label.toLowerCase());
  }
  if (opts.extraMonthly !== null) monthlyLines.push({ label: "Utilities and other (your estimate)", amount: opts.extraMonthly, basis: "user" });

  const known = monthlyLines.filter((x) => x.amount !== null);
  const monthly = rent === null ? null : known.reduce((s, x) => s + (x.amount ?? 0), 0);

  const moveInLines: CostLine[] = [{ label: "First month's rent", amount: rent, basis: "listing" }];
  for (const f of l.fees) {
    if (!UPFRONT_FEE.test(f.label)) continue;
    if (/pet/i.test(f.label) && !opts.hasPet) continue;
    moveInLines.push({ label: f.label, amount: f.amount, basis: "listing" });
    if (f.amount === null) unknowns.push(f.label.toLowerCase());
  }
  if (!l.fees.some((f) => /deposit/i.test(f.label))) unknowns.push("security deposit");
  const moveIn = rent === null ? null : moveInLines.reduce((s, x) => s + (x.amount ?? 0), 0);

  return {
    monthly,
    monthlyLines,
    effectiveMonthlyRent: rent !== null ? effectiveRent(rent, l.concessions) : null,
    moveIn,
    moveInLines,
    unknowns: [...new Set(unknowns)],
  };
}
