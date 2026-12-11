# API integrations, pricing and terms

Researched 2026-12-11 from official pricing and terms pages. Prices change; re-check before launch. Items marked **unverified** could not be confirmed from an official source.

## Integrated

### US Census Geocoder
- **Used for:** verifying and standardizing the building address, coordinates. Only the street address is sent, never the unit.
- **Endpoint:** `GET https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?benchmark=Public_AR_Current&format=json`
- **Cost:** free, no key.
- **Terms:** US federal public data. No published rate limit (**unverified**); LeaseLens caches results 30 days.
- **Code:** `apps/server/src/providers/census.ts`

### City of Chicago Data Portal (Socrata)
- **Used for:** building identity, records, area incident counts.
- **Datasets (verified live 2026-12-11):**

| Dataset | ID | Fields used |
|---|---|---|
| Building Footprints | `syp8-uezg` (last updated 2015) | `bldg_id, bldg_name1, bldg_name2, f_add1, t_add1, pre_dir1, st_name1, st_type1, no_stories, year_built, no_of_unit, bldg_statu, the_geom` |
| Building Violations | `22u3-xenr` | `id, violation_date, violation_status, violation_description, violation_inspector_comments, department_bureau, address, property_group` |
| Building Permits | `ydr8-5enu` | `id, permit_, permit_type, permit_status, issue_date, work_description, reported_cost` |
| 311 Service Requests | `v6vf-nfxy` | `sr_number, sr_type, status, created_date, street_address` (building-related types only) |
| Crimes, 2001 to present | `ijzp-q8t2` | aggregated `primary_type, count(*)` within a radius |

- **Cost:** free. Optional app token (`CHICAGO_APP_TOKEN`) raises rate limits; without one, requests share a throttled pool and may get HTTP 429.
- **Terms:** data provided as is; applications must display the City's data disclaimer (shown in the Building tab and area attributions). LeaseLens caches 12 hours (7 days for footprints).
- **Notes:** the 311 dataset can take 20 to 30 seconds on a cold query; the server uses a 30-second timeout.
- **Code:** `apps/server/src/providers/chicago.ts`

### Google Maps Platform, Places API (New) and Routes API (optional)
- **Used for:** business-listing candidates for building matching, rating and reviews for a confirmed building, nearby essentials (when no Overpass instance), commute times.
- **Calls and SKUs:**

| Call | Field mask | SKU | Price per 1,000 after free cap | Free per month |
|---|---|---|---|---|
| Text Search (1 per lookup, 2 if the listing names a building) | `id, displayName, formattedAddress, location, types, primaryType, googleMapsUri` | Text Search Pro | $32 | 5,000 |
| Place Details (once per confirmed building view) | `id, displayName, rating, userRatingCount, googleMapsUri, reviews, reviewSummary` | Place Details Enterprise + Atmosphere | $25 | 1,000 |
| Nearby Search (fallback, one per building) | `displayName, location, types, primaryType` | Nearby Search Pro | $32 | 5,000 |
| Compute Routes (per commute check) | `routes.duration, routes.distanceMeters` | Essentials ($5); transit billing tier **unverified** | $5 to $10 | 10,000 (Essentials) |

- **Terms that shape the design:**
  - Only the place ID may be stored indefinitely; LeaseLens caches nothing else (in-flight dedupe only).
  - "Customer will not create content based on Google Maps Content" and no training use: LeaseLens does not analyze or summarize Google reviews and never sends them to Claude. It displays Google's own `reviewSummary` with its disclosure text and links.
  - Attribution: "Google Maps" text in the same card as the data, review author attribution (name, link, photo), links to `googleMapsUri`.
  - Places content must not be shown on a non-Google map. LeaseLens shows no map.
  - The terms restrict using Core Services "in a listings or directory service". LeaseLens is a per-user research tool, not a directory, but confirm with counsel before launch.
- **Code:** `apps/server/src/providers/google.ts`

### OpenStreetMap via Overpass (optional)
- **Used for:** nearby groceries, transit, pharmacies, parks, gyms, cafes, restaurants, hospitals.
- **Cost:** free data (ODbL). The public `overpass-api.de` instance is for the OSM community and returned "at capacity" errors during testing. Run your own instance (or a commercial one) in production and set `OVERPASS_URL`.
- **Terms:** credit "© OpenStreetMap contributors" with a link to openstreetmap.org/copyright (shown). Cached 7 days.
- **Code:** `apps/server/src/providers/overpass.ts`

### Anthropic Claude API (optional)
- **Used for:** theme extraction over the user's own pasted notes, only when they press "Analyze with AI".
- **Model:** `claude-opus-5-5` by default ($4 / $20 per million input / output tokens), effort `low`, structured output, server-side refusal fallback (`server-side-fallback-2026-07-01`, `fallbacks: "default"`). Set `ANTHROPIC_MODEL=claude-haiku-5-5` ($0.10 / $0.50) for the lowest cost.
- **Inputs allowed:** sources whose policy allows AI (`user_notes`, Chicago records). Google, Yelp and Reddit content is stripped server-side.
- **Code:** `apps/server/src/providers/claude.ts`

## Not integrated (link-out only)

| Source | Why not | What LeaseLens does |
|---|---|---|
| Yelp Places API | Paid only ($229 to $643 per month), 24-hour storage limit, reviews limited to 3 to 7 excerpts, and the API terms forbid submitting Yelp content to generative AI | Yelp search link |
| Reddit Data API | Commercial use needs a separate agreement and approval; content may not be modified | Google `site:reddit.com` search link |
| ApartmentRatings | No public API | Google `site:apartmentratings.com` link |
| BBB | Developer access vetted case by case, no public docs | BBB search link for the management company |
| Zillow, Apartments.com, Realtor.com, Redfin APIs | Invite-only or customer-only; Zillow terms forbid retaining data | Extraction only from the page the user is viewing; cross-listing search link |
| Web search APIs (Brave $5 per 1,000; Tavily, Exa, SerpApi) | Not needed for the MVP; Bing Web Search retired Aug 2025; Google Custom Search closed to new customers and ending 2027-01-01 | Candidate for phase 2 automated discovery, transient use only per Brave terms |

## Research server API

All endpoints accept and return JSON validated by the schemas in `packages/core/src/schemas/api.ts`. Errors use `{ "error": { "code", "message", "retryAfterSeconds?" } }`. Send `X-LeaseLens-Client: <install id>` for rate limiting.

| Method and path | Body | Returns |
|---|---|---|
| `GET /v1/health` | | enabled providers |
| `POST /v1/resolve` | `{ address, unit?, advertisedName?, listingLocation? }` | `{ match: MatchResult, notes }` |
| `POST /v1/building` | `{ addressLine, city, state, zip, location, chicagoBuildingId?, rangeFrom?, rangeTo? }` | `BuildingProfile` (records, window, searched addresses, attributions) |
| `POST /v1/reviews` | `{ googlePlaceId, buildingName }` | `{ sources: ReviewSourceResult[], notes }` |
| `POST /v1/neighborhood` | `{ location, city, state }` | places, counts, safety summary, attributions |
| `POST /v1/commute` | `{ origin, destination, mode }` | minutes, meters, Google Maps directions link |
| `POST /v1/analyze` | `{ evidence: EvidenceItem[], preferAi }` | themes with verified quotes, method, dropped claim count |
| `GET /v1/usage` | `Authorization: Bearer <ADMIN_TOKEN>` | per-provider daily calls, errors, cap blocks |
