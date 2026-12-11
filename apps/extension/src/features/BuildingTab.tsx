import { RECORD_CATEGORY_LABELS } from "@leaselens/core";
import type { Fact, PublicRecord } from "@leaselens/core";
import { BadgeCheck, CheckCircle2, CircleDashed, ClipboardCheck, FileWarning, Hammer, Landmark, Megaphone, ScrollText } from "lucide-react";
import { useMemo } from "react";
import { Badge, Button, Card, CardBody, CardHeader, Disclosure, EmptyState, ExternalLink, SkeletonCard, formatDate } from "../components/ui/primitives";
import { amenityGroups } from "../lib/facts";
import { RedFlagList } from "./Findings";
import type { ResearchView } from "./view";

const FACT_STATUS: Record<Fact["status"], { label: string }> = {
  confirmed: { label: "Public record" },
  advertised: { label: "Advertised by listing" },
  unverified: { label: "Unverified" },
};

function ProfileCard({ facts }: { facts: Fact[] }) {
  return (
    <Card>
      <CardHeader icon={Landmark} title="Building profile" />
      <CardBody>
        {facts.length === 0 ? (
          <p className="text-xs text-fg-muted">No verified building details yet.</p>
        ) : (
          <dl className="divide-y divide-border">
            {facts.map((f) => (
              <div key={f.key} className="flex items-start justify-between gap-3 py-1.5 first:pt-0 last:pb-0">
                <dt className="min-w-0">
                  <span className="block text-xs text-fg-muted">{f.label}</span>
                  <span title={f.sourceName} className={f.status === "confirmed" ? "text-2xs font-medium text-info" : "text-2xs text-fg-subtle"}>
                    {FACT_STATUS[f.status].label}
                  </span>
                </dt>
                <dd className="max-w-[62%] text-right text-xs font-medium text-fg">{f.value}</dd>
              </div>
            ))}
          </dl>
        )}
      </CardBody>
    </Card>
  );
}

function AmenitiesCard({ view }: { view: ResearchView }) {
  const g = amenityGroups(view.listing, view.records);
  return (
    <Card>
      <CardHeader icon={ClipboardCheck} title="Amenities" />
      <CardBody className="space-y-2.5">
        {g.confirmed.length > 0 && (
          <div>
            <p className="mb-1 text-2xs font-semibold text-fg-subtle uppercase">Confirmed by records</p>
            <ul className="flex flex-wrap gap-1.5">
              {g.confirmed.map((a) => (
                <li key={a.label}><Badge tone="info" icon={BadgeCheck} title={a.basis}>{a.label}</Badge></li>
              ))}
            </ul>
          </div>
        )}
        <div>
          <p className="mb-1 text-2xs font-semibold text-fg-subtle uppercase">Advertised by the listing</p>
          {g.advertised.length === 0 ? (
            <p className="text-xs text-fg-muted">None listed.</p>
          ) : (
            <ul className="flex flex-wrap gap-1.5">
              {g.advertised.map((a) => (
                <li key={a}><Badge icon={CheckCircle2}>{a}</Badge></li>
              ))}
            </ul>
          )}
        </div>
        {g.unverified.length > 0 && (
          <div>
            <p className="mb-1 text-2xs font-semibold text-fg-subtle uppercase">Not mentioned, ask on your tour</p>
            <ul className="flex flex-wrap gap-1.5">
              {g.unverified.map((a) => (
                <li key={a}><Badge icon={CircleDashed}>{a}</Badge></li>
              ))}
            </ul>
          </div>
        )}
      </CardBody>
    </Card>
  );
}

function RecordRow({ r }: { r: PublicRecord }) {
  const open = /OPEN/i.test(r.status ?? "");
  return (
    <li className="py-2 first:pt-0 last:pb-0">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-medium text-fg">{r.title}</p>
        {r.status && <Badge tone={open ? "warning" : "neutral"}>{r.status.toLowerCase().replace(/^\w/, (c) => c.toUpperCase())}</Badge>}
      </div>
      {r.detail && <p className="mt-0.5 line-clamp-2 text-2xs text-fg-muted" title={r.detail}>{r.detail}</p>}
      <p className="mt-0.5 text-2xs text-fg-subtle">
        {formatDate(r.date)} · {RECORD_CATEGORY_LABELS[r.category]}
        {r.address ? ` · ${r.address}` : ""}
        {r.cost ? ` · $${r.cost.toLocaleString("en-US")}` : ""}
      </p>
    </li>
  );
}

