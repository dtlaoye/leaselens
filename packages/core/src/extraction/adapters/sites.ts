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
      .replace(/\bbrokered by\b/gi, ",")
      .replace(/\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/g, " ")
      .replace(/\b(listed by( management company| property owner| owner)?|leasing agent|listing agent|verified source|contact( agent)?|get in touch|request a tour|message|broker(age)?:?|agent:?)\b/gi, " ")
      .replace(/\s+/g, " ")
      .replace(/\s+,/g, ",")
      .replace(/,(\s*,)+/g, ",")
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
  // /IL/Chicago/<address-zip | building-name>/[unit-<u>/](home|apartment)/<id>
  isListingPage: (url) => /^\/[A-Z]{2}\/[^/]+\/[^/]+\/(?:unit-[^/]+\/)?(home|apartment)\/\d+/.test(url.pathname),
  hints: {
    // Verified against live Redfin rental pages (Dec 2026, "bp" layout). abp-* selectors are the older sale layout.
    __root: "#content",
    // Nearby and similar listings, SEO links, area/lifestyle modules, schools, weather, history, contact forms.
    __exclude:
      '.bp-NearbyCategoriesSection, .NearbySection, .SmartInterlinksSection, .LifestyleSection, .RentVsBuySection, .AffordabilitySection, .SunExposureSection, .ReportFraudSection, .RentalDisclaimersSection, .inline-message-section, #schools-scroll, #historical-weather-scroll, #climate-section-scroll, #neighborhood-scroll, #property-history-scroll, [id^="smart-interlinks"], #header, [data-rf-test-id="contact-inquiry-box"], [data-rf-test-id="contact-inquiry-tour-box"]',
    // "FOR RENT $3,229+ /mo Studio-2 bd • 1-2 ba • 687-1,245 sq ft North Water Apartments-340 E North Water St, Chicago, IL 60611"
    banner: '[data-rf-test-id="bp-address-section"], [data-rf-test-id="abp-homeinfo-homemainstats"]',
    price: '[data-rf-test-id="abp-price"], .statsValue, .rent-price',
    street: '[data-rf-test-id="abp-streetLine"], .street-address',
    cityState: '[data-rf-test-id="abp-cityStateZip"], .citystatezip',
    facts: '.home-main-stats-variant, .keyDetailsList',
    amenities: "#amenities-scroll li, .amenities-container li, .super-group-content li",
    h1: "h1",
  },
  parse(s, url) {
    const strategies: string[] = [];
    const parts = url.pathname.split("/").filter(Boolean);
    const state = parts[0] && /^[A-Z]{2}$/.test(parts[0]) ? parts[0] : null;
    const city = parts[1] ? slugToTitle(parts[1]) : null;
    const unitPart = parts.find((p) => /^unit-/i.test(p));
    const unitHint = unitPart ? unitPart.replace(/^unit-/i, "") : null;
    let addressText: string | null = null;
    let advertisedBuildingName: string | null = null;
    const slug = parts[2];
    if (slug && state && city) {
      const zip = /-(\d{5})$/.exec(slug)?.[1] ?? "";
      const street = zip ? addressSlug(slug.replace(/-\d{5}$/, "")) : null;
      if (street) {
        addressText = `${street}, ${city}, ${state} ${zip}`.trim();
        strategies.push("url-slug");
      } else if (parts.includes("apartment")) {
        advertisedBuildingName = slugToTitle(slug);
        strategies.push("url-slug");
      }
    }
    // The H1 is the building name on building pages and the street address on unit pages.
    const h1 = first(s.hints["h1"]);
    if (h1 && !/^\d/.test(h1)) advertisedBuildingName = h1;
    const banner = first(s.hints["banner"]);
    const street = first(s.hints["street"]);
    const cityState = first(s.hints["cityState"]);
    if (street && cityState) {
      addressText = `${street.replace(/,$/, "")}, ${cityState}`;
      strategies.push("selector");
    }
    const kind = banner && /\bfor rent\b/i.test(banner) ? "rent" : banner && /\bfor sale\b/i.test(banner) ? "sale" : undefined;
    return {
      addressText,
      unitHint,
      advertisedBuildingName,
      priceText: banner ?? first(s.hints["price"]),
      factsText: [banner ?? "", ...(s.hints["facts"] ?? [])].join(" "),
      amenities: s.hints["amenities"] ?? [],
      kind,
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
    // Verified against live Apartments.com property pages (Dec 2026).
    __root: "main, #profileApp",
    // Area modules, other properties, schools/transit/walk score, generated FAQ and site reviews.
    __exclude:
      "#subMarketSection, #avgPricesByAreaSection, #schoolsSection, #transportationSection, #walkScoreSection, #sound-score-section, #nearbyAmenitiesSection, #nearbySection, #frequentlyAskedQuestionSection, #faqs, #reviewsSection, #gallerySection, #mapSection, #locationMapSection, #profileLocalGuide, #officeHoursSection",
    name: "#propertyName, h1.propertyName",
    address: ".propertyAddressContainer, .delivery-address, .propertyAddress",
    // "Total Monthly Price $1,669 - $6,214 Bedrooms Studio - 4 bd Bathrooms 1 - 3 ba Square Feet 431 - 1,278 sq ft"
    price: ".priceBedRangeInfo, #priceBedBathAreaInfoWrapper, .rentInfoDetail",
    facts: ".priceBedRangeInfo, #priceBedBathAreaInfoWrapper",
    specials: "#rentSpecialsSection",
    amenities: "#amenitiesSection li, .amenityLabel, .specList li, .combinedAmenitiesList li",
    pets: ".petPolicyDetails, #petPolicySection, .petPolicy",
    fees: "#feesSection li, #feesSection .feeName, .feespolicies li",
    management: ".propertyManagementCompany, [data-testid='property-management'], .mgmtCompany",
  },
  parse(s, url) {
    const strategies: string[] = [];
    let advertisedBuildingName = first(s.hints["name"]);
    const slug = url.pathname.split("/").filter(Boolean)[0] ?? "";
    let addressText: string | null = null;
    // Slugs that start with a number are usually building names ("626-on-the-park-chicago-il").
    // Only individually listed units ("...-unit-1204") carry a street address in the slug.
    const unitSlug = /^(\d.+?)-([a-z]+(?:-[a-z]+)*)-([a-z]{2})-unit-([a-z0-9-]+)$/i.exec(slug);
    if (unitSlug?.[1] && unitSlug[4]) {
      addressText = `${unitSlug[1].replace(/-/g, " ")} unit ${unitSlug[4]}, ${unitSlug[2]!.replace(/-/g, " ")}, ${unitSlug[3]!.toUpperCase()}`;
      strategies.push("url-slug");
    } else if (!advertisedBuildingName && slug && !/^\d/.test(slug)) {
      advertisedBuildingName = slugToTitle(slug.replace(/-[a-z]+(?:-[a-z]+)*-[a-z]{2}$/i, ""));
      strategies.push("url-slug");
    }
    const addr = first(s.hints["address"]);
    if (addr && /\d{5}/.test(addr)) {
      // The container can repeat the property name and a neighborhood; keep from the number on.
      const fromNumber = addr.slice(Math.max(0, addr.search(/\d/)));
      addressText = fromNumber.replace(/\s*[–—]\s*[^,]*$/, "").replace(/\s*[–—]\s*/g, ", ");
      strategies.push("selector");
    }
    if (advertisedBuildingName) strategies.push("selector-name");
    return {
      addressText,
      advertisedBuildingName,
      priceText: first(s.hints["price"]),
      factsText: (s.hints["facts"] ?? []).join(" "),
      amenities: [...(s.hints["amenities"] ?? []), ...(s.hints["pets"] ?? []), ...(s.hints["fees"] ?? []), ...(s.hints["specials"] ?? [])],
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
  isListingPage: (url) => /^\/(realestateandhomes-detail|rentals\/details)\/[^/]+/.test(url.pathname),
  hints: {
    // Verified against live Realtor.com pages (Dec 2026): rentals (/rentals/details/) and sales
    // (/realestateandhomes-detail/) use different layouts. Sales pages have <main>; rentals do not.
    __root: '[data-testid="ldp-page-container"], main',
    // Similar homes, history, neighborhood, environmental risk, mortgage estimates, AI question seeds, footers.
    __exclude:
      '[data-testid="similar_homes"], [data-testid="ml-similar-homes"], [data-testid="property-history"], [data-testid="neighborhood"], [data-testid="ldp-environmental-risk"], [data-testid="ldp-monthly-payment-and-lender"], [data-testid="ldp-commute-time"], [data-testid="ldpFooterContent"], [data-testid="ldp-footer-additional-information"], [data-testid="rentals-footer-additional-information"], [data-testid="real-answers-seeds"], [data-testid="global-nav-default"], [data-testid="fixed-header"], [data-testid="seoLinkingData"], [data-testid="top-ldp-cleanup-affordability"], [data-testid="verified-disclaimer-container"], [data-testid="accuracy-container"]',
    price: '[data-testid="rentals-list-price"], [data-testid="ldp-list-price"], [data-testid="list-price"]',
    // Rentals: "address" is the building name on community pages and the address on unit pages;
    // "sub-address" holds the address on community pages. Sales: "top-page-address".
    address: '[data-testid="sub-address"], [data-testid="top-page-address"], [data-testid="address"]',
    name: '[data-testid="address"], h1',
    facts: '[data-testid="top-ldp-cleanup-key-facts"], [data-testid="top-page-highlighted-facts"], [data-testid="property-meta"]',
    amenities: '[data-testid="rentals-highlights"] li, [data-testid="rentals-highlights"] span, [data-testid="ldp-highlights"] li, [data-testid="ldp-highlights"] span, [data-testid="amenities"] li, [data-testid="features"] li',
    special: '[data-testid="top-ldp-cleanup-rent-special"]',
    agent: '[data-testid="agent-broker-details"]',
  },
  parse(s, url) {
    const strategies: string[] = [];
    let addressText: string | null = null;
    const m = /\/(?:realestateandhomes-detail|rentals\/details)\/([^/?]+)/.exec(url.pathname);
    if (m?.[1]) {
      // "400-E-Randolph-St-Apt-1204_Chicago_IL_60601_M12345-67890", "6248-6256-S-Western-Ave-2400_...",
      // "3432-40-W-Franklin-Blvd_...", "4958-S-Kedvale-Ave-Full_..." (whole home)
      const [street, city, state, zip] = m[1].split("_");
      const streetText = street
        ? street
            .replace(/-Full$/i, "")
            .replace(/^(\d+)-(\d+)-/, "$1~$2-")
            .replace(/-/g, " ")
            .replace("~", "-")
        : null;
      if (streetText && /^\d+/.test(streetText) && city && state && zip) {
        addressText = `${streetText}, ${city.replace(/-/g, " ")}, ${state} ${zip}`;
        strategies.push("url-slug");
      }
    }
    const shown = (s.hints["address"] ?? []).find((t) => /^\d/.test(t) && /\b\d{5}\b/.test(t));
    if (shown) {
      addressText = shown;
      strategies.push("selector");
    }
    const nameCandidate = first(s.hints["name"]);
    const advertisedBuildingName = nameCandidate && !/^\d/.test(nameCandidate) ? nameCandidate : null;
    // Key facts read "1 - 3 - beds 1 - baths 797 - sqft" (rentals) or "beds 4 baths 4.5 ... square feet 5,890" (sales).
    let facts = (s.hints["facts"] ?? []).join(" ").replace(/\s+-\s+(?=(?:beds?|baths?|sqft)\b)/gi, " ");
    if (/^\s*beds?\s+\d/i.test(facts)) {
      // Sales layout puts the label first.
      facts = facts
        .replace(/\bbeds?\s+(\d+(?:\.\d+)?)/gi, "$1 beds")
        .replace(/\bbaths?\s+(\d+(?:\.\d+)?)/gi, "$1 baths")
        .replace(/\b(?:sqft\s+)?square feet\s+([\d,]+)/gi, "$1 sqft");
    }
    return {
      addressText,
      advertisedBuildingName,
      priceText: first(s.hints["price"]),
      factsText: facts,
      amenities: [...(s.hints["amenities"] ?? []), ...(s.hints["special"] ?? [])],
      managementOrAgent: cleanAgent(s.hints["agent"] ?? []),
      kind: /\/rentals\//.test(url.pathname) ? "rent" : /realestateandhomes-detail/.test(url.pathname) ? "sale" : undefined,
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
