import { evaluateRequirements, summarizeRequirements } from "@leaselens/core";
import type { Preferences, SavedProperty, SavedStatus } from "@leaselens/core";
import clsx from "clsx";
import { BookmarkX, Columns3, ExternalLink as ExtIcon, Trash2, X } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Card, EmptyState, IconButton, inputClass, money } from "../components/ui/primitives";
import type { Tone } from "../components/ui/primitives";

export const STATUS_LABELS: Record<SavedStatus, { label: string; tone: Tone }> = {
  interested: { label: "Interested", tone: "neutral" },
  contacted: { label: "Contacted", tone: "info" },
  tour_scheduled: { label: "Tour scheduled", tone: "accent" },
  toured: { label: "Toured", tone: "accent" },
  applied: { label: "Applied", tone: "success" },
  rejected: { label: "Rejected", tone: "danger" },
  unavailable: { label: "No longer available", tone: "neutral" },
};

function SavedCard({ p, selected, onToggle, onChange, onRemove }: { p: SavedProperty; selected: boolean; onToggle: () => void; onChange: (patch: Partial<SavedProperty>) => void; onRemove: () => void }) {
  const [notes, setNotes] = useState(p.notes);
  return (
    <Card as="li" className={clsx("p-3", selected && "ring-2 ring-accent")}>
      <div className="flex items-start gap-2">
        <input type="checkbox" className="mt-1 size-3.5 accent-accent" checked={selected} onChange={onToggle} aria-label={`Compare ${p.buildingName ?? p.addressLine}`} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-semibold text-fg">{p.buildingName ?? p.addressLine.split(",")[0]}</p>
          <p className="truncate text-2xs text-fg-subtle">
            {p.addressLine}
            {p.unit ? ` · Unit ${p.unit}` : ""}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-fg-muted">
            {p.listing.price !== null && <span className="font-medium text-fg">{money(p.listing.price)}{p.listing.kind === "rent" ? "/mo" : ""}</span>}
            {p.listing.beds !== null && <span>{p.listing.beds === 0 ? "Studio" : `${p.listing.beds} bd`}</span>}
            {p.redFlagTitles.length > 0 && <Badge tone="warning">{p.redFlagTitles.length} concern{p.redFlagTitles.length === 1 ? "" : "s"}</Badge>}
            {p.demo && <Badge tone="demo">Demo</Badge>}
          </div>
        </div>
        <div className="-mt-1 -mr-1 flex">
          {p.listing.url && !p.demo && (
            <a href={p.listing.url} target="_blank" rel="noopener noreferrer" aria-label="Open listing" title="Open listing" className="inline-flex size-8 items-center justify-center rounded-control text-fg-muted hover:bg-surface-2 hover:text-fg">
              <ExtIcon className="size-4" aria-hidden />
            </a>
          )}
          <IconButton label="Remove from shortlist" icon={Trash2} onClick={onRemove} />
        </div>
      </div>
      <div className="mt-2 flex items-center gap-2">
        <label className="sr-only" htmlFor={`status-${p.id}`}>Status</label>
        <select id={`status-${p.id}`} className={clsx(inputClass, "h-7 w-auto text-xs")} value={p.status} onChange={(e) => onChange({ status: e.target.value as SavedStatus })}>
          {(Object.keys(STATUS_LABELS) as SavedStatus[]).map((s) => (
            <option key={s} value={s}>{STATUS_LABELS[s].label}</option>
          ))}
        </select>
      </div>
      <label className="sr-only" htmlFor={`notes-${p.id}`}>Notes</label>
      <textarea id={`notes-${p.id}`} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => notes !== p.notes && onChange({ notes })} placeholder="Notes: tour time, impressions, contact…" className="mt-2 w-full resize-y rounded-control border border-border bg-surface p-2 text-xs text-fg placeholder:text-fg-subtle focus:border-accent focus:outline-none" />
    </Card>
  );
}

