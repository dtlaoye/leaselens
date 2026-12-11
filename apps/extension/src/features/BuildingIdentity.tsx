import type { BuildingCandidate, Confidence, MatchEvidence } from "@leaselens/core";
import clsx from "clsx";
import { AlertTriangle, BadgeCheck, Building, CircleHelp, Minus, Plus, ShieldCheck, Undo2 } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, Disclosure, SkeletonCard } from "../components/ui/primitives";
import type { Tone } from "../components/ui/primitives";
import type { ResearchView } from "./view";

export const CONFIDENCE: Record<Confidence, { label: string; tone: Tone; icon: typeof ShieldCheck; help: string }> = {
  high: { label: "High confidence", tone: "success", icon: ShieldCheck, help: "Address and building identity are corroborated by independent sources." },
  medium: { label: "Likely match", tone: "info", icon: BadgeCheck, help: "Address matches, but supporting evidence is incomplete." },
  low: { label: "Needs your confirmation", tone: "warning", icon: CircleHelp, help: "The match is ambiguous. Choose the correct building below." },
};

function EvidenceList({ evidence }: { evidence: MatchEvidence[] }) {
  return (
    <ul className="space-y-1">
      {evidence.map((e, i) => (
        <li key={i} className="flex items-start gap-1.5 text-xs">
          {e.weight > 0 ? (
            <Plus className="mt-0.5 size-3 shrink-0 text-success" aria-label="Supports" />
          ) : e.weight < 0 ? (
            <Minus className="mt-0.5 size-3 shrink-0 text-danger" aria-label="Contradicts" />
          ) : (
            <span className="mt-0.5 size-3 shrink-0" aria-hidden />
          )}
          <span className="text-fg-muted">{e.label}</span>
        </li>
      ))}
    </ul>
  );
}

function CandidateOption({ c, selected, onChoose }: { c: BuildingCandidate; selected: boolean; onChoose: () => void }) {
  const conf = CONFIDENCE[c.confidence];
  const addressOnly = c.id.startsWith("address:");
  return (
    <li className={clsx("rounded-control border p-2.5", selected ? "border-accent bg-accent-soft" : "border-border bg-surface")}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[13px] font-medium text-fg">{addressOnly ? "Research by street address only" : c.displayName}</p>
          <p className="truncate text-2xs text-fg-subtle">{c.addressLine}</p>
        </div>
        <Button size="sm" variant={selected ? "primary" : "secondary"} onClick={onChoose} aria-pressed={selected}>
          {selected ? "Selected" : "This one"}
        </Button>
      </div>
      {c.nonResidentialReason && (
        <p className="mt-1.5 flex items-center gap-1 text-2xs text-warning">
          <AlertTriangle className="size-3" aria-hidden />
          {c.nonResidentialReason}
        </p>
      )}
      <Disclosure summary={<span>Evidence · {conf.label.toLowerCase()}</span>} className="mt-1.5">
        <EvidenceList evidence={c.evidence} />
      </Disclosure>
    </li>
  );
}

export function BuildingIdentity({ view }: { view: ResearchView }) {
  const { match, selected, userConfirmed, state, offline } = view;
  if (state.match.status === "loading" || !match) return <SkeletonCard lines={2} />;

  const shown = selected ?? match.candidates.find((c) => c.id === match.bestId) ?? null;
  const conf = userConfirmed || offline ? null : CONFIDENCE[match.confidence];
  const addressOnly = shown?.id.startsWith("address:") ?? true;
  const alternatives = match.candidates.filter((c) => c.score > 0).slice(0, 4);

  return (
    <Card>
      <CardHeader
        icon={Building}
        title={selected && !addressOnly ? selected.displayName : addressOnly && selected ? "Building not named" : "Which building is this?"}
        action={
          userConfirmed ? (
            <Badge tone="success" icon={BadgeCheck}>Confirmed by you</Badge>
          ) : conf ? (
            <Badge tone={conf.tone} icon={conf.icon} title={conf.help}>{conf.label}</Badge>
          ) : offline ? (
            <Badge title="Building identity is checked by the research server">Not checked</Badge>
          ) : null
        }
      />
      <CardBody className="space-y-2.5">
        {selected ? (
          <>
            <p className="text-xs text-fg-muted">
              {addressOnly
                ? "No building name could be verified. LeaseLens is researching the street address, which still covers public records."
                : selected.altNames.length > 0
                  ? `Also known as ${selected.altNames.join(", ")}.`
                  : selected.addressLine}
            </p>
            {!userConfirmed && <p className="text-xs text-fg-subtle">{offline ? "Free mode: the building name, public records and ratings are checked when a research server is connected in Settings." : match.reason}</p>}
            <Disclosure summary="Why LeaseLens thinks so">
              <EvidenceList evidence={selected.evidence} />
            </Disclosure>
            {!offline && (
              <div className="flex flex-wrap gap-2 pt-0.5">
                {!userConfirmed && !addressOnly && (
                  <Button size="sm" variant="secondary" icon={BadgeCheck} onClick={() => view.actions.confirm(selected.id)}>
                    Confirm building
                  </Button>
                )}
                {userConfirmed && (
                  <Button size="sm" variant="ghost" icon={Undo2} onClick={view.actions.unconfirm}>
                    Undo confirmation
                  </Button>
                )}
                {alternatives.length > 1 && (
                  <Disclosure summary="Not right? See other matches">
                    <ul className="space-y-2">
                      {alternatives.map((c) => (
                        <CandidateOption key={c.id} c={c} selected={c.id === selected.id} onChoose={() => view.actions.confirm(c.id)} />
                      ))}
                    </ul>
                  </Disclosure>
                )}
              </div>
            )}
            {selected.confidence !== "high" && !userConfirmed && selected.googlePlaceId && (
              <p className="text-2xs text-fg-subtle">Ratings and reviews load after you confirm the building, so they are never attached to the wrong property.</p>
            )}
          </>
        ) : (
          <>
            <p className="text-xs text-fg-muted">{match.reason}</p>
            <ul className="space-y-2">
              {alternatives.map((c) => (
                <CandidateOption key={c.id} c={c} selected={false} onChoose={() => view.actions.confirm(c.id)} />
              ))}
            </ul>
          </>
        )}
      </CardBody>
    </Card>
  );
}
