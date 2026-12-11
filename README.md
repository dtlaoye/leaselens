# LeaseLens

An evidence-first apartment research companion for Chrome. Open a listing on Zillow, Redfin, Apartments.com or Realtor.com, click the LeaseLens toolbar button, and the side panel:

- extracts the listing (address, unit, price, beds, baths, size, amenities, pets, parking, fees, availability),
- separates the unit from the building and identifies the actual building, with a confidence level and the evidence behind it,
- pulls City of Chicago public records (building code violations, permits, 311 complaints),
- shows Google ratings and reviews for a confirmed building (when configured),
- lists nearby essentials, commute time and reported incidents with clear boundaries and dates,
- highlights potential concerns, separating documented records from unverified resident reports,
- checks the place against your own requirements (meets, does not meet, not yet verified),
- generates tour questions and a copy-ready inquiry message,
- keeps a local shortlist with statuses, notes and side-by-side comparison.

It never fabricates data. Demo data exists only in an explicitly labeled Demo mode.

## Quick start

Requirements: Node 22+, pnpm 10, Chrome 116+.

```bash
pnpm install
```

```bash
cp apps/server/.env.example apps/server/.env
```

```bash
pnpm dev:server
```

```bash
pnpm --filter @leaselens/extension build
```

Then load the extension:

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose `apps/extension/.output/chrome-mv3`.
3. Pin LeaseLens, open a listing, and click the toolbar button.

For live reload while developing, run `pnpm dev:extension` instead of the build (WXT opens a Chrome instance with the extension loaded).

### Modes

| Mode | What you need | What works |
|---|---|---|
| Free mode | Nothing (no server URL in Settings) | Listing extraction, address normalization, tour questions, cost estimate, requirements check, research links, notes, shortlist |
| Free providers | The research server, no keys | All of the above, plus address verification (US Census), Chicago building identification from City footprints, violations, permits, 311 complaints and reported incidents |
| Full | Server with `GOOGLE_MAPS_API_KEY` (and optionally `ANTHROPIC_API_KEY`, `OVERPASS_URL`) | Plus Google business matching, ratings and reviews, nearby places, commute times, and AI theme analysis of your own notes |
| Demo | Turn on Demo mode in Settings | A fictional building with fabricated, labeled data to explore the UI |

## Repository layout

```
packages/core     Pure TypeScript domain logic shared by extension and server (no DOM, no network)
  schemas/        Zod schemas: listing, address, building match, research, user data, API contracts
  address/        USPS-style normalization, unit separation, address comparison
  extraction/     Injected page snapshot + site adapters (Zillow, Redfin, Apartments.com, Realtor.com, generic)
  resolution/     Deterministic building entity resolution with evidence and confidence
  analysis/       Keyword theme taxonomy, record categorization, red flags
  prefs/ tour/ cost/ research/   Requirements check, tour questions, cost estimate, research links
apps/server       Hono research gateway: provider integrations, caching, rate limits, usage caps
apps/extension    WXT + React + Tailwind side panel (Manifest V3)
docs/             Architecture, decisions, API integrations, costs, limitations, privacy, store checklist
```

## Scripts

| Command | What it does |
|---|---|
| `pnpm test` | Unit tests in every package (core, server, extension) |
| `pnpm typecheck` | Strict TypeScript across the workspace |
| `pnpm test:e2e` | Builds the extension and runs Playwright against it in Chromium |
| `pnpm dev:server` | Research server with reload on `:8787` |
| `pnpm dev:extension` | WXT dev mode |
| `pnpm build` | Production build of the extension; type-checks the server |
| `pnpm zip` | Store-ready zip in `apps/extension/.output/` |

Opt-in live integration test (real server, live City data):

```bash
LEASELENS_LIVE=1 pnpm --filter @leaselens/extension exec playwright test e2e/live.spec.ts
```

## Documentation

- [Architecture](docs/architecture.md)
- [Decision record](docs/decisions.md)
- [API integrations, pricing and terms](docs/api-integrations.md)
- [Estimated operating costs](docs/costs.md)
- [Known limitations](docs/limitations.md)
- [Privacy policy draft](docs/privacy.md)
- [Chrome Web Store readiness checklist](docs/chrome-web-store-checklist.md)

## Deploying the server

The server is a standard Hono app (`apps/server/src/app.ts` exports `createApp`). The Node entry (`src/index.ts`) runs anywhere Node 22 runs (Fly.io, Render, Railway, a small VM). Set `NODE_ENV=production`, `ALLOWED_ORIGINS` to your extension origin, and `ADMIN_TOKEN`. Caches and rate limits are in memory, so run one instance or move them to Redis before scaling out (see [limitations](docs/limitations.md)).
