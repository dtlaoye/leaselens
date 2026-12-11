# LeaseLens: notes for coding agents

Chrome MV3 extension (side panel) + Hono research server + shared pure-TS core. pnpm workspace, Node 22, strict TypeScript.

## Layout
- `packages/core`: all domain logic (schemas, address normalization, extraction adapters, entity resolution, themes, red flags, requirements, tour questions, costs). No DOM, no network, no chrome APIs. Exported as TS source (`exports: ./src/index.ts`); no build step.
- `apps/server`: provider integrations behind `/v1/*`. `src/providers/policies.ts` is the single source of truth for provider terms (cache TTL, whether analysis or AI processing is allowed). The server ignores client-sent permission flags.
- `apps/extension`: WXT + React 19 + Tailwind v4. Entry points in `entrypoints/`; app code in `src/`.

## Commands
- `pnpm test` (vitest in every package), `pnpm typecheck`, `pnpm test:e2e` (builds, then Playwright with the real extension).
- Playwright is pinned to 1.65.2 to match the locally installed Chromium revision 1255. Bump both together.
- `pnpm dev:server` runs on :8787 and reads `apps/server/.env`.

## Rules that matter
- Never fabricate reviews, ratings, building facts or API responses. Fabricated data lives only in `apps/extension/src/lib/demo.ts` and must stay labeled as demo in the UI.
- Do not call an LLM for extraction, normalization or matching; those are deterministic in core.
- Google Places content: never cache (TTL 0, dedupe only), never analyze, never send to an LLM, never persist in the extension except the place ID. Show "Google Maps" attribution and author attribution.
- Reviews load only for a building that is high confidence or user-confirmed.
- AI claims must quote evidence verbatim; `verifyAndAggregate` in `apps/server/src/providers/claude.ts` drops anything that does not.
- Only the building address goes to providers, never the unit number.
- Colors, radii and shadows come from `apps/extension/src/styles/tokens.css` via Tailwind theme names (`bg-surface`, `text-fg-muted`...). No raw hex values in components. Icons are Lucide.
- User-facing copy: no em dashes.
- The `collectPageSnapshot` function is serialized into pages by `chrome.scripting.executeScript`; keep it self-contained (no imports or module-scope references).

## Adding things
- New listing site: add a `ListingAdapter` in `packages/core/src/extraction/adapters/sites.ts`, register it in `SITE_ADAPTERS`, add its host to `host_permissions` in `apps/extension/wxt.config.ts`, and add a synthetic fixture + test in `packages/core/test`.
- New city: add a provider module like `apps/server/src/providers/chicago.ts` (footprint observations for resolution, records for `/v1/building`, optional safety stats), branch on the city in `services/research.ts`, add policies, and document it in `docs/api-integrations.md`.
- New review provider: return `ReviewSourceResult` with correct `subject` (building vs management) and `analysisAllowed`; add a policy entry.

## Fixtures
`packages/core/test/fixtures/*.html` are hand-written synthetic pages. Do not commit captured copies of real listing pages.
