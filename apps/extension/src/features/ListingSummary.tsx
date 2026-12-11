import type { ExtractedListing, NormalizedAddress } from "@leaselens/core";
import { Bath, BedDouble, Bookmark, BookmarkCheck, Building2, RefreshCw, Ruler } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge, IconButton, money } from "../components/ui/primitives";

const SITE_LABEL: Record<ExtractedListing["site"], string> = {
  zillow: "Zillow",
  redfin: "Redfin",
  apartments: "Apartments.com",
  realtor: "Realtor.com",
  generic: "Web page",
  manual: "Manual entry",
};

export function ListingSummary({ listing, address, onRescan, onSave, saved, demo }: { listing: ExtractedListing; address: NormalizedAddress; onRescan?: () => void; onSave: () => void; saved: boolean; demo: boolean }) {
  const [imgFailed, setImgFailed] = useState(false);
  useEffect(() => setImgFailed(false), [listing.imageUrl]);
  const street = address.display.split(",")[0];
  const locality = address.display.split(",").slice(1).join(",").trim();
  return (
    <div className="flex gap-3 border-b border-border bg-surface px-3.5 py-3">
      <div className="size-14 shrink-0 overflow-hidden rounded-control bg-surface-2">
        {listing.imageUrl && !demo && !imgFailed ? (
          <img src={listing.imageUrl} alt="" className="size-full object-cover" referrerPolicy="no-referrer" onError={() => setImgFailed(true)} />
        ) : (
          <div className="flex size-full items-center justify-center">
            <Building2 className="size-6 text-fg-subtle" aria-hidden />
          </div>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-1">
          <div className="min-w-0">
            <p className="truncate text-sm leading-5 font-semibold text-fg" title={address.display}>
              {street}
              {address.unit && <span className="font-normal text-fg-muted"> · Unit {address.unit}</span>}
            </p>
            <p className="truncate text-xs text-fg-muted">{locality || "Location incomplete"}</p>
          </div>
          <div className="-mt-1 -mr-1.5 flex shrink-0">
            {onRescan && <IconButton label="Scan the page again" icon={RefreshCw} onClick={onRescan} />}
            <IconButton label={saved ? "Saved to shortlist" : "Save to shortlist"} icon={saved ? BookmarkCheck : Bookmark} onClick={onSave} className={saved ? "text-accent" : undefined} />
          </div>
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fg-muted">
          {listing.price !== null && (
            <span className="font-semibold text-fg">
              {money(listing.price)}
              {listing.kind === "rent" && <span className="font-normal text-fg-muted">/mo</span>}
            </span>
          )}
          {listing.beds !== null && (
            <span className="inline-flex items-center gap-1">
              <BedDouble className="size-3.5" aria-hidden />
              {listing.beds === 0 ? "Studio" : `${listing.beds} bd`}
            </span>
          )}
          {listing.baths !== null && (
            <span className="inline-flex items-center gap-1">
              <Bath className="size-3.5" aria-hidden />
              {listing.baths} ba
            </span>
          )}
          {listing.sqft !== null && (
            <span className="inline-flex items-center gap-1">
              <Ruler className="size-3.5" aria-hidden />
              {listing.sqft.toLocaleString("en-US")} sqft
            </span>
          )}
          <Badge tone={demo ? "demo" : "neutral"}>{demo ? "Demo listing" : SITE_LABEL[listing.site]}</Badge>
        </div>
      </div>
    </div>
  );
}
