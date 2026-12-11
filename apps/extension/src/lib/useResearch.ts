import { normalizeAddress, resolveBuilding } from "@leaselens/core";
import type {
  BuildingCandidate,
  BuildingProfile,
  ExtractedListing,
  HealthResponse,
  MatchResult,
  NeighborhoodResponse,
  NormalizedAddress,
  ProviderNote,
  ReviewsResponse,
} from "@leaselens/core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, isAbort } from "./api";
import type { ResearchApi } from "./api";

export type Async<T> =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ok"; data: T }
  | { status: "error"; message: string; retryAfterSeconds?: number };

export interface ResearchState {
  key: string | null;
  address: NormalizedAddress | null;
  health: Async<HealthResponse>;
  match: Async<{ match: MatchResult; notes: ProviderNote[]; offline: boolean }>;
  building: Async<BuildingProfile>;
  reviews: Async<ReviewsResponse>;
  neighborhood: Async<NeighborhoodResponse>;
}

const EMPTY: ResearchState = {
  key: null,
  address: null,
  health: { status: "idle" },
  match: { status: "idle" },
  building: { status: "idle" },
  reviews: { status: "idle" },
  neighborhood: { status: "idle" },
};

function errorOf(e: unknown): { status: "error"; message: string; retryAfterSeconds?: number } {
  if (e instanceof ApiError) return { status: "error", message: e.message, retryAfterSeconds: e.retryAfterSeconds };
  return { status: "error", message: "Something went wrong." };
}

export function listingKey(l: ExtractedListing | null): string | null {
  if (!l?.addressText) return null;
  return `${l.url}|${l.addressText}|${l.unitHint ?? ""}`;
}

/**
 * Orchestrates research for one listing with progressive loading:
 * resolve building -> (records, neighborhood, reviews) in parallel.
 * Switching listings aborts everything in flight and clears state, so nothing stale is rendered.
 * Reviews are fetched only for a building that is high-confidence or confirmed by the user.
 */
export function useResearch(listing: ExtractedListing | null, api: ResearchApi | null, confirmedId: string | null) {
  const [state, setState] = useState<ResearchState>(EMPTY);
  const [retryTick, setRetryTick] = useState(0);
  const key = listingKey(listing);
  const controller = useRef<AbortController | null>(null);
  const currentKey = useRef<string | null>(null);

  // Stage 1: health + resolve
  useEffect(() => {
    controller.current?.abort();
    currentKey.current = key;
    if (!listing || !key) {
      setState(EMPTY);
      return;
    }
    const ctrl = new AbortController();
    controller.current = ctrl;
    const address = normalizeAddress(listing.addressText ?? "", { unitHint: listing.unitHint });
    setState({ ...EMPTY, key, address, match: { status: "loading" }, health: api ? { status: "loading" } : { status: "idle" } });
    const live = () => !ctrl.signal.aborted && currentKey.current === key;

    if (!api) {
      const match = resolveBuilding({ listingAddress: address, advertisedName: listing.advertisedBuildingName, listingLocation: listing.geo, geocoded: null, observations: [] });
      setState((s) => ({ ...s, match: { status: "ok", data: { match, notes: [], offline: true } } }));
      return () => ctrl.abort();
    }

    void api.health(ctrl.signal).then(
      (h) => live() && setState((s) => ({ ...s, health: { status: "ok", data: h } })),
      (e) => live() && !isAbort(e) && setState((s) => ({ ...s, health: errorOf(e) })),
    );
    api
      .resolve(
        { address: listing.addressText ?? "", unit: address.unit, advertisedName: listing.advertisedBuildingName, listingLocation: listing.geo },
        ctrl.signal,
      )
      .then(
        (r) => live() && setState((s) => ({ ...s, match: { status: "ok", data: { ...r, offline: false } } })),
        (e) => {
          if (!live() || isAbort(e)) return;
          // Fall back to address-only research so the panel stays useful offline.
          const match = resolveBuilding({ listingAddress: address, advertisedName: listing.advertisedBuildingName, listingLocation: listing.geo, geocoded: null, observations: [] });
          setState((s) => ({ ...s, match: { status: "ok", data: { match, notes: [{ providerId: "backend", status: "error", message: errorOf(e).message }], offline: true } } }));
        },
      );
    return () => ctrl.abort();
    // listing identity is captured by key
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, api, retryTick]);

  const match = state.match.status === "ok" ? state.match.data : null;
  const selected: BuildingCandidate | null = useMemo(() => {
    if (!match) return null;
    if (match.offline) return match.match.candidates.find((c) => c.id.startsWith("address:")) ?? null;
    const byConfirm = confirmedId ? match.match.candidates.find((c) => c.id === confirmedId) : null;
    if (byConfirm) return byConfirm;
    if (match.match.requiresConfirmation) return null;
    return match.match.candidates.find((c) => c.id === match.match.bestId) ?? null;
  }, [match, confirmedId]);
  const userConfirmed = Boolean(selected && confirmedId === selected.id);

  // Stage 2: records, neighborhood, reviews for the selected building
  useEffect(() => {
    if (!api || !selected || !match || match.offline || !state.key) return;
    const ctrl = controller.current;
    if (!ctrl) return;
    const k = state.key;
    const live = () => !ctrl.signal.aborted && currentKey.current === k;
    const addr = normalizeAddress(selected.addressLine);
    const footprint = selected.observations.find((o) => o.providerId === "chicago_footprints");
    const location = selected.location ?? match.match.addressLocation;

    setState((s) => ({
      ...s,
      building: { status: "loading" },
      neighborhood: location ? { status: "loading" } : { status: "idle" },
      reviews: selected.googlePlaceId && (selected.confidence === "high" || userConfirmed) ? { status: "loading" } : { status: "idle" },
    }));

    api
      .building(
        {
          addressLine: addr.streetLine ? addr.display.split(",")[0]! : selected.addressLine,
          city: addr.city ?? match.match.city,
          state: addr.state ?? match.match.state,
          zip: addr.zip ?? state.address?.zip ?? null,
          location,
          chicagoBuildingId: selected.chicagoBuildingId,
          rangeFrom: footprint?.rangeFrom ?? null,
          rangeTo: footprint?.rangeTo ?? null,
        },
        ctrl.signal,
      )
      .then(
        (d) => live() && setState((s) => ({ ...s, building: { status: "ok", data: d } })),
        (e) => live() && !isAbort(e) && setState((s) => ({ ...s, building: errorOf(e) })),
      );

    if (location) {
      api.neighborhood({ location, city: match.match.city, state: match.match.state }, ctrl.signal).then(
        (d) => live() && setState((s) => ({ ...s, neighborhood: { status: "ok", data: d } })),
        (e) => live() && !isAbort(e) && setState((s) => ({ ...s, neighborhood: errorOf(e) })),
      );
    }

    if (selected.googlePlaceId && (selected.confidence === "high" || userConfirmed)) {
      api.reviews({ googlePlaceId: selected.googlePlaceId, buildingName: selected.displayName }, ctrl.signal).then(
        (d) => live() && setState((s) => ({ ...s, reviews: { status: "ok", data: d } })),
        (e) => live() && !isAbort(e) && setState((s) => ({ ...s, reviews: errorOf(e) })),
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, selected?.id, match?.match.bestId, state.key, userConfirmed]);

  const retry = useCallback(() => setRetryTick((t) => t + 1), []);

  return { state, match: match?.match ?? null, matchNotes: match?.notes ?? [], offline: match?.offline ?? !api, selected, userConfirmed, retry };
}
