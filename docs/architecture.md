# Architecture

## Overview

```
 Listing tab (zillow.com, redfin.com, ...)                     LeaseLens research server (Hono, Node 22)
 ┌──────────────────────────┐                                  ┌────────────────────────────────────────┐
 │ collectPageSnapshot()    │  injected on demand              │ /v1/resolve      census + footprints +  │
 │ (JSON-LD, meta, H1,      │◄──── chrome.scripting ─────┐     │                  Google Text Search      │
 │  hint selectors, text)   │                             │     │ /v1/building     Chicago violations,     │
 └──────────────────────────┘                             │     │                  permits, 311            │
                                                          │     │ /v1/reviews      Google Place Details    │
 Side panel (React)                                       │     │ /v1/neighborhood Overpass or Google,     │
 ┌──────────────────────────────────────────────────┐    │     │                  Chicago crime counts    │
 │ useActivePage   tab tracking, SPA nav, scan tokens│────┘     │ /v1/commute      Google Routes           │
 │ core.extractListing  site adapter + JSON-LD       │          │ /v1/analyze      keyword or Claude with  │
 │ useResearch     resolve → records/area/reviews    │──fetch──►│                  verified quotes         │
 │ core: red flags, requirements, questions, costs   │          │ policies.ts, TTL cache + dedupe,        │
 │ chrome.storage.local: shortlist, prefs, notes     │          │ per-client rate limit, daily caps,      │
 └──────────────────────────────────────────────────┘          │ usage tracking                           │
                                                                └────────────────────────────────────────┘
```

## Data flow for one listing

1. **Page tracking** (`apps/extension/src/lib/usePage.ts`). The side panel watches the active tab in its window. URL changes (including single-page-app `pushState` navigation) increment a scan token and clear the current listing immediately, so no stale listing stays on screen. Search result pages on supported sites show "open a single listing".
2. **Snapshot** (`packages/core/src/extraction/snapshot.ts`). `chrome.scripting.executeScript` injects a self-contained function that returns JSON-LD blocks, selected meta tags, the H1, text for a few adapter-provided selectors, and a capped slice of visible text. No forms, cookies, storage or other tabs. If the address is not rendered yet, the panel retries up to three times.
3. **Extraction** (`extraction/registry.ts`, `adapters/sites.ts`, `build.ts`). The site adapter contributes URL-structure facts (Zillow and Realtor.com address slugs, Redfin `unit-12W` segments, Apartments.com property slugs) and selector hints. The shared pipeline then prefers JSON-LD, then meta tags, then deterministic text parsers (`facts.ts`). The result records which strategies fired and which fields are missing.
4. **Normalization** (`address/normalize.ts`). USPS abbreviations, directionals, ordinal words, address ranges, unit designators (APT, UNIT, #, PH...), comma-free URL forms. Produces a `buildingKey` that is identical for every unit in a building.
5. **Resolution** (`resolution/resolve.ts`, server `/v1/resolve`). The server geocodes the building address (never the unit) with the Census geocoder, fetches City footprints (by address range, then by the polygon containing the geocoded point) and Google Text Search candidates. Core clusters observations into buildings and scores each with explainable evidence (see below).
6. **Progressive research** (`useResearch.ts`). Once a building is selected (automatically for high or medium confidence, by the user otherwise), records, neighborhood and reviews load in parallel. Reviews load only for high confidence or user-confirmed buildings. Every request is cancellable; a listing change aborts all of them.
7. **Derivation** (in `App.tsx` via core). Facts with provenance, red flags, requirement fit, tour questions, cost estimate and research links are computed locally and deterministically.

## Entity resolution

Deterministic, evidence-based, no LLM. Each candidate starts at 20 points and accumulates weighted evidence:

| Evidence | Weight |
|---|---|
| Street address matches exactly | +40 |
| Address inside the building's address range | +35 |
| Different number, same street, within 60 m (second entrance) | +10 |
| Different number on same street | -25 |
| Different street | -35 |
| ZIP or city conflict | -20 |
| Within 40 m of the geocoded address / within 100 m | +20 / +10 |
| More than 250 m / more than 1 km away | -25 / -50 |
| Name matches the listing / partially matches | +25 / +12 |
| Listing uses a different name (possible former or marketing name) | -5 |
| Same name from independent sources | +15 |
| Present in a public record dataset | +10 |
| Residential place type | +10 |
| Leasing office, management company, realty or agency | -40, never merged with the building |

Confidence: **high** needs an address match, score 75+, and either two independent providers or a listing name match. **Medium** needs an address match and 45+. Everything else is **low**. If the two best plausible buildings are within 12 points and have different names, the result is low and the user chooses. A named building must actually sit at the address to win; otherwise LeaseLens researches the plain street address and says so.

## Trust model in the UI

- Facts carry a status: **public record**, **advertised by listing**, or **unverified**.
- Red flags carry a basis: **public record** (inspection findings, permits), **resident report, unverified** (311 complaints, themes from notes), **listing inconsistency**.
- Requirements are **meets**, **does not meet** or **not yet verified**. Unknown is never a failure.
- Themes show mention counts and distinct sources, labeled **isolated** (one source) or **recurring**. No percentages.
- Every empty result says that absence of evidence is not proof of no problems.

## Server design

- `createApp(env)` builds a Hono app with CORS restricted to extension origins, a per-client sliding-window rate limit (anonymous install id), Zod-validated bodies, and a uniform error envelope.
- `ProviderContext` holds the TTL cache (with in-flight dedupe), and a `UsageTracker` that enforces daily caps on paid SKUs and feeds `GET /v1/usage`.
- `services/research.ts` wraps every provider call in `attempt()`, which turns failures into per-source notes. One provider failing never fails the response.
- `providers/policies.ts` encodes provider terms: cache lifetime, whether LeaseLens may analyze the content, whether it may go to an LLM, and attribution text.

## Extension design

- Manifest V3, side panel opened by the toolbar action (`entrypoints/background.ts`). No content scripts are registered; extraction is injected only when the panel asks.
- `src/lib/storage.ts`: Zod-validated `chrome.storage.local` with a small subscription hook.
- `src/lib/api.ts`: typed client; responses validated with the same Zod schemas the server uses; identical in-flight requests are shared; callers can stop waiting without cancelling shared work.
- Design tokens in `src/styles/tokens.css` (light and dark), mapped to Tailwind theme names in `globals.css`. Components never contain raw color values.

## Extending

See "Adding things" in [AGENTS.md](../AGENTS.md) for new listing sites, cities and review providers.
