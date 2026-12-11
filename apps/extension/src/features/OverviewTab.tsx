import { Gauge, Star } from "lucide-react";
import { Badge, Card, CardBody, CardHeader, Stars } from "../components/ui/primitives";
import { BuildingIdentity } from "./BuildingIdentity";
import { CostCard, ListingGaps, RedFlagList, RequirementsCard, ResearchLinksCard, TourQuestionsCard } from "./Findings";
import type { ResearchView } from "./view";

function KeyNumbers({ view }: { view: ResearchView }) {
  const { state, records } = view;
  const violations = records.filter((r) => r.kind === "violation");
  const open = violations.filter((r) => /OPEN/i.test(r.status ?? "")).length;
  const complaints = records.filter((r) => r.kind === "complaint_311").length;
  const google = state.reviews.status === "ok" ? state.reviews.data.sources[0] : null;
  const showRecords = state.building.status === "ok" && state.building.data.cityAdapter;
  if (!showRecords && !google) return null;
  return (
    <Card>
      <CardHeader icon={Gauge} title="At a glance" />
      <CardBody>
        <dl className="grid grid-cols-3 gap-2">
          {showRecords && (
            <>
              <div className="rounded-control bg-surface-2 px-2.5 py-2">
                <dt className="text-2xs text-fg-subtle">Violations (5 yr)</dt>
                <dd className="text-base font-semibold text-fg">{violations.length}</dd>
              </div>
              <div className="rounded-control bg-surface-2 px-2.5 py-2">
                <dt className="text-2xs text-fg-subtle">Still open</dt>
                <dd className={open > 0 ? "text-base font-semibold text-warning" : "text-base font-semibold text-fg"}>{open}</dd>
              </div>
              <div className="rounded-control bg-surface-2 px-2.5 py-2">
                <dt className="text-2xs text-fg-subtle">311 complaints (3 yr)</dt>
                <dd className="text-base font-semibold text-fg">{complaints}</dd>
              </div>
            </>
          )}
        </dl>
        {google && google.rating !== null && (
          <button type="button" onClick={() => view.actions.goTo("reviews")} className="mt-2 flex w-full items-center justify-between rounded-control bg-surface-2 px-2.5 py-2 text-left hover:bg-surface-3">
            <span className="flex items-center gap-2">
              <Star className="size-4 text-warning" aria-hidden />
              <span className="text-xs text-fg">
                <span className="font-semibold">{google.rating.toFixed(1)}</span> on {google.providerName}
              </span>
              <Stars rating={google.rating} scale={google.ratingScale} />
            </span>
            <Badge>{google.ratingCount ?? 0} ratings</Badge>
          </button>
        )}
      </CardBody>
    </Card>
  );
}

export function OverviewTab({ view }: { view: ResearchView }) {
  const recordsLoading = view.state.building.status === "loading";
  return (
    <div className="space-y-3">
      <BuildingIdentity view={view} />
      <KeyNumbers view={view} />
      <RedFlagList flags={view.flags} limit={3} hasRecords={view.records.length > 0} recordsLoading={recordsLoading} onMore={() => view.actions.goTo("building")} />
      <RequirementsCard results={view.requirements} onEdit={() => window.dispatchEvent(new CustomEvent("leaselens:open-settings", { detail: "preferences" }))} />
      <CostCard view={view} />
      <TourQuestionsCard view={view} />
      <ListingGaps view={view} />
      <ResearchLinksCard links={view.links} compact />
    </div>
  );
}
