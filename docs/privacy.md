# LeaseLens privacy policy (draft)

_Draft for the Chrome Web Store listing. Review with counsel and add the operator's legal name and contact before publishing._

## What LeaseLens reads
LeaseLens reads a web page only when you open the LeaseLens side panel on it. On the supported listing sites (Zillow, Redfin, Apartments.com, Realtor.com) it re-reads the listing when you move to another listing while the panel is open. It reads listing details only: structured listing data, the page title and headings, and visible listing text (address, price, rooms, size, amenities, fees, pet and parking details, availability, the listing agent or manager, and the main photo URL).

It does not read form fields, passwords, payment details, messages, cookies, other tabs, or your browsing history.

## What is sent, and to whom
- **Your configured LeaseLens research server** receives the building's street address (never your unit number), the building name the listing advertises, listing coordinates if published on the page, and an anonymous random install id used only for rate limiting.
- The server queries, on your behalf: the U.S. Census Bureau geocoder, the City of Chicago Data Portal, and, if the operator configured them, Google Maps Platform and an OpenStreetMap service. These receive the building address or coordinates only.
- **AI analysis (off by default).** If you turn it on and press "Analyze with AI", the notes you typed or pasted for that building are sent through the server to Anthropic's Claude API to group them into themes.

## What is stored
Stored only in your browser (`chrome.storage.local`): your shortlist (listing details, statuses, notes, LeaseLens findings and Google place IDs), your requirements, your research notes, building confirmations, and settings. Google ratings and reviews are displayed live and never stored. You can delete everything in Settings, "Clear all LeaseLens data", or by removing the extension.

The research server keeps short-lived in-memory caches of public data (address matches, City records, OpenStreetMap results) and daily request counters. It does not store your notes or build profiles of users.

## What LeaseLens does not do
No advertising, no selling or sharing of data, no analytics or tracking, no use of your data for credit, lending or housing eligibility decisions, no transfer to data brokers, and no use for training AI models.

## Limited use
LeaseLens's use of information complies with the Chrome Web Store User Data Policy, including the Limited Use requirements.
