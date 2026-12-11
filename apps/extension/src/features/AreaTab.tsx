import { mapsDirectionsUrl } from "@leaselens/core";
import type { NearbyPlace, PlaceCategory } from "@leaselens/core";
import { Bus, Coffee, Dumbbell, Footprints, HeartPulse, MapPin, Pill, Route, ShieldAlert, ShoppingBasket, Trees, Utensils } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Card, CardBody, CardHeader, Disclosure, EmptyState, ExternalLink, SkeletonCard, formatDate, inputClass } from "../components/ui/primitives";
import type { ResearchView } from "./view";

const CATEGORY: Record<PlaceCategory, { label: string; icon: typeof Bus }> = {
  transit: { label: "Transit", icon: Bus },
  grocery: { label: "Groceries", icon: ShoppingBasket },
  pharmacy: { label: "Pharmacy", icon: Pill },
  park: { label: "Parks", icon: Trees },
  gym: { label: "Gyms", icon: Dumbbell },
  cafe: { label: "Cafes", icon: Coffee },
  restaurant: { label: "Restaurants", icon: Utensils },
  hospital: { label: "Hospitals", icon: HeartPulse },
};
const ORDER: PlaceCategory[] = ["transit", "grocery", "pharmacy", "park", "gym", "cafe", "restaurant", "hospital"];

function distance(p: NearbyPlace) {
  return p.distanceMeters < 1000 ? `${p.distanceMeters} m` : `${(p.distanceMeters / 1000).toFixed(1)} km`;
}

function CommuteCard({ view }: { view: ResearchView }) {
  const origin = view.selected?.location ?? view.match?.addressLocation ?? null;
  const [dest, setDest] = useState(view.prefs.commuteDestination ?? "");
  const [result, setResult] = useState<{ minutes: number | null; note: string | null; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  if (!origin) return null;
  const mode = view.prefs.commuteMode;
  return (
    <Card>
      <CardHeader icon={Route} title="Commute" />
      <CardBody className="space-y-2">
        <form
          className="flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!dest.trim()) return;
            const url = mapsDirectionsUrl(origin, dest.trim(), mode);
            if (!view.api) {
              setResult({ minutes: null, note: "Open in Google Maps for travel time.", url });
              return;
            }
            setBusy(true);
            try {
              const r = await view.api.commute({ origin, destination: dest.trim(), mode });
              setResult({ minutes: r.durationMinutes, note: r.note, url: r.mapsUrl });
              view.actions.setCommuteMinutes(r.durationMinutes);
            } catch {
              setResult({ minutes: null, note: "Travel time unavailable. Open in Google Maps instead.", url });
            } finally {
              setBusy(false);
            }
          }}
        >
          <label htmlFor="commute-dest" className="sr-only">Destination</label>
          <input id="commute-dest" className={inputClass} placeholder="Work or school address" value={dest} onChange={(e) => setDest(e.target.value)} />
          <Button type="submit" size="md" variant="primary" disabled={busy || !dest.trim()}>
            {busy ? "…" : "Go"}
          </Button>
        </form>
        <p className="text-2xs text-fg-subtle">Mode: {mode}. Change it in your requirements.</p>
        {result && (
          <div className="rounded-control bg-surface-2 p-2.5 text-xs">
            {result.minutes !== null ? <p className="text-base font-semibold text-fg">{result.minutes} min</p> : null}
            {result.note && <p className="text-fg-muted">{result.note}</p>}
            <ExternalLink href={result.url} className="mt-1 text-xs">Directions in Google Maps</ExternalLink>
            {result.minutes !== null && <p className="mt-1 text-2xs text-fg-subtle">Travel time from Google Maps.</p>}
          </div>
        )}
      </CardBody>
    </Card>
  );
}

export function AreaTab({ view }: { view: ResearchView }) {
  const n = view.state.neighborhood;
  return (
    <div className="space-y-3">
      <CommuteCard view={view} />
      {n.status === "loading" && <SkeletonCard lines={5} />}
      {n.status === "error" && <Card><EmptyState icon={MapPin} title="Nearby places could not be loaded" tone="warning" action={<Button size="sm" onClick={view.actions.retry}>Try again</Button>}>{n.message}</EmptyState></Card>}
      {n.status === "idle" && <Card><EmptyState icon={MapPin} title="Neighborhood details need a verified location">{view.offline ? "Connect the research server in Settings." : "Confirm the building to load nearby places."}</EmptyState></Card>}
      {n.status === "ok" && (
        <>
          <Card>
            <CardHeader icon={Footprints} title="Nearby essentials" meta={view.demo ? <Badge tone="demo">Demo data</Badge> : undefined} />
            <CardBody>
              {n.data.places.length === 0 ? (
                <p className="text-xs text-fg-muted">{n.data.notes.find((x) => x.providerId === "osm" || x.providerId === "google_places")?.message ?? "No nearby places found."}</p>
              ) : (
                <div className="space-y-3">
                  {ORDER.map((cat) => {
                    const items = n.data.places.filter((p) => p.category === cat);
                    if (items.length === 0) return null;
                    const C = CATEGORY[cat];
                    return (
                      <div key={cat}>
                        <p className="mb-1 flex items-center gap-1.5 text-xs font-medium text-fg">
                          <C.icon className="size-3.5 text-fg-subtle" aria-hidden />
                          {C.label}
                          {n.data.counts[cat] ? <span className="text-2xs font-normal text-fg-subtle">{n.data.counts[cat]} within {n.data.radiusMeters / 1000} km</span> : null}
                        </p>
                        <ul className="space-y-0.5">
                          {items.map((p) => (
                            <li key={`${p.name}-${p.distanceMeters}`} className="flex justify-between gap-2 text-xs">
                              <span className="truncate text-fg-muted">{p.name}{p.detail ? <span className="text-fg-subtle"> · {p.detail}</span> : null}</span>
                              <span className="shrink-0 text-fg-subtle">{distance(p)} · {p.walkMinutes} min walk</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    );
                  })}
                  <p className="text-2xs text-fg-subtle">Walking times are estimates from straight-line distance. {n.data.attributions.map((a) => a.notice).filter(Boolean).join(" · ")}</p>
                </div>
              )}
            </CardBody>
          </Card>

          {n.data.safety && (
            <Card>
              <CardHeader icon={ShieldAlert} title="Reported incidents nearby" meta={view.demo ? <Badge tone="demo">Demo data</Badge> : undefined} />
              <CardBody className="space-y-2">
                <p className="text-xs text-fg-muted">
                  {n.data.safety.total} reported incidents {n.data.safety.boundary.toLowerCase()}, {formatDate(n.data.safety.from)} to {formatDate(n.data.safety.to)}.
                </p>
                <ul className="space-y-0.5">
                  {n.data.safety.stats.slice(0, 6).map((s) => (
                    <li key={s.category} className="flex justify-between text-xs">
                      <span className="text-fg-muted">{s.category}</span>
                      <span className="text-fg">{s.count}</span>
                    </li>
                  ))}
                </ul>
                <Disclosure summary="How to read this">
                  <p className="text-2xs text-fg-subtle">{n.data.safety.context}</p>
                </Disclosure>
                <p className="text-2xs text-fg-subtle">
                  Source: {n.data.safety.providerName}. <ExternalLink href={n.data.safety.url} className="text-2xs">Dataset</ExternalLink>
                </p>
              </CardBody>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
