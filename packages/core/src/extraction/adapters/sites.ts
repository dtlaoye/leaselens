import type { ListingAdapter } from "../build";
import { first, slugToTitle } from "../build";

/**
 * Site adapters. Each prefers JSON-LD (handled by buildListing), then URL structure
 * (stable, public), then a small set of semantic selectors. Selectors are hints only:
 * if a site changes its markup, extraction degrades to JSON-LD, meta tags and text.
 */

function host(url: URL, domain: string): boolean {
  return url.hostname === domain || url.hostname.endsWith("." + domain);
}

/** "400-E-Randolph-St-APT-1204-Chicago-IL-60601" -> "400 E Randolph St APT 1204 Chicago IL 60601" */
function addressSlug(slug: string): string | null {
  const s = decodeURIComponent(slug).replace(/[-_]+/g, " ").trim();
  return /^\d+\s+\S+/.test(s) ? s : null;
}

export const zillowAdapter: ListingAdapter = {
  id: "zillow",
  label: "Zillow",
  matches: (url) => host(url, "zillow.com"),
  // Listing pages: /homedetails/<address>/<zpid>_zpid/, /apartments/<city>/<name>/<id>/, /b/<slug>/.
  // Search and city pages (/chicago-il/rentals/, /chicago-il/apartments/) are not listings.
  isListingPage: (url) => /^\/(homedetails\/[^/]+|b\/[^/]+|apartments\/[^/]+\/[^/]+\/[^/]+)/.test(url.pathname),
  hints: {
    // Verified against live Zillow pages (Dec 2026). Building pages use bdp-*; unit pages use content-container.
    __root: '[data-testid="bdp-wrapper"], [data-testid="content-container"], [role="dialog"][aria-modal="true"]',
    // Other listings in the side list, "nearby" modules, community polls, breadcrumbs, ads and footers.
    __exclude:
      '[data-testid="search-page-list-container"], [data-testid*="footer"], [data-testid="community-features-container"], [data-testid="nearby-neighbors-info"], [data-testid="nearby-zipcodes-info"], [data-testid="nearby-cities-info"], [data-testid="additional-rental-comp-info"], [data-testid="compare-link-info"], [data-testid="wow-bdp-breadcrumbs"], [data-testid*="ads"], [data-testid*="iab"]',
    price: '[data-testid="price"]',
    facts: '[data-testid="desktop-bed-bath-sqft"], [data-testid="bed-bath-sqft-fact-container"], [data-testid="at-a-glance"]',
    address: "h1, h2",
    buildingName: '[data-testid="bdp-wrapper"] h1',
    agent: '[data-testid="attribution-LISTING_AGENT"], [data-testid="attribution-BROKER"], [data-testid="listing-agent-container"]',
    amenities: '[data-testid="facts-and-features"] li, [data-testid="category-group"] li, [data-testid="bdp-amenities"] li',
  },
  parse(s, url) {
    const strategies: string[] = [];
    let addressText: string | null = null;
    let advertisedBuildingName: string | null = null;
    const home = /^\/homedetails\/([^/]+)\//.exec(url.pathname);
    const bldg = /^\/b\/([^/]+)\//.exec(url.pathname);
    const apt = /^\/apartments\/[^/]+\/([^/]+)\//.exec(url.pathname);
    if (home?.[1]) {
      addressText = addressSlug(home[1]);
      if (addressText) strategies.push("url-slug");
    } else if (bldg?.[1] && bldg[1] !== "building") {
      // "/b/building/41.88,-87.64_ll/" carries only coordinates; JSON-LD supplies the rest.
      const slug = bldg[1].replace(/-[A-Za-z0-9]{5,}$/, "");
      addressText = addressSlug(slug);
      if (!addressText) advertisedBuildingName = slugToTitle(slug);
      strategies.push("url-slug");
    } else if (apt?.[1] && !/^\d/.test(apt[1])) {
      advertisedBuildingName = slugToTitle(apt[1]);
      strategies.push("url-slug");
    }
    // Building pages show the name in H1 and the address in H2; unit pages show the address in H1.
    const fullAddress = (s.hints["address"] ?? []).find((t) => /^\d/.test(t) && /\b\d{5}\b/.test(t));
    if (fullAddress) {
      addressText = fullAddress;
      strategies.push("selector");
    }
    const h1 = first(s.hints["buildingName"]);
    if (h1 && !/^\d/.test(h1)) advertisedBuildingName = h1;
    return {
      addressText,
      advertisedBuildingName,
      priceText: first(s.hints["price"]),
      factsText: (s.hints["facts"] ?? []).join(" "),
      amenities: s.hints["amenities"] ?? [],
      managementOrAgent: cleanAgent(s.hints["agent"] ?? []),
      kind: /\/apartments\/|\/b\//.test(url.pathname) ? "rent" : undefined,
      strategies,
    };
  },
};

