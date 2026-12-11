import type { NormalizedAddress } from "../schemas/address";
import {
  DIRECTIONALS,
  ORDINAL_WORDS,
  STATE_CODES,
  STREET_SUFFIXES,
  UNIT_DESIGNATORS,
  US_STATES,
  displaySuffix,
} from "./abbreviations";

const HOUSE_NUMBER = /^(\d+[A-Z]?)(?:-(\d+[A-Z]?))?$/;
const UNIT_SEGMENT = /^(?:(APARTMENT|APT|UNIT|SUITE|STE|FLOOR|FL|ROOM|RM|PENTHOUSE|LOFT|BASEMENT|BSMT|NO)\s*#?\s*|#\s*)([A-Z0-9][A-Z0-9-]*)$/;
const GLUED_UNIT = /^(APT|UNIT|STE)(\d[A-Z0-9-]*)$/;
const BARE_UNIT = /^[A-Z]?\d{1,5}[A-Z]?(?:-[A-Z0-9]{1,4})?$/;

export function titleCase(input: string): string {
  return input
    .toLowerCase()
    .split(" ")
    .filter(Boolean)
    .map((word) => {
      if (/^\d+(st|nd|rd|th)$/.test(word)) return word; // 5th
      if (/^(mc)([a-z])/.test(word)) return "Mc" + word.charAt(2).toUpperCase() + word.slice(3);
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(" ")
    .replace(/(^|[\s-])([a-z])/g, (_, p: string, c: string) => p + c.toUpperCase());
}

export function normalizeUnit(value: string | null | undefined): string | null {
  if (!value) return null;
  let v = value.toUpperCase().replace(/\./g, "").replace(/^(APARTMENT|APT|UNIT|SUITE|STE)[-_]/, "$1 ").trim();
  const seg = UNIT_SEGMENT.exec(v);
  if (seg?.[2]) v = seg[2];
  v = v.replace(/^#+/, "").replace(/^-+/, "").trim();
  if (!v || v.length > 12) return null;
  return v;
}

function extractStateAndZip(input: string): { rest: string; state: string | null; zip: string | null } {
  let rest = input.trim().replace(/,\s*$/, "");
  let zip: string | null = null;
  let state: string | null = null;

  const zipMatch = /[\s,]*\b(\d{5})(?:-\d{4})?\s*$/.exec(rest);
  if (zipMatch && zipMatch.index > 0) {
    zip = zipMatch[1] ?? null;
    rest = rest.slice(0, zipMatch.index).trim().replace(/,\s*$/, "");
  }

  const codeMatch = /(?:,\s*|\s)([A-Z]{2})\s*$/.exec(rest);
  if (codeMatch?.[1] && STATE_CODES.has(codeMatch[1])) {
    state = codeMatch[1];
    rest = rest.slice(0, codeMatch.index).trim().replace(/,\s*$/, "");
  } else {
    for (const [name, code] of Object.entries(US_STATES)) {
      if (rest.endsWith(", " + name) || rest.endsWith(" " + name)) {
        state = code;
        rest = rest.slice(0, rest.length - name.length).trim().replace(/,\s*$/, "");
        break;
      }
    }
  }
  return { rest, state, zip };
}

const BARE_UNIT_TOKEN = /^(?:[A-Z]{0,2}\d{1,5}[A-Z]{0,2}|\d{1,4}-[A-Z0-9]{1,3})$/;
const UNIT_WORDS = new Set(["GN", "GDN", "GARDEN", "PH", "REAR", "FRONT", "BSMT", "LL", "UPPER", "LOWER", "A", "B", "C", "D", "F", "G", "H", "R"]);

/** A token that is a unit even without "Apt"/"Unit"/"#" in front of it. */
function isBareUnitToken(token: string, allowWords: boolean): boolean {
  if (DIRECTIONALS[token] || STREET_SUFFIXES[token]) return false;
  if (BARE_UNIT_TOKEN.test(token)) return true;
  return allowWords && UNIT_WORDS.has(token);
}

interface StreetParts {
  houseNumber: string | null;
  houseNumberTo: string | null;
  preDirectional: string | null;
  streetName: string | null;
  streetSuffix: string | null;
  postDirectional: string | null;
  unit: string | null;
  unitDesignator: string | null;
  trailing: string | null; // tokens after the street that were not a unit (likely a city)
}

function parseStreetSegment(segment: string, allowTrailingCity: boolean): StreetParts {
  const tokens = segment.split(" ").filter(Boolean);
  const parts: StreetParts = {
    houseNumber: null,
    houseNumberTo: null,
    preDirectional: null,
    streetName: null,
    streetSuffix: null,
    postDirectional: null,
    unit: null,
    unitDesignator: null,
    trailing: null,
  };
  let i = 0;
  const num = tokens[0] ? HOUSE_NUMBER.exec(tokens[0]) : null;
  if (num) {
    parts.houseNumber = num[1] ?? null;
    let to = num[2];
    // Shorthand ranges: "3432-40" means 3432 through 3440.
    if (to && parts.houseNumber && /^\d+$/.test(to) && /^\d+$/.test(parts.houseNumber) && to.length < parts.houseNumber.length) {
      to = parts.houseNumber.slice(0, parts.houseNumber.length - to.length) + to;
    }
    if (to && parts.houseNumber && /^\d+$/.test(to) && /^\d+$/.test(parts.houseNumber) && Number(to) > Number(parts.houseNumber)) {
      parts.houseNumberTo = to;
    } else if (to) {
      // Not a range (e.g. "12-34" style): keep the whole token as the number.
      parts.houseNumber = tokens[0] ?? null;
    }
    i = 1;
    if (tokens[i] === "1/2") i++;
  }

  const first = tokens[i];
  if (first && DIRECTIONALS[first] && tokens.length > i + 1 && !UNIT_DESIGNATORS[tokens[i + 1] ?? ""]) {
    parts.preDirectional = DIRECTIONALS[first] ?? null;
    i++;
  }

  // Find where a unit designator starts.
  let unitIdx = -1;
  for (let j = i + 1; j < tokens.length; j++) {
    const t = tokens[j] ?? "";
    if (UNIT_DESIGNATORS[t] || t.startsWith("#") || GLUED_UNIT.test(t)) {
      unitIdx = j;
      break;
    }
  }

  let streetTokens = tokens.slice(i, unitIdx === -1 ? tokens.length : unitIdx);
  let afterUnit: string[] = [];

  if (unitIdx !== -1) {
    const designatorToken = tokens[unitIdx] ?? "";
    const glued = GLUED_UNIT.exec(designatorToken);
    if (glued) {
      parts.unitDesignator = UNIT_DESIGNATORS[glued[1] ?? ""] ?? null;
      parts.unit = normalizeUnit(glued[2]);
      afterUnit = tokens.slice(unitIdx + 1);
    } else if (designatorToken.startsWith("#") && designatorToken.length > 1) {
      parts.unitDesignator = "#";
      parts.unit = normalizeUnit(designatorToken.slice(1));
      afterUnit = tokens.slice(unitIdx + 1);
    } else {
      parts.unitDesignator = UNIT_DESIGNATORS[designatorToken] ?? null;
      let valueIdx = unitIdx + 1;
      if (tokens[valueIdx] === "#") valueIdx++;
      const value = tokens[valueIdx];
      // "PH" can be the unit itself ("Unit PH" / "PH" alone).
      if (value && /\d/.test(value) || (value && value.length <= 4 && allowTrailingCity === false)) {
        parts.unit = normalizeUnit(value);
        afterUnit = tokens.slice(valueIdx + 1);
      } else if (parts.unitDesignator === "PH") {
        parts.unit = "PH";
        afterUnit = tokens.slice(unitIdx + 1);
      } else if (value) {
        parts.unit = normalizeUnit(value);
        afterUnit = tokens.slice(valueIdx + 1);
      }
    }
  }

  // Unit with no designator right after the suffix: "1600 S Indiana Ave 1308", "1229 N Austin Blvd GN".
  if (unitIdx === -1 && !allowTrailingCity && streetTokens.length >= 3) {
    const last = streetTokens[streetTokens.length - 1] ?? "";
    const prev = streetTokens[streetTokens.length - 2] ?? "";
    if (STREET_SUFFIXES[prev] && isBareUnitToken(last, true)) {
      parts.unit = normalizeUnit(last);
      streetTokens = streetTokens.slice(0, -1);
    }
  }

  // Locate the suffix. Require at least one name token before it ("Park Ave", "St James Pl").
  let suffixIdx = -1;
  if (allowTrailingCity && unitIdx === -1) {
    for (let j = 1; j < streetTokens.length; j++) {
      if (STREET_SUFFIXES[streetTokens[j] ?? ""]) {
        suffixIdx = j;
        break;
      }
    }
  } else {
    for (let j = streetTokens.length - 1; j >= 1; j--) {
      const t = streetTokens[j] ?? "";
      if (STREET_SUFFIXES[t]) {
        suffixIdx = j;
        break;
      }
      // allow a trailing post-directional after the suffix
      if (j === streetTokens.length - 1 && DIRECTIONALS[t]) continue;
      break;
    }
  }

  let trailing: string[] = [];
  if (suffixIdx !== -1) {
    parts.streetSuffix = STREET_SUFFIXES[streetTokens[suffixIdx] ?? ""] ?? null;
    const post = streetTokens[suffixIdx + 1];
    let restStart = suffixIdx + 1;
    if (post && DIRECTIONALS[post]) {
      parts.postDirectional = DIRECTIONALS[post] ?? null;
      restStart++;
    }
    trailing = streetTokens.slice(restStart);
    streetTokens = streetTokens.slice(0, suffixIdx);
    // Comma-free URL forms: "... Ave 1308 Chicago", "... Blvd GN Chicago". Cities never contain digits,
    // so a numeric token is always a unit; letter-only unit words need a city after them.
    const head = trailing[0];
    if (unitIdx === -1 && !parts.unit && head && isBareUnitToken(head, trailing.length >= 2)) {
      parts.unit = normalizeUnit(head);
      trailing = trailing.slice(1);
    }
  }

  if (streetTokens.length > 0) {
    parts.streetName = streetTokens.map((t) => ORDINAL_WORDS[t] ?? t).join(" ");
  }
  const tail = [...trailing, ...afterUnit].join(" ").trim();
  parts.trailing = tail || null;
  return parts;
}

function streetLineOf(p: StreetParts): string | null {
  if (!p.streetName) return null;
  return [
    p.houseNumberTo ? `${p.houseNumber}-${p.houseNumberTo}` : p.houseNumber,
    p.preDirectional,
    p.streetName,
    p.streetSuffix,
    p.postDirectional,
  ]
    .filter(Boolean)
    .join(" ");
}

/**
 * Parse and normalize a free-form US address. Pure and deterministic, no network or LLM.
 * `unitHint` is used only when the text itself has no unit (e.g. Redfin puts it in the URL).
 */
export function normalizeAddress(raw: string, opts: { unitHint?: string | null } = {}): NormalizedAddress {
  const cleaned = raw
    .normalize("NFKC")
    .replace(/[®™|]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  let up = cleaned
    .toUpperCase()
    .replace(/\./g, "")
    .replace(/\s*,\s*/g, ", ")
    .replace(/,?\s*(UNITED STATES OF AMERICA|UNITED STATES|USA)\s*$/, "");

  const { rest, state, zip } = extractStateAndZip(up);
  up = rest;
  const segments = up.split(",").map((s) => s.trim()).filter(Boolean);

  let streetSeg: string | null = null;
  let unitSegValue: string | null = null;
  let unitSegDesignator: string | null = null;
  const others: string[] = [];

  segments.forEach((seg, idx) => {
    const unitMatch = UNIT_SEGMENT.exec(seg);
    if (unitMatch) {
      unitSegValue = normalizeUnit(unitMatch[2]);
      unitSegDesignator = unitMatch[1] ? (UNIT_DESIGNATORS[unitMatch[1]] ?? null) : "#";
      return;
    }
    if (!streetSeg && /^\d/.test(seg) && /[A-Z]/.test(seg)) {
      streetSeg = seg;
      return;
    }
    if (streetSeg && idx > 0 && BARE_UNIT.test(seg) && /\d/.test(seg)) {
      unitSegValue = normalizeUnit(seg);
      return;
    }
    others.push(seg);
  });

  const hasSeparateCity = others.length > 0;
  const street: StreetParts = streetSeg
    ? parseStreetSegment(streetSeg, !hasSeparateCity)
    : {
        houseNumber: null,
        houseNumberTo: null,
        preDirectional: null,
        streetName: null,
        streetSuffix: null,
        postDirectional: null,
        unit: null,
        unitDesignator: null,
        trailing: null,
      };

  let cityRaw: string | null = others.length > 0 ? (others[others.length - 1] ?? null) : null;
  if (!cityRaw && street.trailing) cityRaw = street.trailing;

  const unit = street.unit ?? unitSegValue ?? normalizeUnit(opts.unitHint ?? null);
  const unitDesignator = street.unit ? street.unitDesignator : unitSegValue ? unitSegDesignator : unit ? "UNIT" : null;

  const streetLine = streetLineOf(street);
  const city = cityRaw ? cityRaw.replace(/[^A-Z\s'-]/g, "").trim() || null : null;
  const locality = zip ?? (city && state ? `${city},${state}` : null);
  const buildingKey = streetLine ? (locality ? `${streetLine}|${locality}` : streetLine) : null;

  const displayStreet = streetLine
    ? [
        street.houseNumberTo ? `${street.houseNumber}-${street.houseNumberTo}` : street.houseNumber,
        street.preDirectional,
        street.streetName ? titleCase(street.streetName) : null,
        street.streetSuffix ? displaySuffix(street.streetSuffix) : null,
        street.postDirectional,
      ]
        .filter(Boolean)
        .join(" ")
    : null;
  const displayLocality = [city ? titleCase(city) : null, [state, zip].filter(Boolean).join(" ") || null]
    .filter(Boolean)
    .join(", ");
  const display = [displayStreet, displayLocality || null].filter(Boolean).join(", ") || cleaned;

  return {
    raw,
    houseNumber: street.houseNumber,
    houseNumberTo: street.houseNumberTo,
    preDirectional: street.preDirectional,
    streetName: street.streetName,
    streetSuffix: street.streetSuffix,
    postDirectional: street.postDirectional,
    unit,
    unitDesignator,
    city,
    state,
    zip,
    streetLine,
    buildingKey,
    display,
    isComplete: Boolean(street.houseNumber && street.streetName && ((city && state) || zip)),
  };
}

export type AddressRelation = "exact" | "in_range" | "same_street_other_number" | "different";

export interface AddressComparison {
  relation: AddressRelation;
  /** true = same zip or city, false = conflicting zip/city, null = unknown */
  localityMatch: boolean | null;
}

function numericPart(n: string | null): number | null {
  if (!n) return null;
  const m = /^(\d+)/.exec(n);
  return m?.[1] ? Number(m[1]) : null;
}

/** Compare two normalized addresses at the building level (units are ignored). */
export function compareAddresses(
  a: NormalizedAddress,
  b: NormalizedAddress,
  range?: { from: number | null; to: number | null },
): AddressComparison {
  let localityMatch: boolean | null = null;
  if (a.zip && b.zip) localityMatch = a.zip === b.zip;
  else if (a.city && b.city) localityMatch = a.city === b.city && (!a.state || !b.state || a.state === b.state);

  const sameStreet =
    a.streetName !== null &&
    a.streetName === b.streetName &&
    (a.preDirectional === b.preDirectional || !a.preDirectional || !b.preDirectional) &&
    (a.streetSuffix === b.streetSuffix || !a.streetSuffix || !b.streetSuffix);
  if (!sameStreet) return { relation: "different", localityMatch };

  const an = numericPart(a.houseNumber);
  if (a.houseNumber && a.houseNumber === b.houseNumber) return { relation: "exact", localityMatch };

  const from = range?.from ?? numericPart(b.houseNumber);
  const to = range?.to ?? numericPart(b.houseNumberTo) ?? from;
  if (an !== null && from !== null && to !== null && an >= from && an <= to && to > from) {
    return { relation: "in_range", localityMatch };
  }
  // The listing itself may carry a range ("400-410 N State St").
  const aTo = numericPart(a.houseNumberTo);
  const bn = numericPart(b.houseNumber);
  if (an !== null && aTo !== null && bn !== null && bn >= an && bn <= aTo) {
    return { relation: "in_range", localityMatch };
  }
  return { relation: "same_street_other_number", localityMatch };
}
