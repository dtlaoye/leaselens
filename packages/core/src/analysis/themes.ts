import type { EvidenceItem, ThemeCategory, ThemeFinding } from "../schemas/research";

export const THEME_LABELS: Record<ThemeCategory, string> = {
  maintenance: "Building maintenance",
  management: "Property management",
  responsiveness: "Management responsiveness",
  packages: "Package security",
  access_security: "Building access and security",
  noise: "Noise and soundproofing",
  pests: "Pests",
  cleanliness: "Cleanliness",
  elevators: "Elevator reliability",
  heating_cooling: "Heating and air conditioning",
  parking: "Parking",
  internet: "Internet reliability",
  plumbing_water: "Water pressure and plumbing",
  fees: "Hidden fees and deposits",
  move_in_out: "Move-in and move-out",
  amenities: "Amenities",
  location: "Location and accessibility",
};

interface Pattern {
  neg?: RegExp;
  pos?: RegExp;
}

/**
 * Deterministic keyword taxonomy. Intentionally conservative: it only catches explicit phrases,
 * so a theme shown here is always traceable to a quoted sentence.
 */
export const THEME_PATTERNS: Record<ThemeCategory, Pattern> = {
  maintenance: {
    neg: /\b(maintenance (?:is|was|has been) (?:slow|terrible|awful|bad|horrible|nonexistent)|never (?:got )?fixed|took (?:weeks|months) to (?:fix|repair)|work orders? (?:ignored|never)|broken (?:for|since))/i,
    pos: /\b(maintenance (?:is|was|team is) (?:quick|fast|great|responsive|excellent|amazing)|fixed (?:it )?(?:quickly|the same day|within a day))/i,
  },
  management: {
    neg: /\b(management (?:is|was|company is) (?:terrible|awful|rude|unprofessional|horrible|bad|the worst)|rude (?:staff|manager|leasing)|slumlord|worst (?:landlord|management))/i,
    pos: /\b(management (?:is|was|team is) (?:great|friendly|helpful|professional|amazing|wonderful))/i,
  },
  responsiveness: {
    neg: /\b((?:never|don't|doesn't|didn't|won't) (?:respond|answer|call (?:me |us )?back|reply|return (?:calls|emails))|unresponsive|ignored (?:my|our) (?:emails?|calls?|requests?)|no response)/i,
    pos: /\b((?:quick|fast|prompt) (?:to )?respon(?:d|se)|very responsive|always responds?)/i,
  },
  packages: {
    neg: /\b(packages? (?:were |was |get |got |keep getting )?(?:stolen|missing|lost|went missing)|stolen packages?|package theft|porch pirates?)/i,
    pos: /\b(package (?:room|lockers?|system) (?:is|are)? ?(?:great|secure|convenient))/i,
  },
  access_security: {
    neg: /\b(break[- ]?ins?|broken into|(?:door|lock|gate|intercom|buzzer) (?:doesn't|won't|didn't|never) (?:lock|work|close)|propped open|strangers? (?:in|inside|entering) the building|security (?:is|was) (?:lax|poor|bad|nonexistent)|unsecured (?:entrance|door|lobby))/i,
    pos: /\b((?:feel|felt) (?:very )?safe in the building|secure building|great security)/i,
  },
  noise: {
    neg: /\b(noisy|very loud|thin walls|paper[- ]thin|hear (?:everything|my neighbors|the neighbors|footsteps)|noise (?:complaints?|issues?|problems?))/i,
    pos: /\b(very quiet|quiet building|well soundproofed|soundproof)/i,
  },
  pests: {
    neg: /\b(roach(?:es)?|cockroach(?:es)?|mice|mouse droppings|rats?|bed ?bugs?|pests?|infest(?:ed|ation)|rodents?|vermin)\b/i,
  },
  cleanliness: {
    neg: /\b(dirty|filthy|smells? (?:like|of|bad)|trash everywhere|unclean|gross hallways?)\b/i,
    pos: /\b(very clean|spotless|well[- ]kept|clean building|clean common areas)\b/i,
  },
  elevators: {
    neg: /\b(elevators? (?:is |are |was |were )?(?:always |constantly |often |frequently |usually )?(?:broken|down|out of (?:service|order)|not working|stuck)|elevator (?:outages?|issues|problems))/i,
    pos: /\belevators? (?:are|is) (?:fast|reliable|always working)/i,
  },
  heating_cooling: {
    neg: /\b(no heat|heat (?:doesn't|didn't|never|wouldn't) work|freezing (?:in|cold)|(?:ac|a\/c|air conditioning) (?:broke|broken|doesn't work|didn't work|went out)|no (?:ac|a\/c|air conditioning)|too hot in the summer)/i,
    pos: /\b((?:great|good|strong) (?:heat|heating|ac|air conditioning)|central air works)/i,
  },
  parking: {
    neg: /\b(parking (?:is|was) (?:terrible|a nightmare|impossible|expensive|limited|hard)|no parking|got towed|towed my car)/i,
    pos: /\b((?:easy|plenty of|convenient|ample) parking)/i,
  },
  internet: {
    neg: /\b((?:internet|wi-?fi) (?:is|was|keeps)? ?(?:slow|terrible|unreliable|spotty|down|dropping)|only one (?:internet|isp) (?:provider|option))/i,
    pos: /\b((?:fast|reliable|great) (?:internet|wi-?fi|fiber))/i,
  },
  plumbing_water: {
    neg: /\b(low water pressure|no hot water|leak(?:s|ing|ed)? (?:from|in|through)|flood(?:ed|ing)|water damage|clogged|backed up|mold|sewage)\b/i,
    pos: /\b((?:great|good|strong) water pressure|plenty of hot water)\b/i,
  },
  fees: {
    neg: /\b(hidden fees?|junk fees?|unexpected (?:fees?|charges?)|kept (?:my|our) (?:entire |whole )?(?:security )?deposit|deposit (?:was )?(?:never|not) returned|charged (?:us|me) for (?:normal|everything)|nickel and dime)/i,
  },
  move_in_out: {
    neg: /\b(move[- ]in (?:was )?(?:a nightmare|terrible|delayed)|unit (?:wasn't|was not) (?:ready|clean)|move[- ]out (?:charges|fees were))/i,
    pos: /\b((?:smooth|easy) move[- ]in)/i,
  },
  amenities: {
    neg: /\b((?:gym|pool|rooftop|amenities|fitness center) (?:is|are|was)? ?(?:always closed|closed|broken|outdated|dirty))/i,
    pos: /\b((?:great|love the|nice|beautiful|amazing) (?:gym|pool|rooftop|amenities|lobby|fitness center|views?)|(?:gym|pool|rooftop|amenities|lobby|fitness center) (?:is|are) (?:great|amazing|nice|beautiful))/i,
  },
  location: {
    neg: /\b(far from (?:the )?(?:train|transit|grocery|el)|inconvenient location|long commute)/i,
    pos: /\b((?:great|perfect|amazing|convenient|unbeatable) location|close to (?:the )?(?:train|el|cta|lake|grocery|transit)|very walkable)/i,
  },
};

function sentences(text: string): string[] {
  return text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"'])/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function clip(s: string, max = 180): string {
  return s.length <= max ? s : s.slice(0, max - 1).trimEnd() + "…";
}

/**
 * Keyword theme analysis over evidence items whose provider permits derived analysis.
 * Returns findings with mention counts, distinct sources (isolated vs recurring) and recency.
 */
export function analyzeThemesKeyword(items: EvidenceItem[]): ThemeFinding[] {
  const allowed = items.filter((i) => i.analysisAllowed);
  const acc = new Map<
    ThemeCategory,
    { pos: string[]; neg: string[]; ids: Set<string>; mentions: number; dates: string[] }
  >();
  for (const item of allowed) {
    for (const sentence of sentences(`${item.title ? item.title + ". " : ""}${item.text}`)) {
      for (const [cat, p] of Object.entries(THEME_PATTERNS) as Array<[ThemeCategory, Pattern]>) {
        const neg = p.neg?.test(sentence) ?? false;
        const pos = !neg && (p.pos?.test(sentence) ?? false);
        if (!neg && !pos) continue;
        const a = acc.get(cat) ?? { pos: [], neg: [], ids: new Set<string>(), mentions: 0, dates: [] };
        a.mentions++;
        a.ids.add(item.id);
        if (item.date) a.dates.push(item.date);
        const quote = clip(sentence);
        if (neg && a.neg.length < 4 && !a.neg.includes(quote)) a.neg.push(quote);
        if (pos && a.pos.length < 4 && !a.pos.includes(quote)) a.pos.push(quote);
        acc.set(cat, a);
      }
    }
  }
  const findings: ThemeFinding[] = [];
  for (const [category, a] of acc) {
    const sorted = [...a.dates].sort();
    const sentiment = a.neg.length && a.pos.length ? "mixed" : a.neg.length ? "negative" : a.pos.length ? "positive" : "neutral";
    findings.push({
      category,
      sentiment,
      mentions: a.mentions,
      distinctSources: a.ids.size,
      pattern: a.ids.size >= 2 ? "recurring" : "isolated",
      positives: a.pos,
      negatives: a.neg,
      evidenceIds: [...a.ids],
      newestDate: sorted[sorted.length - 1] ?? null,
      oldestDate: sorted[0] ?? null,
      method: "keyword",
    });
  }
  return findings.sort((x, y) => y.distinctSources - x.distinctSources || y.mentions - x.mentions);
}
