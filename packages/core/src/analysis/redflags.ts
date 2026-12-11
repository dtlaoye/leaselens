import { nameSimilarity } from "../resolution/similarity";
import type { ExtractedListing } from "../schemas/listing";
import type { PublicRecord, RecordCategory, RedFlag, ThemeCategory, ThemeFinding } from "../schemas/research";
import { RECORD_CATEGORY_LABELS } from "./records";
import { THEME_LABELS } from "./themes";

export interface RedFlagInput {
  listing: ExtractedListing | null;
  records: PublicRecord[];
  themes: ThemeFinding[];
  officialName: string | null;
  altNames: string[];
  unit: string | null;
  now?: Date;
}

const SEVERITY_RANK = { high: 3, medium: 2, low: 1 } as const;

const RECORD_FLAG_COPY: Partial<Record<RecordCategory, { title: string; question: string }>> = {
  elevator: { title: "Elevator violations on record", question: "Have the elevator violations cited by the city been corrected, and how often are elevators out of service?" },
  pests: { title: "Pest-related records", question: "When was the building last treated for pests, and is there a regular extermination schedule?" },
  heating_cooling: { title: "Heating or cooling problems on record", question: "Have the heating and cooling problems on record been fixed? Who controls the heat and AC for this unit?" },
  plumbing_water: { title: "Water or plumbing problems on record", question: "Have there been any leaks, flooding or water pressure problems in this unit or the units above it?" },
  access_security: { title: "Door, lock or entry violations", question: "Have the entry door and lock violations been fixed? How is building access controlled?" },
  fire_life_safety: { title: "Fire and life safety violations", question: "Have the fire and life safety violations been corrected? When were smoke and CO detectors last checked?" },
};

const THEME_QUESTIONS: Partial<Record<ThemeCategory, string>> = {
  packages: "Does the building have a secure package room or lockers? Have there been package thefts recently?",
  elevators: "Residents mention elevator problems. Have they been resolved, and how long do outages usually last?",
  pests: "Residents mention pests. What pest control does the building use, and how often?",
  responsiveness: "How are maintenance requests submitted, and what is the typical response time?",
  maintenance: "How are maintenance requests handled, and who is responsible for repairs in this unit?",
  fees: "Are there any fees not included in the advertised rent? How are security deposit deductions handled?",
  noise: "How is the soundproofing between units? Are there quiet hours?",
  heating_cooling: "How are heat and air conditioning controlled in this unit?",
  plumbing_water: "Have there been leaks or water pressure problems in this unit?",
  access_security: "How is building access controlled, and have there been security incidents?",
  management: "Who manages the building day to day, and how can residents reach them?",
};

function withinMonths(date: string | null, months: number, now: Date): boolean {
  if (!date) return false;
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return false;
  const cutoff = new Date(now);
  cutoff.setMonth(cutoff.getMonth() - months);
  return d >= cutoff;
}

function newest(dates: Array<string | null>): string | null {
  return dates.filter((d): d is string => Boolean(d)).sort().at(-1) ?? null;
}

/**
 * Derive red flags from public records, resident themes and listing inconsistencies.
 * Each flag carries its basis so the UI never presents an allegation as a documented fact.
 */