function RecordGroup({ title, icon, records, note }: { title: string; icon: typeof ScrollText; records: PublicRecord[]; note: string }) {
  const byCat = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of records) m.set(RECORD_CATEGORY_LABELS[r.category], (m.get(RECORD_CATEGORY_LABELS[r.category]) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [records]);
  return (
    <Card>
      <CardHeader icon={icon} title={title} meta={<Badge>{records.length}</Badge>} />
      <CardBody className="space-y-2">
        <p className="text-2xs text-fg-subtle">{note}</p>
        {records.length > 0 && (
          <>
            <ul className="flex flex-wrap gap-1.5">
              {byCat.map(([cat, n]) => (
                <li key={cat}><Badge>{cat}: {n}</Badge></li>
              ))}
            </ul>
            <ul className="divide-y divide-border">{records.slice(0, 5).map((r) => <RecordRow key={r.id} r={r} />)}</ul>
            {records.length > 5 && (
              <Disclosure summary={`Show ${records.length - 5} more`}>
                <ul className="divide-y divide-border">{records.slice(5, 60).map((r) => <RecordRow key={r.id} r={r} />)}</ul>
              </Disclosure>
            )}
          </>
        )}
      </CardBody>
    </Card>
  );
}

export function BuildingTab({ view }: { view: ResearchView }) {
  const b = view.state.building;
  const records = view.records;
  const violations = records.filter((r) => r.kind === "violation");
  const complaints = records.filter((r) => r.kind === "complaint_311");
  const permits = records.filter((r) => r.kind === "permit");
  const since = b.status === "ok" && b.data.recordsWindow ? formatDate(b.data.recordsWindow.from) : null;

  return (
    <div className="space-y-3">
      <ProfileCard facts={view.facts} />
      <AmenitiesCard view={view} />
      <RedFlagList flags={view.flags} hasRecords={records.length > 0} recordsLoading={b.status === "loading"} />

      {b.status === "loading" && <SkeletonCard lines={4} />}
      {b.status === "error" && (
        <Card>
          <EmptyState icon={FileWarning} title="Public records could not be loaded" tone="warning" action={<Button size="sm" onClick={view.actions.retry}>Try again</Button>}>
            {b.message}
          </EmptyState>
        </Card>
      )}
      {b.status === "idle" && !view.selected && !view.offline && (
        <Card><EmptyState icon={Landmark} title="Choose the building first">Public records load once the building is identified.</EmptyState></Card>
      )}
      {view.offline && (
        <Card><EmptyState icon={Landmark} title="Public records need the research server">Connect it in Settings to check violations, permits and complaints.</EmptyState></Card>
      )}
      {b.status === "ok" && !b.data.cityAdapter && (
        <Card>
          <EmptyState icon={Landmark} title="Public records not available for this city yet">
            {b.data.notes[0]?.message ?? "LeaseLens currently supports Chicago building records."}
          </EmptyState>
        </Card>
      )}
      {b.status === "ok" && b.data.cityAdapter && (
        <>
          {b.data.searchedAddresses.length > 1 && <p className="px-1 text-2xs text-fg-subtle">Searched {b.data.searchedAddresses.length} street numbers for this building: {b.data.searchedAddresses.slice(0, 6).join(", ")}{b.data.searchedAddresses.length > 6 ? "…" : ""}</p>}
          <RecordGroup title="Building code violations" icon={ScrollText} records={violations} note={violations.length === 0 ? `No violations found since ${since}. That does not prove the building has no issues.` : `City inspection findings since ${since}. Open status can lag behind repairs.`} />
          <RecordGroup title="311 complaints" icon={Megaphone} records={complaints} note="Building-related complaints residents filed with the City in the last 3 years. Complaints are allegations, not inspection findings." />
          <RecordGroup title="Permits" icon={Hammer} records={permits} note={`Building permits since ${since}. Large projects can mean construction noise or upgrades.`} />
          <Card className="px-3.5 py-3">
            <p className="text-2xs text-fg-subtle">
              Source: City of Chicago Data Portal.{" "}
              <ExternalLink href="https://webapps1.chicago.gov/buildingrecords/home" className="text-2xs">Verify on the City's building records site</ExternalLink>
            </p>
            <Disclosure summary="City data disclaimer" className="mt-1.5">
              <p className="text-2xs text-fg-subtle">{b.data.attributions[0]?.notice}</p>
            </Disclosure>
          </Card>
        </>
      )}
    </div>
  );
}
