import type { RecordCategory } from "../schemas/research";

/** Map a building record (violation text, bureau, 311 type, permit description) to a category. */
export function categorizeRecord(text: string, bureau: string | null = null): RecordCategory {
  const t = `${bureau ?? ""} ${text}`.toUpperCase();
  if (/ELEVA|ESCALATOR|CONVEY/.test(t)) return "elevator";
  if (/RODENT|RAT\b|RATS\b|ROACH|INSECT|PEST|BED ?BUG|VERMIN|MICE|EXTERMINAT/.test(t)) return "pests";
  if (/\bHEAT|FURNACE|BOILER|NO AIR CONDITIONING|COOLING|VENTILAT|HVAC|REFRIGERAT/.test(t)) return "heating_cooling";
  if (/PLUMB|WATER|LEAK|SEWER|DRAIN|TOILET|SINK|FLOOD|BASEMENT/.test(t)) return "plumbing_water";
  if (/SMOKE DETECT|CARBON MONOXIDE|FIRE|SPRINKLER|EXIT|EGRESS|ALARM/.test(t)) return "fire_life_safety";
  if (/\bDOOR|LOCK|INTERCOM|SECURITY|ENTRY|BUZZER|GATE\b/.test(t)) return "access_security";
  if (/ELECTRIC|WIRING|OUTLET|PANEL/.test(t)) return "electrical";
  if (/GARBAGE|SANITATION|TRASH|REFUSE|DEBRIS/.test(t)) return "sanitation";
  if (/WRECK|DEMOLI|NEW CONSTRUCTION|EXCAVAT|SCAFFOLD|MASONRY|FACADE|TUCKPOINT|ROOF|PORCH|STRUCTURAL/.test(t)) return "construction";
  if (/REPAIR|MAINTAIN|PAINT|PLASTER|STAIR|WINDOW|FLOOR|CEILING|WALL|GUTTER/.test(t)) return "maintenance";
  return "other";
}

export const RECORD_CATEGORY_LABELS: Record<RecordCategory, string> = {
  elevator: "Elevators",
  pests: "Pests",
  heating_cooling: "Heating and cooling",
  plumbing_water: "Plumbing and water",
  access_security: "Doors, locks and entry",
  fire_life_safety: "Fire and life safety",
  maintenance: "General maintenance",
  electrical: "Electrical",
  construction: "Structure and construction",
  sanitation: "Sanitation",
  other: "Other",
};