function Compare({ items, prefs, onClose }: { items: SavedProperty[]; prefs: Preferences; onClose: () => void }) {
  const rows: Array<{ label: string; get: (p: SavedProperty) => string }> = [
    { label: "Rent", get: (p) => (p.listing.price !== null ? money(p.listing.price) : "Not listed") },
    { label: "Est. monthly", get: (p) => (p.costs.monthly !== null ? money(p.costs.monthly) : "Unknown") },
    { label: "Move-in", get: (p) => (p.costs.moveIn !== null ? `${money(p.costs.moveIn)}+` : "Unknown") },
    { label: "Beds / baths", get: (p) => `${p.listing.beds ?? "?"} / ${p.listing.baths ?? "?"}` },
    { label: "Building", get: (p) => p.buildingName ?? "Unnamed" },
    { label: "Match", get: (p) => (p.userConfirmed ? "Confirmed by you" : p.confidence ?? "Unknown") },
    { label: "Violations", get: (p) => (p.recordCounts ? `${p.recordCounts.violations} (${p.recordCounts.openViolations} open)` : "Not checked") },
    { label: "311 complaints", get: (p) => (p.recordCounts ? String(p.recordCounts.complaints) : "Not checked") },
    { label: "Concerns", get: (p) => (p.redFlagTitles.length ? p.redFlagTitles.slice(0, 3).join("; ") : "None found") },
    { label: "Amenities", get: (p) => p.listing.amenities.slice(0, 5).join(", ") || "None listed" },
    { label: "Commute", get: (p) => (p.commuteMinutes !== null ? `${p.commuteMinutes} min` : "Not calculated") },
    {
      label: "Requirements",
      get: (p) => {
        const s = summarizeRequirements(evaluateRequirements(prefs, { listing: p.listing, facts: [], commuteMinutes: p.commuteMinutes, locationText: p.addressLine }));
        return `${s.meets} met · ${s.fails} not · ${s.unverified} ?`;
      },
    },
    { label: "Reviews", get: () => "Open the listing to load" },
  ];
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between border-b border-border px-3 py-2">
        <p className="text-[13px] font-semibold text-fg">Compare {items.length}</p>
        <IconButton label="Close comparison" icon={X} onClick={onClose} />
      </div>
      <div className="scrollbar-thin overflow-x-auto">
        <table className="w-full min-w-[420px] text-xs">
          <thead>
            <tr>
              <th className="sticky left-0 bg-surface px-2 py-1.5 text-left font-medium text-fg-subtle" scope="col"><span className="sr-only">Attribute</span></th>
              {items.map((p) => (
                <th key={p.id} scope="col" className="px-2 py-1.5 text-left font-semibold text-fg">{p.buildingName ?? p.addressLine.split(",")[0]}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label} className="border-t border-border align-top">
                <th scope="row" className="sticky left-0 bg-surface px-2 py-1.5 text-left font-medium whitespace-nowrap text-fg-muted">{r.label}</th>
                {items.map((p) => (
                  <td key={p.id} className="px-2 py-1.5 text-fg">{r.get(p)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="px-3 py-2 text-2xs text-fg-subtle">Third-party ratings are not stored on your device, per provider terms.</p>
    </Card>
  );
}

export function SavedTab({ saved, prefs, onUpdate, onRemove }: { saved: SavedProperty[]; prefs: Preferences; onUpdate: (id: string, patch: Partial<SavedProperty>) => void; onRemove: (id: string) => void }) {
  const [picked, setPicked] = useState<string[]>([]);
  const [comparing, setComparing] = useState(false);
  const [filter, setFilter] = useState<SavedStatus | "all">("all");
  if (saved.length === 0) {
    return (
      <Card>
        <EmptyState icon={BookmarkX} title="No saved properties yet">Use the bookmark on a listing to build your shortlist. Everything stays on this device.</EmptyState>
      </Card>
    );
  }
  const list = filter === "all" ? saved : saved.filter((s) => s.status === filter);
  const compareItems = saved.filter((s) => picked.includes(s.id));
  return (
    <div className="space-y-3">
      {comparing && compareItems.length >= 2 ? (
        <Compare items={compareItems} prefs={prefs} onClose={() => setComparing(false)} />
      ) : (
        <div className="flex items-center justify-between gap-2">
          <label className="sr-only" htmlFor="saved-filter">Filter by status</label>
          <select id="saved-filter" className={clsx(inputClass, "h-7 w-auto text-xs")} value={filter} onChange={(e) => setFilter(e.target.value as SavedStatus | "all")}>
            <option value="all">All ({saved.length})</option>
            {(Object.keys(STATUS_LABELS) as SavedStatus[]).map((s) => (
              <option key={s} value={s}>{STATUS_LABELS[s].label}</option>
            ))}
          </select>
          <Button size="sm" variant="primary" icon={Columns3} disabled={picked.length < 2} onClick={() => setComparing(true)}>
            Compare{picked.length >= 2 ? ` ${picked.length}` : ""}
          </Button>
        </div>
      )}
      {!comparing && picked.length < 2 && <p className="text-2xs text-fg-subtle">Tick two or three properties to compare them side by side.</p>}
      <ul className="space-y-2">
        {list.map((p) => (
          <SavedCard
            key={p.id}
            p={p}
            selected={picked.includes(p.id)}
            onToggle={() => setPicked((cur) => (cur.includes(p.id) ? cur.filter((x) => x !== p.id) : cur.length >= 3 ? cur : [...cur, p.id]))}
            onChange={(patch) => onUpdate(p.id, patch)}
            onRemove={() => {
              setPicked((cur) => cur.filter((x) => x !== p.id));
              onRemove(p.id);
            }}
          />
        ))}
      </ul>
    </div>
  );
}
