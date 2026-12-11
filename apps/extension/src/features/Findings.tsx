import { REQUIREMENT_LABELS, composeInquiry, summarizeRequirements } from "@leaselens/core";
import type { RedFlag, RequirementResult, ResearchLink, TourQuestion } from "@leaselens/core";
import clsx from "clsx";
import { AlertOctagon, AlertTriangle, CheckCircle2, CircleDashed, ClipboardList, FileText, Info, Link2, ListChecks, MessageSquareText, Search, Wallet, XCircle } from "lucide-react";
import { useMemo, useState } from "react";
import { Badge, Button, Card, CardBody, CardHeader, CopyButton, Disclosure, EmptyState, ExternalLink, SectionLabel, formatDate, money } from "../components/ui/primitives";
import type { Tone } from "../components/ui/primitives";
import type { ResearchView } from "./view";

const SEVERITY: Record<RedFlag["severity"], { tone: Tone; icon: typeof AlertOctagon; label: string }> = {
  high: { tone: "danger", icon: AlertOctagon, label: "High" },
  medium: { tone: "warning", icon: AlertTriangle, label: "Medium" },
  low: { tone: "neutral", icon: Info, label: "Low" },
};

const BASIS: Record<RedFlag["basis"], { label: string; tone: Tone }> = {
  public_record: { label: "Public record", tone: "info" },
  resident_report: { label: "Resident report, unverified", tone: "neutral" },
  listing_inconsistency: { label: "Listing inconsistency", tone: "neutral" },
  derived: { label: "LeaseLens estimate", tone: "neutral" },
};

export function RedFlagItem({ flag }: { flag: RedFlag }) {
  const s = SEVERITY[flag.severity];
  return (
    <li className="flex gap-2.5 py-2.5 first:pt-0 last:pb-0">
      <s.icon className={clsx("mt-0.5 size-4 shrink-0", flag.severity === "high" ? "text-danger" : flag.severity === "medium" ? "text-warning" : "text-fg-subtle")} aria-label={`${s.label} severity`} />
      <div className="min-w-0 space-y-1">
        <p className="text-[13px] font-medium text-fg">{flag.title}</p>
        <p className="text-xs text-fg-muted">{flag.detail}</p>
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={BASIS[flag.basis].tone}>{BASIS[flag.basis].label}</Badge>
          {flag.newestDate && <span className="text-2xs text-fg-subtle">Latest {formatDate(flag.newestDate)}</span>}
        </div>
      </div>
    </li>
  );
}

export function RedFlagList({ flags, limit, hasRecords, recordsLoading, onMore }: { flags: RedFlag[]; limit?: number; hasRecords: boolean; recordsLoading: boolean; onMore?: () => void }) {
  const shown = limit ? flags.slice(0, limit) : flags;
  return (
    <Card>
      <CardHeader icon={AlertTriangle} title="Potential concerns" meta={flags.length > 0 ? <Badge>{flags.length}</Badge> : undefined} />
      <CardBody>
        {recordsLoading && flags.length === 0 ? (
          <p className="text-xs text-fg-muted">Checking public records…</p>
        ) : flags.length === 0 ? (
          <p className="text-xs text-fg-muted">
            {hasRecords ? "No concerns found in the sources checked. " : "No concerns found yet. "}
            This does not mean the building has no issues: ask about maintenance, fees and building rules during your tour.
          </p>
        ) : (
          <ul className="divide-y divide-border">{shown.map((f) => <RedFlagItem key={f.id} flag={f} />)}</ul>
        )}
        {limit && flags.length > limit && onMore && (
          <Button size="sm" variant="ghost" className="mt-2" onClick={onMore}>
            See all {flags.length} concerns
          </Button>
        )}
      </CardBody>
    </Card>
  );
}

const STATUS: Record<RequirementResult["status"], { icon: typeof CheckCircle2; cls: string; label: string }> = {
  meets: { icon: CheckCircle2, cls: "text-success", label: "Meets" },
  fails: { icon: XCircle, cls: "text-danger", label: "Does not meet" },
  unverified: { icon: CircleDashed, cls: "text-fg-subtle", label: "Not yet verified" },
};

