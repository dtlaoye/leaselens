# Decision record

Major architectural decisions, newest last. Each lists the context, the decision, and the compromise.

## D1. Monorepo with a framework-free core package
**Context.** Extraction, normalization, matching and analysis must be identical in the extension, the server and tests.
**Decision.** pnpm workspace with `packages/core` exporting TypeScript source. Extension and server import it directly; no build step.
**Compromise.** Consumers need a TS-aware toolchain (Vite, tsx, Vitest, Playwright all are).

## D2. On-demand extraction via `scripting.executeScript`, no registered content scripts
**Context.** The brief asks for minimal permissions, user-initiated access, and no overlays on listing sites.
**Decision.** Host permissions only for the four supported listing sites (needed to follow SPA navigation and re-scan without another click), `activeTab` for any other site, and an optional runtime permission request per site. The injected function is self-contained and returns a small snapshot; all parsing happens in the side panel with core code.
**Compromise.** On unsupported sites the user must click the toolbar button (or grant access) before scanning. Chrome shows a host-permission warning for the four supported sites at install.

## D3. Structured data first, then URL structure, then selectors, then text
**Context.** Listing site markup changes often; selectors are fragile.
**Decision.** JSON-LD and meta tags are parsed generically; adapters add stable URL-slug parsing and a handful of selector hints; deterministic regex parsers fill gaps. Each listing records the strategies used and the fields missing.
**Compromise.** Text parsers are conservative and miss phrasing they do not know. Missing fields become tour questions instead of guesses.

## D4. Deterministic entity resolution with explainable evidence
**Context.** Building identity is the core feature and mistakes attach the wrong reviews.
**Decision.** Weighted evidence scoring (see architecture.md), three confidence levels, user confirmation for ambiguity, leasing offices never merged with buildings, and reviews only for high-confidence or user-confirmed buildings. No LLM in the matching path.
**Compromise.** Medium confidence is common when only one source names the building (for example, City footprints without a Google key). The user confirms with one click.

## D5. Backend research gateway with a provider policy table
**Context.** API keys cannot ship in the extension; provider terms differ (caching, AI use, attribution).
**Decision.** A small Hono server holds keys, caches per provider TTL, deduplicates in-flight calls, rate-limits per anonymous install id, enforces daily caps on paid SKUs, and tracks usage. `policies.ts` is the authority on what may be cached, analyzed or sent to an LLM; client flags are ignored.
**Compromise.** Users who want more than free mode need a running server. Caches and limits are in memory (single instance).

## D6. Google Places: no caching, no derived analysis, no LLM
**Context.** Google Maps Platform terms allow storing place IDs, limit lat/lng caching to 30 days, prohibit creating content from Google Maps Content, and do not expressly allow sending it to non-Google LLMs.
**Decision.** Google responses are never cached (dedupe only), never run through LeaseLens theme analysis or Claude, and only the place ID is persisted in the shortlist. Google's own review summary is displayed with its required disclosure. Attribution "Google Maps" and author attribution are shown.
**Compromise.** Resident themes come only from the user's own notes and other permitted sources, not from Google reviews. Saved comparisons say "open the listing" for ratings.

## D7. Link-out for Yelp, Reddit, ApartmentRatings, BBB and listing sites
**Context.** Yelp's API is paid and forbids ingesting content into generative AI; Reddit requires a commercial agreement; ApartmentRatings and BBB have no open API; Zillow's APIs are invite-only.
**Decision.** Generate targeted search links the user opens. Offer a notes box where users paste what they read for their own analysis, with a warning not to paste content from sites that forbid AI processing.
**Compromise.** No automatic aggregation from these sources in the MVP.

## D8. AI analysis only on verified quotes
**Context.** The brief requires every AI claim to be traceable and protection against prompt injection in reviews.
**Decision.** Structured output (Zod schema) where every claim cites an evidence id and a verbatim quote. The server keeps a claim only if the quote appears in that evidence, and the UI shows the quote, not model prose. Evidence is delimited and labeled untrusted; the model has no tools. Default model Claude Opus 5.5 at low effort, server-side refusal fallback enabled, model configurable (`ANTHROPIC_MODEL`). Keyword analysis is the always-available fallback.
**Compromise.** The AI can mislabel a real quote's category; it cannot invent text.

## D9. Chicago as the first city adapter
**Context.** The brief prioritizes Chicago condos without conventional community profiles.
**Decision.** City footprints (names, address ranges, year built, units) feed resolution; violations (expanded by `property_group` to cover multi-address buildings), permits and building-related 311 types feed records; crime counts by type within 500 m for 90 days (ending 7 days ago, reflecting publication lag) feed the area view without any score. The City's required disclaimer is shown.
**Compromise.** The footprints dataset was last updated in 2015, so newer buildings or renamed buildings may be missing there; the UI labels its facts with that date.

## D10. Neighborhood data: configurable Overpass, Google fallback
**Context.** OpenStreetMap is free, but the public Overpass instance is for the OSM community and rejected automated load during testing.
**Decision.** `OVERPASS_URL` is opt-in (self-hosted or commercial instance in production). Without it, one Google Nearby Search (Pro SKU) ranked by distance is used if a key exists.
**Compromise.** Out of the box with no keys and no Overpass instance, the area view shows only Chicago incident counts and commute links.

## D11. Local-only user data
**Context.** No account in the first release.
**Decision.** Shortlist, notes, requirements, confirmations and settings live in `chrome.storage.local`, validated with Zod on read. Clear-all is in Settings.
**Compromise.** No sync across devices (planned for phase 3).

## D12. Playwright pinned to the installed Chromium
**Context.** Playwright 1.66 needs Chromium revision 1259; the development machine has 1255.
**Decision.** Pin `@playwright/test` to 1.65.2. Upgrading means running `npx playwright install chromium` and bumping the pin together.
