/**
 * External research links. For sources without a permitted API (Reddit, Yelp, ApartmentRatings,
 * BBB, listing sites), LeaseLens never scrapes: it builds search links the user opens themselves.
 */

export interface ResearchLink {
  id: string;
  group: "reviews" | "community" | "complaints" | "records" | "listings" | "maps";
  label: string;
  description: string;
  url: string;
}

const google = (q: string) => `https://www.google.com/search?q=${encodeURIComponent(q)}`;

export interface LinkInput {
  buildingName: string | null;
  streetLine: string; // "400 E Randolph St"
  city: string | null;
  state: string | null;
  zip: string | null;
  managementCompany: string | null;
  isChicago: boolean;
}

export function buildResearchLinks(i: LinkInput): ResearchLink[] {
  const place = [i.city, i.state].filter(Boolean).join(", ");
  const subject = i.buildingName ? `"${i.buildingName}" ${i.city ?? ""}`.trim() : `"${i.streetLine}" ${place}`.trim();
  const addr = `"${i.streetLine}" ${place}`.trim();
  const links: ResearchLink[] = [
    { id: "g-reviews", group: "reviews", label: "Google: reviews", description: `${i.buildingName ?? i.streetLine} reviews`, url: google(`${subject} reviews`) },
    { id: "g-addr-reviews", group: "reviews", label: "Google: address reviews", description: `${i.streetLine} apartment reviews`, url: google(`${addr} apartment reviews`) },
    { id: "maps", group: "maps", label: "Google Maps", description: "Open the building on Google Maps", url: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([i.buildingName, i.streetLine, place, i.zip].filter(Boolean).join(", "))}` },
    { id: "yelp", group: "reviews", label: "Yelp", description: "Search Yelp for the building", url: `https://www.yelp.com/search?find_desc=${encodeURIComponent(i.buildingName ?? i.streetLine)}&find_loc=${encodeURIComponent(place || (i.zip ?? ""))}` },
    { id: "apartmentratings", group: "reviews", label: "ApartmentRatings", description: "Resident ratings (via Google)", url: google(`site:apartmentratings.com ${subject}`) },
    { id: "reddit", group: "community", label: "Reddit", description: "Resident discussions (via Google)", url: google(`site:reddit.com ${subject}`) },
    { id: "complaints", group: "complaints", label: "Management complaints", description: `${i.buildingName ?? i.streetLine} management complaints`, url: google(`${subject} management complaints`) },
    { id: "packages", group: "complaints", label: "Package theft", description: `${i.streetLine} package theft`, url: google(`${addr} package theft`) },
    { id: "elevator", group: "complaints", label: "Elevator issues", description: `${i.buildingName ?? i.streetLine} elevator issues`, url: google(`${subject} elevator`) },
    { id: "hoa", group: "complaints", label: "HOA problems", description: `${i.buildingName ?? i.streetLine} HOA or condo association`, url: google(`${subject} HOA OR "condo association" problems`) },
    { id: "listings", group: "listings", label: "Other listings for this address", description: "Find the same unit on other sites", url: google(`${addr} (site:zillow.com OR site:redfin.com OR site:apartments.com OR site:realtor.com)`) },
  ];
  if (i.managementCompany) {
    links.push({ id: "bbb", group: "complaints", label: "BBB: management company", description: i.managementCompany, url: `https://www.bbb.org/search?find_text=${encodeURIComponent(i.managementCompany)}&find_loc=${encodeURIComponent(place)}` });
    links.push({ id: "mgmt-reviews", group: "reviews", label: "Management company reviews", description: i.managementCompany, url: google(`"${i.managementCompany}" reviews ${i.city ?? ""}`) });
  } else {
    links.push({ id: "bbb", group: "complaints", label: "BBB", description: "Search the Better Business Bureau", url: `https://www.bbb.org/search?find_text=${encodeURIComponent(i.buildingName ?? i.streetLine)}&find_loc=${encodeURIComponent(place)}` });
  }
  if (i.isChicago) {
    links.push({ id: "chi-records", group: "records", label: "Chicago Building Data Lookup", description: "Official City violations, permits and inspections", url: "https://webapps1.chicago.gov/buildingrecords/home" });
    links.push({ id: "cook-assessor", group: "records", label: "Cook County Assessor", description: "Property characteristics and condo details", url: `https://www.cookcountyassessor.com/address-search#address=${encodeURIComponent(i.streetLine)}` });
  }
  return links;
}

export function mapsDirectionsUrl(origin: { lat: number; lng: number }, destination: string, mode: string): string {
  return `https://www.google.com/maps/dir/?api=1&origin=${origin.lat},${origin.lng}&destination=${encodeURIComponent(destination)}&travelmode=${encodeURIComponent(mode)}`;
}