export function RequirementsCard({ results, onEdit }: { results: RequirementResult[]; onEdit: () => void }) {
  const sum = summarizeRequirements(results);
  if (results.length === 0) {
    return (
      <Card>
        <CardHeader icon={ListChecks} title="Your requirements" />
        <CardBody>
          <p className="text-xs text-fg-muted">Set a budget and must-haves to see how this place fits.</p>
          <Button size="sm" className="mt-2" onClick={onEdit}>Set requirements</Button>
        </CardBody>
      </Card>
    );
  }
  return (
    <Card>
      <CardHeader
        icon={ListChecks}
        title="Your requirements"
        meta={sum.mustFails > 0 ? <Badge tone="danger">{sum.mustFails} must-have not met</Badge> : undefined}
        action={<Button size="sm" variant="ghost" onClick={onEdit}>Edit</Button>}
      />
      <CardBody>
        <p className="mb-2 text-xs text-fg-muted">
          {sum.meets} met · {sum.fails} not met · {sum.unverified} not yet verified
        </p>
        <ul className="space-y-1.5">
          {results.map((r) => {
            const s = STATUS[r.status];
            return (
              <li key={r.key} className="flex items-start gap-2 text-xs">
                <s.icon className={clsx("mt-0.5 size-3.5 shrink-0", s.cls)} aria-label={s.label} />
                <div className="min-w-0 flex-1">
                  <span className="font-medium text-fg">{REQUIREMENT_LABELS[r.key]}</span>
                  {r.importance === "must" && <span className="ml-1 text-2xs text-fg-subtle">must-have</span>}
                  <span className="block text-fg-muted">
                    {r.detail}
                    {r.basis?.includes("advertised") && <span className="text-fg-subtle"> (advertised, not confirmed)</span>}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      </CardBody>
    </Card>
  );
}

export function CostCard({ view }: { view: ResearchView }) {
  const c = view.costs;
  if (!c || c.monthly === null) return null;
  return (
    <Card>
      <CardHeader icon={Wallet} title="Estimated cost" />
      <CardBody className="space-y-2">
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-control bg-surface-2 px-2.5 py-2">
            <p className="text-2xs text-fg-subtle">Monthly</p>
            <p className="text-base font-semibold text-fg">{money(c.monthly)}</p>
            {c.effectiveMonthlyRent && <p className="text-2xs text-fg-muted">Effective rent {money(c.effectiveMonthlyRent)} with concession</p>}
          </div>
          <div className="rounded-control bg-surface-2 px-2.5 py-2">
            <p className="text-2xs text-fg-subtle">Due at move-in</p>
            <p className="text-base font-semibold text-fg">{money(c.moveIn)}+</p>
          </div>
        </div>
        <Disclosure summary="Breakdown">
          <dl className="space-y-0.5 text-xs">
            {[...c.monthlyLines.map((l) => ({ ...l, group: "Monthly" })), ...c.moveInLines.map((l) => ({ ...l, group: "Move-in" }))].map((l, i) => (
              <div key={i} className="flex justify-between gap-2">
                <dt className="text-fg-muted">{l.group}: {l.label}</dt>
                <dd className="text-fg">{l.amount === null ? "Ask" : money(l.amount)}</dd>
              </div>
            ))}
          </dl>
        </Disclosure>
        {c.unknowns.length > 0 && <p className="text-2xs text-fg-subtle">Not listed: {c.unknowns.join(", ")}. Totals exclude these.</p>}
      </CardBody>
    </Card>
  );
}

export function TourQuestionsCard({ view }: { view: ResearchView }) {
  const questions = view.questions;
  const [picked, setPicked] = useState<Set<string>>(() => new Set(questions.slice(0, 5).map((q) => q.id)));
  const message = useMemo(
    () =>
      composeInquiry({
        addressLine: view.address.display.split(",")[0] ?? view.address.display,
        unit: view.address.unit,
        buildingName: view.selected?.officialName ?? null,
        questions: questions.filter((q) => picked.has(q.id)).map((q) => q.question),
      }),
    [questions, picked, view.address, view.selected],
  );
  if (questions.length === 0) return null;
  const selectedText = questions.filter((q) => picked.has(q.id)).map((q) => `• ${q.question}`).join("\n");
  return (
    <Card>
      <CardHeader icon={MessageSquareText} title="Questions for your tour" meta={<Badge>{questions.length}</Badge>} />
      <CardBody className="space-y-2.5">
        <ul className="space-y-2">
          {questions.slice(0, 8).map((q) => (
            <li key={q.id}>
              <label className="flex cursor-pointer gap-2">
                <input
                  type="checkbox"
                  className="mt-0.5 size-3.5 accent-accent"
                  checked={picked.has(q.id)}
                  onChange={(e) => {
                    const next = new Set(picked);
                    if (e.target.checked) next.add(q.id);
                    else next.delete(q.id);
                    setPicked(next);
                  }}
                />
                <span className="min-w-0">
                  <span className="block text-xs text-fg">{q.question}</span>
                  <span className="block text-2xs text-fg-subtle">{q.reason}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
        {questions.length > 8 && (
          <Disclosure summary={`${questions.length - 8} more questions`}>
            <ul className="space-y-1.5">
              {questions.slice(8).map((q) => (
                <li key={q.id} className="text-xs text-fg-muted">{q.question}</li>
              ))}
            </ul>
          </Disclosure>
        )}
        <div className="flex flex-wrap gap-2">
          <CopyButton text={selectedText} label="Copy questions" />
          <CopyButton text={message} label="Copy inquiry message" />
        </div>
      </CardBody>
    </Card>
  );
}

const GROUP_LABEL: Record<ResearchLink["group"], string> = {
  reviews: "Reviews",
  community: "Community",
  complaints: "Complaints and issues",
  records: "Official records",
  listings: "Listings",
  maps: "Maps",
};

export function ResearchLinksCard({ links, compact = false }: { links: ResearchLink[]; compact?: boolean }) {
  const groups = useMemo(() => {
    const m = new Map<ResearchLink["group"], ResearchLink[]>();
    for (const l of links) m.set(l.group, [...(m.get(l.group) ?? []), l]);
    return [...m.entries()];
  }, [links]);
  const visible = compact ? groups.filter(([g]) => g === "reviews" || g === "community" || g === "records") : groups;
  return (
    <Card>
      <CardHeader icon={Search} title="Research further" />
      <CardBody className="space-y-3">
        <p className="text-xs text-fg-muted">These sources don't offer permitted automated access, so LeaseLens prepares the searches for you to open.</p>
        {visible.map(([group, items]) => (
          <div key={group}>
            <SectionLabel>{GROUP_LABEL[group]}</SectionLabel>
            <ul className="flex flex-wrap gap-1.5">
              {items.map((l) => (
                <li key={l.id}>
                  <a href={l.url} target="_blank" rel="noopener noreferrer" title={l.description} className="inline-flex h-7 items-center gap-1 rounded-full border border-border bg-surface px-2.5 text-xs text-fg hover:border-border-strong hover:bg-surface-2">
                    <Link2 className="size-3 text-fg-subtle" aria-hidden />
                    {l.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </CardBody>
    </Card>
  );
}

export function ListingGaps({ view }: { view: ResearchView }) {
  const missing = view.listing.missing.filter((m) => m !== "address");
  if (missing.length === 0) return null;
  return (
    <Card>
      <CardHeader icon={ClipboardList} title="Missing from the listing" />
      <CardBody>
        <p className="text-xs text-fg-muted">{missing.join(", ")}. These are added to your tour questions.</p>
      </CardBody>
    </Card>
  );
}

export function NoListingFacts() {
  return <EmptyState icon={FileText} title="Nothing to show yet" />;
}

export { ExternalLink };
