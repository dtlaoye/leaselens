import { normalizeAddress } from "@leaselens/core";
import { FileQuestion, Globe, KeyRound, Loader2, MapPinned, MousePointerClick, ScanSearch, SearchX } from "lucide-react";
import { useState } from "react";
import { Button, Card, EmptyState, Field, inputClass } from "../components/ui/primitives";
import type { PageState } from "../lib/usePage";

export function ManualAddressForm({ onSubmit, initial = "" }: { onSubmit: (address: string, name: string | null) => void; initial?: string }) {
  const [address, setAddress] = useState(initial);
  const [name, setName] = useState("");
  const parsed = address.trim().length > 5 ? normalizeAddress(address) : null;
  return (
    <Card className="p-3.5">
      <form
        className="space-y-2.5"
        onSubmit={(e) => {
          e.preventDefault();
          if (address.trim()) onSubmit(address.trim(), name.trim() || null);
        }}
      >
        <Field label="Look up an address" htmlFor="manual-address" hint={parsed && !parsed.isComplete ? "Add the street number and city or ZIP for the best results." : "Include the unit if you know it, e.g. 400 E Randolph St #1204, Chicago, IL"}>
          <input id="manual-address" className={inputClass} value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Street address, city, state" autoComplete="off" />
        </Field>
        <Field label="Building name (optional)" htmlFor="manual-name">
          <input id="manual-name" className={inputClass} value={name} onChange={(e) => setName(e.target.value)} placeholder="If the listing mentions one" autoComplete="off" />
        </Field>
        <Button type="submit" variant="primary" icon={MapPinned} disabled={!address.trim()} className="w-full">
          Research this address
        </Button>
      </form>
    </Card>
  );
}

export function PageStateView({ page, onManual, onRequestAccess, onRescan }: { page: PageState; onManual: (a: string, n: string | null) => void; onRequestAccess: () => void; onRescan: () => void }) {
  let content: React.ReactNode;
  switch (page.status) {
    case "loading":
      content = <EmptyState icon={Loader2} title="Looking at this page…" />;
      break;
    case "scanning":
      content = <EmptyState icon={ScanSearch} title={`Reading the ${page.label} listing…`} />;
      break;
    case "no_access":
      content = (
        <EmptyState icon={MousePointerClick} title="Open LeaseLens on a listing">
          Go to a listing on Zillow, Redfin, Apartments.com or Realtor.com. On other sites, click the LeaseLens toolbar button while viewing the listing.
        </EmptyState>
      );
      break;
    case "restricted":
      content = <EmptyState icon={Globe} title="Nothing to research on this page">Browse to a rental or sale listing, or enter an address below.</EmptyState>;
      break;
    case "not_listing":
      content = (
        <EmptyState icon={SearchX} title={`Open a single ${page.label} listing`}>
          This looks like search results. Click into a listing and LeaseLens will pick it up automatically.
        </EmptyState>
      );
      break;
    case "no_address":
      content = (
        <EmptyState icon={FileQuestion} title="No address found on this page" action={<Button size="sm" onClick={onRescan}>Scan again</Button>}>
          The listing may hide its address or still be loading. You can type the address below.
        </EmptyState>
      );
      break;
    case "error":
      content = (
        <EmptyState
          icon={page.needsPermission ? KeyRound : FileQuestion}
          title={page.message}
          action={page.needsPermission ? <Button size="sm" variant="primary" onClick={onRequestAccess}>Allow on this site</Button> : <Button size="sm" onClick={onRescan}>Try again</Button>}
        >
          {page.needsPermission ? "LeaseLens only reads the listing details on this page, and only when you ask." : "You can enter the address manually instead."}
        </EmptyState>
      );
      break;
    default:
      content = null;
  }
  return (
    <div className="space-y-3 p-3">
      <Card>{content}</Card>
      <ManualAddressForm onSubmit={onManual} initial={page.status === "no_address" ? "" : ""} />
    </div>
  );
}
