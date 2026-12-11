# Known limitations

## Extraction
- The **Zillow** adapter was checked against live building pages (`/apartments/...`) and unit pages (`/homedetails/...`, including a listing opened over search results) in Dec 2026; regression fixtures reproduce those structures. Redfin, Apartments.com and Realtor.com adapters are still tested only against synthetic fixtures; expect selector updates after checking them on real listings.
- Zillow building pages describe several units, so beds, size and price show the smallest option or the advertised range rather than one unit.
- Zillow search-result overlays (listing opened in a modal over search results) are handled through URL change detection and the dialog fallback, but layouts vary.
- Listings that hide the street number cannot be resolved; LeaseLens says so and offers manual entry.
- Text parsers are conservative (they prefer missing over wrong): unusual phrasing for fees, pets or parking may be missed.
- On sites other than the four supported ones, the user must click the toolbar button or grant access before a scan.

## Building identification
- Without a Google key, Chicago matches usually reach "likely match" (one named source) and need a one-click confirmation for high confidence.
- The City footprints dataset was last updated in 2015: newer buildings may be unnamed, and building names may be outdated.
- Outside Chicago, identification relies on Google Places only; without a key, research falls back to the street address.
- Buildings spanning many street numbers are handled through footprint ranges and violation `property_group`, but address ranges wider than 60 numbers are truncated in record queries.

## Records and area
- Public records, 311 complaints and incident counts cover **Chicago only**. Other cities need city adapters.
- Permit categories are keyword-based and approximate. Violation "open" status can lag repairs.
- Crime data lags about a week and is shown as raw counts within 500 m with dates and context; it is not a risk score by design.
- Nearby places need a configured Overpass instance or a Google key.

## Reviews and analysis
- Only Google ratings are retrieved automatically. Yelp, Reddit, ApartmentRatings and BBB are link-outs because of their terms.
- Google returns at most five reviews per place. LeaseLens does not analyze them (terms), so resident themes come from notes the user pastes.
- Ratings are attached only to a building the user confirmed or that matched with high confidence; management-company ratings are not fetched separately yet.

## Pricing intelligence
- Cross-platform duplicate detection, listing history and price changes are not implemented (phase 3). A search link finds the same address on other listing sites.
- Cost estimates use only advertised numbers; unknown fees are listed rather than guessed.

## Platform
- Server caches, rate limits and usage counters are in memory: they reset on restart and are per instance.
- The extension's identity to the server is an anonymous install id, which is not a secret. Rate limits and daily caps, not authentication, protect spend. Add real auth (or signed requests) before opening the server to the public.
- No account or sync across devices.
- The Chicago disclaimer text was reproduced from the City's published disclaimer; verify the exact wording at chicago.gov before publishing.
- Legal review is recommended for the Google "listings or directory service" restriction and for each provider's attribution rules before a public launch.
