import type { ExtractedListing } from "../schemas/listing";
import type { RedFlag } from "../schemas/research";
import type { RequirementResult } from "../schemas/user";

export interface TourQuestion {
  id: string;
  question: string;
  /** Why LeaseLens suggests it, shown under the question. */
  reason: string;
  source: "red_flag" | "missing_info" | "preference" | "condo" | "conflict" | "fees";
  priority: number; // higher first
}

export interface TourInput {
  listing: ExtractedListing | null;
  flags: RedFlag[];
  requirements: RequirementResult[];
  buildingName: string | null;
  unit: string | null;
}

const MISSING_QUESTIONS: Record<string, string> = {
  price: "What is the monthly rent, and what is included in it?",
  parking: "Is parking available, and what does it cost per month?",
  "pet policy": "What is the pet policy, including any pet rent, fees or breed and weight limits?",
  availability: "When is the unit available, and what lease lengths are offered?",
  "management or agent": "Who manages the building, and who handles maintenance for this unit?",
  "square footage": "What is the square footage of the unit?",
};

const REQUIREMENT_QUESTIONS: Partial<Record<string, string>> = {
  centralAir: "Does this particular unit have central air conditioning, or window or wall units?",
  inUnitLaundry: "Is there a washer and dryer in the unit?",
  securePackages: "Does the building have a secure package receiving system (package room, lockers or door staff)?",
  secureEntry: "How is building entry secured (fob, intercom, door staff)?",
  noDoorman: "Is there a doorman or front desk, and is there a related monthly fee?",
  parking: "Is parking available for this unit, and what does it cost?",
  pets: "Will my pet be allowed, and are there pet fees, pet rent or restrictions?",
  moveIn: "Can the move-in date be adjusted to match my timeline?",
};

/** Deterministic, evidence-driven tour questions. No LLM involved. */
export function generateTourQuestions(input: TourInput): TourQuestion[] {
  const qs: TourQuestion[] = [];
  const add = (q: TourQuestion) => {
    if (!qs.some((x) => x.question === q.question)) qs.push(q);
  };

  for (const f of input.flags) {
    if (!f.question) continue;
    add({
      id: `flag-${f.id}`,
      question: f.question,
      reason: f.basis === "public_record" ? `Based on City records: ${f.title}` : f.basis === "resident_report" ? `Residents have reported: ${f.title.toLowerCase()}` : f.title,
      source: f.basis === "listing_inconsistency" ? "conflict" : "red_flag",
      priority: f.severity === "high" ? 100 : f.severity === "medium" ? 80 : 60,
    });
  }

  for (const r of input.requirements) {
    if (r.status !== "unverified") continue;
    const q = REQUIREMENT_QUESTIONS[r.key];
    if (!q) continue;
    add({ id: `req-${r.key}`, question: q, reason: `${r.importance === "must" ? "Must-have" : "Preference"} not yet verified: ${r.label.toLowerCase()}`, source: "preference", priority: r.importance === "must" ? 90 : 50 });
  }

  const l = input.listing;
  for (const m of l?.missing ?? []) {
    const q = MISSING_QUESTIONS[m];
    if (q) add({ id: `missing-${m}`, question: q, reason: `The listing does not show ${m}`, source: "missing_info", priority: 40 });
  }

  if (l?.propertyType === "condo") {
    add({ id: "condo-maintenance", question: "Since this is an individually owned condo, who handles repairs inside the unit: the owner, a property manager or the association?", reason: "Individually owned condos often split repair responsibility", source: "condo", priority: 70 });
    add({ id: "condo-hoa-fees", question: "Are there condo association move-in or move-out fees, deposits or elevator reservation requirements?", reason: "Common for condo buildings and often not in the listing", source: "condo", priority: 65 });
    add({ id: "condo-rules", question: "Can I see the association's rules for renters (pets, subletting, amenity access)?", reason: "Association rules can differ from the owner's terms", source: "condo", priority: 45 });
  }

  add({ id: "fees-total", question: "Are there any monthly fees not included in the advertised rent (utilities, trash, amenities, internet)?", reason: "Helps estimate the true monthly cost", source: "fees", priority: 55 });
  if ((l?.fees ?? []).length === 0) {
    add({ id: "fees-movein", question: "What is due at signing: deposit, application, admin and move-in fees?", reason: "No upfront fees are listed", source: "fees", priority: 50 });
  }

  return qs.sort((a, b) => b.priority - a.priority);
}

/** A concise, copy-ready inquiry message. Uses only the user's selected questions. */
export function composeInquiry(input: { addressLine: string; unit: string | null; buildingName: string | null; questions: string[] }): string {
  const where = [input.buildingName, input.addressLine + (input.unit ? `, unit ${input.unit}` : "")].filter(Boolean).join(" at ");
  const lines = [
    "Hi,",
    "",
    `I'm interested in the listing for ${where}. Before scheduling a tour, could you help with a few questions?`,
    "",
    ...input.questions.map((q, i) => `${i + 1}. ${q}`),
    "",
    "Thank you!",
  ];
  return lines.join("\n");
}