/** "Leasing Agent Planned Property Management Verified source (872) 213-7002" -> "Planned Property Management" */
export function cleanAgent(values: string[]): string | null {
  const parts: string[] = [];
  for (const v of values) {
    const cleaned = v
      .replace(/\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/g, " ")
      .replace(/\b(listed by( management company| property owner| owner)?|leasing agent|listing agent|verified source|contact( agent)?|get in touch|request a tour|message|broker(age)?:?|agent:?)\b/gi, " ")
      .replace(/\s+/g, " ")
      .replace(/^[\s,:·]+|[\s,:·]+$/g, "")
      .trim();
    if (cleaned.length >= 3 && cleaned.length <= 80 && !parts.includes(cleaned)) parts.push(cleaned);
  }
  return parts.length > 0 ? parts.slice(0, 2).join(", ") : null;
}

export const redfinAdapter: ListingAdapter = {
  id: "redfin",
  label: "Redfin",
  matches: (url) => host(url, "redfin.com"),
  isListingPage: (url) => /\/(home|apartment)\/\d+/.test(url.pathname),
  hints: {
    price: '[data-rf-test-id="abp-price"], .statsValue, .rent-price',
    street: '[data-rf-test-id="abp-streetLine"], .street-address',
    cityState: '[data-rf-test-id="abp-cityStateZip"], .citystatezip',
    facts: '.home-main-stats-variant, .keyDetailsList, .stats',
    amenities: '.amenities-container li, .super-group-content li, .amenity-group li',
    name: ".bp-title, .building-name",
  },
  parse(s, url) {
    const strategies: string[] = [];
    const parts = url.pathname.split("/").filter(Boolean);
    // /IL/Chicago/400-E-Randolph-St-60601/unit-1204/home/123
    const state = parts[0] && /^[A-Z]{2}$/.test(parts[0]) ? parts[0] : null;
    const city = parts[1] ? slugToTitle(parts[1]) : null;
    const unitPart = parts.find((p) => /^unit-/i.test(p));
    const unitHint = unitPart ? unitPart.replace(/^unit-/i, "") : null;
    let addressText: string | null = null;
    let advertisedBuildingName: string | null = first(s.hints["name"]);
    const slug = parts[2];
    if (slug && state && city) {
      const zip = /-(\d{5})$/.exec(slug)?.[1] ?? "";
      const street = addressSlug(slug.replace(/-\d{5}$/, ""));
      if (street) {
        addressText = `${street}, ${city}, ${state} ${zip}`.trim();
        strategies.push("url-slug");
      } else if (parts.includes("apartment") && !advertisedBuildingName) {
        advertisedBuildingName = slugToTitle(slug);
        strategies.push("url-slug");
      }
    }
    const street = first(s.hints["street"]);
    const cityState = first(s.hints["cityState"]);
    if (street && cityState) {
      addressText = `${street.replace(/,$/, "")}, ${cityState}`;
      strategies.push("selector");
    }
    return {
      addressText,
      unitHint,
      advertisedBuildingName,
      priceText: first(s.hints["price"]),
      factsText: (s.hints["facts"] ?? []).join(" "),
      amenities: s.hints["amenities"] ?? [],
      strategies,
    };
  },
};