export function deriveRedFlags(input: RedFlagInput): RedFlag[] {
  const now = input.now ?? new Date();
  const flags: RedFlag[] = [];

  // --- Documented inspection findings (violations), last 24 months ---
  const violations = input.records.filter((r) => r.kind === "violation" && withinMonths(r.date, 24, now));
  const byCat = new Map<RecordCategory, PublicRecord[]>();
  for (const v of violations) byCat.set(v.category, [...(byCat.get(v.category) ?? []), v]);
  for (const [cat, list] of byCat) {
    const copy = RECORD_FLAG_COPY[cat];
    if (!copy) continue;
    const open = list.filter((r) => /OPEN/i.test(r.status ?? "")).length;
    const severity = list.length >= 4 || (open > 0 && list.length >= 2) ? "high" : list.length >= 2 || open > 0 ? "medium" : "low";
    flags.push({
      id: `record-${cat}`,
      title: list.length > 1 ? `${copy.title} (${list.length})` : copy.title,
      detail: `${list.length} City inspection finding${list.length === 1 ? "" : "s"} in the last 24 months${open ? `, ${open} still open` : ""}.`,
      severity,
      basis: "public_record",
      count: list.length,
      newestDate: newest(list.map((r) => r.date)),
      evidenceIds: list.map((r) => r.id),
      question: copy.question,
    });
  }

  const openAll = input.records.filter((r) => r.kind === "violation" && /OPEN/i.test(r.status ?? ""));
  if (openAll.length >= 3) {
    flags.push({
      id: "record-open",
      title: `${openAll.length} open building code violations`,
      detail: "These violations are listed as open in City records. Open status can lag behind repairs.",
      severity: openAll.length >= 8 ? "high" : "medium",
      basis: "public_record",
      count: openAll.length,
      newestDate: newest(openAll.map((r) => r.date)),
      evidenceIds: openAll.map((r) => r.id),
      question: "Several violations are still open in City records. What is the plan and timeline to resolve them?",
    });
  }

  // --- Resident complaints filed with the city (311): allegations, not inspection findings ---
  const complaints = input.records.filter((r) => r.kind === "complaint_311" && withinMonths(r.date, 24, now));
  const compByCat = new Map<RecordCategory, PublicRecord[]>();
  for (const c of complaints) compByCat.set(c.category, [...(compByCat.get(c.category) ?? []), c]);
  for (const [cat, list] of compByCat) {
    if (list.length < 2 && cat !== "pests" && cat !== "heating_cooling" && cat !== "plumbing_water") continue;
    flags.push({
      id: `complaint-${cat}`,
      title: `311 complaints: ${RECORD_CATEGORY_LABELS[cat].toLowerCase()} (${list.length})`,
      detail: `${list.length} resident complaint${list.length === 1 ? "" : "s"} filed with the City in the last 24 months. A complaint is not an inspection finding.`,
      severity: list.length >= 4 ? "medium" : "low",
      basis: "resident_report",
      count: list.length,
      newestDate: newest(list.map((r) => r.date)),
      evidenceIds: list.map((r) => r.id),
      question: RECORD_FLAG_COPY[cat]?.question ?? null,
    });
  }

  // --- Construction ---
  const bigPermits = input.records.filter(
    (r) => r.kind === "permit" && withinMonths(r.date, 12, now) && ((r.cost ?? 0) >= 250_000 || /WRECK|DEMOLI|NEW CONSTRUCTION|FACADE|MASONRY|SCAFFOLD/i.test(`${r.title} ${r.detail ?? ""}`)),
  );
  if (bigPermits.length > 0) {
    flags.push({
      id: "permit-construction",
      title: "Significant construction permitted recently",
      detail: `${bigPermits.length} permit${bigPermits.length === 1 ? "" : "s"} for major work issued in the last 12 months. Work may cause noise or limit amenities.`,
      severity: "low",
      basis: "public_record",
      count: bigPermits.length,
      newestDate: newest(bigPermits.map((r) => r.date)),
      evidenceIds: bigPermits.map((r) => r.id),
      question: "Is any construction or renovation underway or planned that could affect this unit or common areas?",
    });
  }

  // --- Resident themes (reviews, notes the user pasted) ---
  for (const t of input.themes) {
    if (t.sentiment !== "negative" && t.sentiment !== "mixed") continue;
    if (t.pattern === "isolated" && !["pests", "packages", "plumbing_water", "access_security", "fees"].includes(t.category)) continue;
    flags.push({
      id: `theme-${t.category}`,
      title: `${t.pattern === "recurring" ? "Recurring" : "Isolated"} resident reports: ${THEME_LABELS[t.category].toLowerCase()}`,
      detail: `${t.distinctSources} source${t.distinctSources === 1 ? " mentions" : "s mention"} this. These are resident accounts and have not been verified.`,
      severity: t.pattern === "recurring" && t.distinctSources >= 3 ? "medium" : "low",
      basis: "resident_report",
      count: t.distinctSources,
      newestDate: t.newestDate,
      evidenceIds: t.evidenceIds,
      question: THEME_QUESTIONS[t.category] ?? null,
    });
  }

  // --- Listing inconsistencies ---
  const l = input.listing;
  if (l?.advertisedBuildingName && input.officialName) {
    const best = Math.max(...[input.officialName, ...input.altNames].map((n) => nameSimilarity(n, l.advertisedBuildingName)));
    if (best < 0.5) {
      flags.push({
        id: "listing-name",
        title: "Listing name differs from records",
        detail: `The listing calls the building "${l.advertisedBuildingName}", but records name it "${input.officialName}". It may be a former or marketing name.`,
        severity: "low",
        basis: "listing_inconsistency",
        count: 1,
        newestDate: null,
        evidenceIds: [],
        question: `Is "${l.advertisedBuildingName}" the same building as "${input.officialName}"?`,
      });
    }
  }
  if (l && l.propertyType === "condo" && !input.unit) {
    flags.push({
      id: "listing-unit",
      title: "Unit number not listed",
      detail: "This condo listing does not show a unit number, so unit-specific details cannot be checked.",
      severity: "low",
      basis: "listing_inconsistency",
      count: 1,
      newestDate: null,
      evidenceIds: [],
      question: "What is the unit number?",
    });
  }

  return flags.sort(
    (a, b) =>
      SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] ||
      (b.basis === "public_record" ? 1 : 0) - (a.basis === "public_record" ? 1 : 0) ||
      (b.newestDate ?? "").localeCompare(a.newestDate ?? ""),
  );
}
