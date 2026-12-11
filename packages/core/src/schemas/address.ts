import { z } from "zod";

/**
 * A parsed, USPS-style normalized US address.
 * The unit is kept separate so that every unit in a building resolves to the same building key.
 */
export const NormalizedAddress = z.object({
  /** The raw input string, untouched. */
  raw: z.string(),
  houseNumber: z.string().nullable(),
  /** Upper end of an address range ("400-410 N State St"), when present. */
  houseNumberTo: z.string().nullable(),
  preDirectional: z.string().nullable(), // N, S, E, W, NE...
  streetName: z.string().nullable(), // "STATE", "MARTIN LUTHER KING"
  streetSuffix: z.string().nullable(), // ST, AVE, BLVD...
  postDirectional: z.string().nullable(),
  unit: z.string().nullable(), // "1204", "4B", "GARDEN"
  unitDesignator: z.string().nullable(), // APT, UNIT, STE, #
  city: z.string().nullable(),
  state: z.string().nullable(), // two-letter code
  zip: z.string().nullable(), // 5-digit
  /** "400 E RANDOLPH ST" (no unit). */
  streetLine: z.string().nullable(),
  /** Deterministic building identity key: "400|E|RANDOLPH|ST||60601" style. */
  buildingKey: z.string().nullable(),
  /** Human display form without unit: "400 E Randolph St, Chicago, IL 60601". */
  display: z.string(),
  /** True when house number, street and (city+state or zip) are all present. */
  isComplete: z.boolean(),
});
export type NormalizedAddress = z.infer<typeof NormalizedAddress>;
