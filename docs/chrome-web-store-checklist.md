# Chrome Web Store readiness checklist

Status key: [x] done in this repository, [ ] still to do.

## Build and package
- [x] Manifest V3, `minimum_chrome_version: 116` (side panel API).
- [x] Icons 16, 32, 48, 128 (`apps/extension/public/icon/`).
- [x] Production build and zip: `pnpm zip` writes `apps/extension/.output/leaselensextension-<version>-chrome.zip`.
- [x] No remote code: all scripts bundled; no `eval`; injected function is part of the bundle.
- [ ] Set `WXT_BACKEND_URL` to the production server before building the store package.
- [ ] Bump `version` in `apps/extension/package.json` for each upload.

## Single purpose
- [x] One purpose: help a person research a rental or for-sale property they are viewing. No unrelated features.

## Permission justifications (paste into the dashboard)
| Permission | Justification |
|---|---|
| `sidePanel` | LeaseLens's interface is the Chrome side panel, opened from the toolbar button. |
| `activeTab` | Reads the listing on the current page only when the user clicks the LeaseLens button, for listing sites without built-in support. |
| `scripting` | Injects a small function that returns the listing's structured data and visible listing text when the panel needs it. No persistent content scripts. |
| `storage` | Saves the user's shortlist, notes, requirements and settings locally on their device. |
| Host permissions for zillow.com, redfin.com, apartments.com, realtor.com | Lets the panel follow the user from listing to listing on these sites (including in-page navigation) without a click per listing, so stale information is never shown. |
| Optional host permission `https://*/*` | Requested at runtime, per site, only if the user asks LeaseLens to read a listing on another site. |

## Privacy practices tab
- [x] Privacy policy drafted (`docs/privacy.md`). [ ] Publish it at a public URL and add the operator's contact.
- Data collected, to declare: **website content** (listing details from pages the user researches) and **location** (the property address, which is not the user's location). No personally identifiable information, health, financial, authentication, personal communications, or browsing history.
- [x] Certify: not sold to third parties; not used for unrelated purposes; not used for creditworthiness or lending.
- [x] Limited Use statement included in the policy.

## Content and listing
- [ ] Store description (avoid claims of completeness: say "public records for Chicago", "ratings from Google when available").
- [ ] Screenshots 1280x800 or 640x400: Overview, Building records, Reviews, Area, Saved comparison. Use Demo mode so no third-party content appears in marketing images.
- [ ] Small promo tile 440x280.
- [ ] Category: Productivity (or Search tools).
- [ ] Support URL or email.

## Third-party terms before launch
- [ ] Google Maps Platform: billing account, API key restricted to Places API (New) and Routes API and to the server's IP; confirm attribution placement; legal review of the "listings or directory service" clause.
- [ ] City of Chicago: verify the exact disclaimer wording at chicago.gov; register an app token.
- [ ] OpenStreetMap: production Overpass instance (self-hosted or commercial); attribution shown.
- [ ] Anthropic: production API key with spend limits; AI analysis stays opt-in.
- [ ] Do not use real listing photos, reviews or Google data in store screenshots.

## Security and quality
- [x] No API keys in the extension bundle (all keys server-side).
- [x] Server: CORS restricted via `ALLOWED_ORIGINS`, rate limits, daily caps, input validation, generic error messages.
- [x] Untrusted page and review text treated as data; AI output limited to verified quotes.
- [x] Unit tests (core, server, extension) and Playwright end-to-end tests pass.
- [x] Accessible: keyboard focus styles, labeled controls, contrast-checked tokens, reduced-motion support, light and dark themes.
- [ ] Manual verification on live listings for each supported site (see limitations.md).
- [ ] Add real authentication between extension and server before public launch.
