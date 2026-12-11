# Estimated operating costs

Prices as of 2026-12-11 (see [api-integrations.md](api-integrations.md)). A "research" is one listing opened in the panel with the building identified.

## Per research, after free tiers

| Item | When it runs | Cost |
|---|---|---|
| Census geocoder, Chicago data, Overpass | Every research | $0 |
| Google Text Search Pro | 1 call (2 if the listing names a building) | $0.032 to $0.064 |
| Google Place Details Enterprise + Atmosphere | Only for a high-confidence or confirmed building | $0.025 |
| Google Nearby Search Pro | Only if no Overpass instance is configured | $0.032 |
| Google Routes | Only when the user checks a commute | about $0.005 to $0.01 |
| Claude, Opus 5.5 at low effort | Only when the user presses Analyze (about 8k input, 2k output) | about $0.07 |
| Claude, Haiku 5.5 alternative | Same | about $0.002 |

Typical keyed research without AI: **$0.06 to $0.12**. Free mode and free-provider mode: **$0**.

## Monthly scenarios

| Scenario | Volume | Google | AI | Hosting | Total |
|---|---|---|---|---|---|
| Personal use | 150 researches | $0 (inside free caps) | under $1 | $0 to $5 (free tier or small VM) | **$0 to $6** |
| Small beta | 300 users x 20 = 6,000 researches | Text Search 9,000 calls: $128; Details 4,000: $75; Nearby 6,000: $32 | 600 analyses: $42 (Opus) or $1 (Haiku) | $5 to $10 | **about $240 to $290** |
| Growth | 1,000 users x 20 = 20,000 researches | Text Search 30,000: $800; Details 12,000: $275; Nearby 20,000: $480 | 2,000 analyses: $140 or $4 | $20 to $40 (plus an Overpass VM, about $40, which removes the $480) | **about $1,300 to $1,700** |

## Cost controls already built in

- Research runs only when the user opens a listing; nothing runs in the background.
- Identical concurrent requests are shared (client and server); free public data is cached.
- Reviews load only after the building is high confidence or confirmed; Place Details uses one call for rating, reviews and summary.
- Field masks keep Text Search at the Pro SKU (no rating or reviews fields).
- Daily hard caps per paid SKU (`GOOGLE_*_DAILY_CAP`, `AI_DAILY_CAP`); hitting a cap degrades that one source with a message.
- Per-client rate limit (60 requests per minute by default).
- `GET /v1/usage` shows calls, errors and cap blocks per provider per day.
- AI is opt-in per press, with a configurable model.

## Further levers

- Skip Google Text Search when the City footprint already gives an exact, named match (saves most of the largest line item in Chicago).
- Self-host Overpass to remove Nearby Search spend.
- Move to `claude-haiku-5-5` for AI analysis.
- Add Redis to share caches and limits across instances.