export const apartmentsAdapter: ListingAdapter = {
  id: "apartments",
  label: "Apartments.com",
  matches: (url) => host(url, "apartments.com"),
  isListingPage: (url) => /^\/[^/]+\/[a-z0-9]{5,}\/?$/i.test(url.pathname),
  hints: {
    name: "#propertyName, h1.propertyName",
    address: ".propertyAddressContainer, .delivery-address, .propertyAddress",
    price: ".rentInfoDetail, #priceBedBathAreaInfoWrapper .rentInfoDetail, .priceBedRangeInfo",
    facts: "#priceBedBathAreaInfoWrapper, .priceBedRangeInfo",
    amenities: ".amenityLabel, #amenitiesSection li, .specList li, .combinedAmenitiesList li",
    pets: ".petPolicyDetails, #petPolicySection, .petPolicy",
    fees: "#feesSection li, .feespolicies li, .feesPoliciesCard li",
    management: ".propertyManagementCompany, [data-testid='property-management'], .mgmtCompany",
  },
  parse(s, url) {
    const strategies: string[] = [];
    let advertisedBuildingName = first(s.hints["name"]);
    const slug = url.pathname.split("/").filter(Boolean)[0] ?? "";
    let addressText: string | null = null;
    if (/^\d/.test(slug)) {
      // Individually listed units: "/400-e-randolph-st-chicago-il-unit-1204/abc12/"
      addressText = addressSlug(slug.replace(/-unit-([a-z0-9]+)$/i, " unit $1"));
      if (addressText) strategies.push("url-slug");
      if (advertisedBuildingName && /^\d/.test(advertisedBuildingName)) advertisedBuildingName = null;
    } else if (!advertisedBuildingName && slug) {
      advertisedBuildingName = slugToTitle(slug.replace(/-[a-z]+-[a-z]{2}$/i, ""));
      strategies.push("url-slug");
    }
    const addr = first(s.hints["address"]);
    if (addr && /\d{5}/.test(addr)) {
      // The container often repeats the property name and a neighborhood; keep from the number on.
      const fromNumber = addr.slice(Math.max(0, addr.search(/\d/)));
      addressText = fromNumber.replace(/\s*–\s*/g, ", ");
      strategies.push("selector");
    }
    if (advertisedBuildingName) strategies.push("selector-name");
    return {
      addressText,
      advertisedBuildingName,
      priceText: first(s.hints["price"]),
      factsText: (s.hints["facts"] ?? []).join(" "),
      amenities: [...(s.hints["amenities"] ?? []), ...(s.hints["pets"] ?? []), ...(s.hints["fees"] ?? [])],
      managementOrAgent: first(s.hints["management"]),
      kind: "rent",
      strategies,
    };
  },
};

export const realtorAdapter: ListingAdapter = {
  id: "realtor",
  label: "Realtor.com",
  matches: (url) => host(url, "realtor.com"),
  isListingPage: (url) => /\/(realestateandhomes-detail|rentals\/details)\//.test(url.pathname),
  hints: {
    price: '[data-testid="list-price"], [data-testid="price"], [data-label="pc-price"]',
    address: '[data-testid="address-line-1"], [data-testid="address"], h1',
    facts: '[data-testid="property-meta"], [data-testid="property-meta-container"]',
    amenities: '[data-testid="amenities"] li, [data-testid="features"] li',
  },
  parse(s, url) {
    const strategies: string[] = [];
    let addressText: string | null = null;
    const m = /\/(?:realestateandhomes-detail|rentals\/details)\/([^/?]+)/.exec(url.pathname);
    if (m?.[1]) {
      // "400-E-Randolph-St-Apt-1204_Chicago_IL_60601_M12345-67890"
      const [street, city, state, zip] = m[1].split("_");
      const streetText = street ? addressSlug(street) : null;
      if (streetText && city && state && zip) {
        addressText = `${streetText}, ${city.replace(/-/g, " ")}, ${state} ${zip}`;
        strategies.push("url-slug");
      }
    }
    return {
      addressText,
      priceText: first(s.hints["price"]),
      factsText: (s.hints["facts"] ?? []).join(" "),
      amenities: s.hints["amenities"] ?? [],
      kind: /\/rentals\//.test(url.pathname) ? "rent" : undefined,
      strategies,
    };
  },
};

export const genericAdapter: ListingAdapter = {
  id: "generic",
  label: "This website",
  matches: () => true,
  isListingPage: () => true,
  hints: {
    streetAddress: '[itemprop="streetAddress"]',
    locality: '[itemprop="addressLocality"]',
    region: '[itemprop="addressRegion"]',
    postal: '[itemprop="postalCode"]',
    address: "address",
  },
  parse(s) {
    const strategies: string[] = [];
    let addressText: string | null = null;
    const street = first(s.hints["streetAddress"]);
    if (street) {
      addressText = [street, first(s.hints["locality"]), [first(s.hints["region"]), first(s.hints["postal"])].filter(Boolean).join(" ")]
        .filter(Boolean)
        .join(", ");
      strategies.push("microdata");
    } else {
      const addr = first(s.hints["address"]);
      if (addr && /^\d/.test(addr) && /\d{5}/.test(addr)) {
        addressText = addr;
        strategies.push("address-element");
      }
    }
    return { addressText, strategies };
  },
};

export const SITE_ADAPTERS: ListingAdapter[] = [zillowAdapter, redfinAdapter, apartmentsAdapter, realtorAdapter];
