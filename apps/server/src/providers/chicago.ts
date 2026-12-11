import { categorizeRecord, titleCase } from "@leaselens/core";
import type { CandidateObservation, LatLng, NormalizedAddress, PublicRecord, SafetySummary } from "@leaselens/core";
import { fetchJson, soql } from "../lib/http";
import { POLICIES } from "./policies";
import type { ProviderContext } from "./policies";

/**
 * City of Chicago Data Portal (Socrata). Free, public data. Requires the City's disclaimer in the UI.
 * Dataset IDs verified against the live portal on 2026-12-11.
 */
const BASE = "https://data.cityofchicago.org/resource";
export const CHICAGO_DATASETS = {
  footprints: "syp8-uezg", // Building Footprints (last updated 2015)
  violations: "22u3-xenr",
  permits: "ydr8-5enu",
  sr311: "v6vf-nfxy",
  crimes: "ijzp-q8t2",
} as const;

const RECORDS_YEARS = 5;

/** 311 request types that describe building conditions (not street potholes, graffiti etc.). */
const BUILDING_311_TYPES = [
  "Building Violation",
  "Buildings - Plumbing Violation",
  "No Air Conditioning",
  "No Building Permit and Construction Violation",
  "No Water Complaint",
  "Rodent Baiting/Rat Complaint",
  "Sanitation Code Violation",
  "Water in Basement Complaint",
  "Vacant/Abandoned Building Complaint",
  "Check for Leak",
];

export function isChicago(city: string | null, state: string | null, zip: string | null): boolean {
  if (zip && /^606\d\d$/.test(zip)) return true;
  return (city ?? "").toUpperCase() === "CHICAGO" && (!state || state.toUpperCase() === "IL");
}

async function socrata<T>(ctx: ProviderContext, dataset: string, params: Record<string, string>, policyId: string): Promise<T[]> {
  const qs = new URLSearchParams(params).toString();
  const url = `${BASE}/${dataset}.json?${qs}`;
  const ttl = POLICIES[policyId]?.cacheTtlMs ?? 0;
  return ctx.cache.getOrLoad(`soc:${url}`, ttl, async () => {
    ctx.usage.reserve(policyId);
    try {
      return await fetchJson<T[]>(url, {
        provider: policyId,
        timeoutMs: 30_000, // the 311 dataset can be slow on a cold query
        headers: ctx.env.CHICAGO_APP_TOKEN ? { "X-App-Token": ctx.env.CHICAGO_APP_TOKEN } : {},
      });
    } catch (e) {
      ctx.usage.error(policyId);
      throw e;
    }
  });
}

function yearsAgo(n: number): string {
  const d = new Date();
  d.setFullYear(d.getFullYear() - n);
  return d.toISOString().slice(0, 10) + "T00:00:00";
}

/** House numbers to query for a building: the listing number, or every same-side number in a footprint range. */
export function houseNumbers(address: NormalizedAddress, range?: { from: number | null; to: number | null }): string[] {
  const n = Number(/^\d+/.exec(address.houseNumber ?? "")?.[0] ?? NaN);
  const from = range?.from ?? (Number.isFinite(n) ? n : null);
  const to = range?.to ?? Number(address.houseNumberTo ?? from);
  if (from === null || !Number.isFinite(from)) return [];
  const end = Number.isFinite(to) && to >= from ? Math.min(to, from + 60) : from;
  const out: string[] = [];
  for (let i = from; i <= end; i += 2) out.push(String(i));
  if (Number.isFinite(n) && !out.includes(String(n))) out.push(String(n));
  return out.slice(0, 31);
}

// ---------- Footprints (building identity) ----------

interface FootprintRow {
  bldg_id?: string;
  bldg_name1?: string;
  bldg_name2?: string;
  f_add1?: string;
  t_add1?: string;
  pre_dir1?: string;
  st_name1?: string;
  st_type1?: string;
  no_stories?: string;
  stories?: string;
  year_built?: string;
  no_of_unit?: string;
  bldg_sq_fo?: string;
  bldg_statu?: string;
  the_geom?: { type: string; coordinates: unknown };
}

function centroid(geom: FootprintRow["the_geom"]): LatLng | null {
  const pts: Array<[number, number]> = [];
  const walk = (c: unknown) => {
    if (Array.isArray(c) && typeof c[0] === "number" && typeof c[1] === "number") pts.push([c[0], c[1]]);
    else if (Array.isArray(c)) c.forEach(walk);
  };
  walk(geom?.coordinates);
  if (pts.length === 0) return null;
  const lng = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const lat = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  return { lat, lng };
}

const nonEmpty = (s: string | undefined) => (s && s.trim() && s.trim() !== "0" ? s.trim() : null);

function footprintToObservation(r: FootprintRow): CandidateObservation {
  const from = Number(r.f_add1 ?? NaN);
  const to = Number(r.t_add1 ?? NaN);
  const num = Number.isFinite(from) ? (Number.isFinite(to) && to > from ? `${from}-${to}` : String(from)) : "";
  const street = [num, r.pre_dir1, r.st_name1, r.st_type1].filter(Boolean).join(" ");
  const stories = nonEmpty(r.no_stories) ?? nonEmpty(r.stories);
  return {
    providerId: "chicago_footprints",
    source: "public_record",
    sourceName: "Chicago Building Footprints",
    externalId: r.bldg_id ?? null,
    name: nonEmpty(r.bldg_name1),
    altNames: [nonEmpty(r.bldg_name2)].filter((x): x is string => Boolean(x)),
    addressText: street ? `${street}, CHICAGO, IL` : null,
    rangeFrom: Number.isFinite(from) ? from : null,
    rangeTo: Number.isFinite(to) ? to : Number.isFinite(from) ? from : null,
    location: centroid(r.the_geom),
    types: [],
    attributes: {
      stories: stories ? Number(stories) : null,
      units: nonEmpty(r.no_of_unit) ? Number(r.no_of_unit) : null,
      yearBuilt: nonEmpty(r.year_built) ? Number(r.year_built) : null,
      status: r.bldg_statu ?? null,
    },
    url: "https://data.cityofchicago.org/d/syp8-uezg",
  };
}

export async function chicagoFootprints(ctx: ProviderContext, address: NormalizedAddress, location: LatLng | null): Promise<CandidateObservation[]> {
  const select = "bldg_id,bldg_name1,bldg_name2,f_add1,t_add1,pre_dir1,st_name1,st_type1,no_stories,stories,year_built,no_of_unit,bldg_statu,the_geom";
  const n = Number(/^\d+/.exec(address.houseNumber ?? "")?.[0] ?? NaN);
  let rows: FootprintRow[] = [];
  if (Number.isFinite(n) && address.streetName) {
    const where = [
      `st_name1=${soql(address.streetName)}`,
      address.preDirectional ? `pre_dir1=${soql(address.preDirectional)}` : null,
      `f_add1<=${n}`,
      `t_add1>=${n}`,
    ]
      .filter(Boolean)
      .join(" AND ");
    rows = await socrata<FootprintRow>(ctx, CHICAGO_DATASETS.footprints, { $select: select, $where: where, $limit: "5" }, "chicago_footprints");
  }
  if (rows.length === 0 && location) {
    // Multi-address or corner buildings: the footprint polygon that contains the geocoded point.
    rows = await socrata<FootprintRow>(
      ctx,
      CHICAGO_DATASETS.footprints,
      { $select: select, $where: `intersects(the_geom, 'POINT (${location.lng.toFixed(6)} ${location.lat.toFixed(6)})')`, $limit: "3" },
      "chicago_footprints",
    );
  }
  return rows.filter((r) => (r.bldg_statu ?? "ACTIVE").toUpperCase() !== "DEMOLISHED").map(footprintToObservation);
}

// ---------- Violations, permits, 311 ----------

interface ViolationRow {
  id: string;
  violation_date?: string;
  violation_code?: string;
  violation_status?: string;
  violation_description?: string;
  violation_inspector_comments?: string;
  department_bureau?: string;
  address?: string;
  property_group?: string;
}

interface PermitRow {
  id: string;
  permit_?: string;
  permit_type?: string;
  permit_status?: string;
  issue_date?: string;
  work_description?: string;
  reported_cost?: string;
  street_number?: string;
  street_direction?: string;
  street_name?: string;
}

interface SrRow {
  sr_number: string;
  sr_type?: string;
  status?: string;
  created_date?: string;
  street_address?: string;
}

function streetWhere(address: NormalizedAddress, numbers: string[], nameField = "street_name", name = address.streetName ?? ""): string {
  return [
    `street_number in (${numbers.map(soql).join(",")})`,
    address.preDirectional ? `street_direction=${soql(address.preDirectional)}` : null,
    `${nameField}=${soql(name)}`,
  ]
    .filter(Boolean)
    .join(" AND ");
}

export interface ChicagoRecordsResult {
  records: PublicRecord[];
  searchedAddresses: string[];
  window: { from: string; to: string };
}

export async function chicagoRecords(ctx: ProviderContext, address: NormalizedAddress, range: { from: number | null; to: number | null }): Promise<ChicagoRecordsResult> {
  const numbers = houseNumbers(address, range);
  const since = yearsAgo(RECORDS_YEARS);
  if (numbers.length === 0 || !address.streetName) return { records: [], searchedAddresses: [], window: { from: since, to: new Date().toISOString() } };

  const vWhere = `${streetWhere(address, numbers)} AND violation_date > ${soql(since)}`;
  const permitStreet = address.streetSuffix ? `${address.streetName} ${address.streetSuffix}` : address.streetName;
  const pWhere = `${streetWhere(address, numbers, "street_name", permitStreet)} AND issue_date > ${soql(since)}`;
  const sWhere = `${streetWhere(address, numbers)} AND created_date > ${soql(yearsAgo(3))} AND sr_type in (${BUILDING_311_TYPES.map(soql).join(",")})`;

  const [violations, permits, sr] = await Promise.all([
    socrata<ViolationRow>(ctx, CHICAGO_DATASETS.violations, {
      $select: "id,violation_date,violation_code,violation_status,violation_description,violation_inspector_comments,department_bureau,address,property_group",
      $where: vWhere,
      $order: "violation_date DESC",
      $limit: "300",
    }, "chicago_violations"),
    socrata<PermitRow>(ctx, CHICAGO_DATASETS.permits, {
      $select: "id,permit_,permit_type,permit_status,issue_date,work_description,reported_cost,street_number,street_direction,street_name",
      $where: pWhere,
      $order: "issue_date DESC",
      $limit: "100",
    }, "chicago_permits"),
    socrata<SrRow>(ctx, CHICAGO_DATASETS.sr311, {
      $select: "sr_number,sr_type,status,created_date,street_address",
      $where: sWhere,
      $order: "created_date DESC",
      $limit: "100",
    }, "chicago_311"),
  ]);

  // Buildings with several street addresses share a property_group: pull the rest of its violations.
  const groups = [...new Set(violations.map((v) => v.property_group).filter((g): g is string => Boolean(g)))].slice(0, 3);
  let extra: ViolationRow[] = [];
  if (groups.length > 0) {
    extra = await socrata<ViolationRow>(ctx, CHICAGO_DATASETS.violations, {
      $select: "id,violation_date,violation_code,violation_status,violation_description,violation_inspector_comments,department_bureau,address,property_group",
      $where: `property_group in (${groups.map(soql).join(",")}) AND violation_date > ${soql(since)}`,
      $order: "violation_date DESC",
      $limit: "300",
    }, "chicago_violations");
  }
  const allViolations = [...new Map([...violations, ...extra].map((v) => [v.id, v])).values()];

  const records: PublicRecord[] = [
    ...allViolations.map((v): PublicRecord => ({
      id: `chi-v-${v.id}`,
      kind: "violation",
      category: categorizeRecord(`${v.violation_description ?? ""} ${v.violation_inspector_comments ?? ""}`, v.department_bureau ?? null),
      title: titleCase(v.violation_description ?? v.violation_code ?? "Violation"),
      detail: v.violation_inspector_comments ? v.violation_inspector_comments.slice(0, 400) : null,
      status: v.violation_status ?? null,
      date: v.violation_date ?? null,
      address: v.address ?? null,
      url: "https://webapps1.chicago.gov/buildingrecords/home",
      cost: null,
    })),
    ...permits.map((p): PublicRecord => ({
      id: `chi-p-${p.id}`,
      kind: "permit",
      category: categorizeRecord(p.work_description ?? "", null),
      title: titleCase((p.permit_type ?? "Permit").replace(/^PERMIT\s*[-–]\s*/i, "")),
      detail: p.work_description ? p.work_description.slice(0, 400) : null,
      status: p.permit_status ?? null,
      date: p.issue_date ?? null,
      address: [p.street_number, p.street_direction, p.street_name].filter(Boolean).join(" ") || null,
      url: "https://webapps1.chicago.gov/buildingrecords/home",
      cost: p.reported_cost ? Number(p.reported_cost) : null,
    })),
    ...sr.map((s): PublicRecord => ({
      id: `chi-311-${s.sr_number}`,
      kind: "complaint_311",
      category: categorizeRecord(s.sr_type ?? "", null),
      title: s.sr_type ?? "311 request",
      detail: null,
      status: s.status ?? null,
      date: s.created_date ?? null,
      address: s.street_address ?? null,
      url: "https://311.chicago.gov/",
      cost: null,
    })),
  ];

  const searched = numbers.map((n) => [n, address.preDirectional, titleCase(address.streetName ?? ""), address.streetSuffix ? titleCase(address.streetSuffix) : null].filter(Boolean).join(" "));
  return { records, searchedAddresses: searched, window: { from: since, to: new Date().toISOString() } };
}

// ---------- Public safety (no scores, raw counts with boundaries and dates) ----------

export async function chicagoSafety(ctx: ProviderContext, location: LatLng, radiusMeters = 500): Promise<SafetySummary> {
  // Published crime data lags roughly a week; use a 90-day window ending 7 days ago.
  const to = new Date(Date.now() - 7 * 86400_000);
  const from = new Date(to.getTime() - 90 * 86400_000);
  const iso = (d: Date) => d.toISOString().slice(0, 10) + "T00:00:00";
  const rows = await socrata<{ primary_type: string; n: string }>(ctx, CHICAGO_DATASETS.crimes, {
    $select: "primary_type, count(*) as n",
    $where: `within_circle(location, ${location.lat.toFixed(6)}, ${location.lng.toFixed(6)}, ${radiusMeters}) AND date between ${soql(iso(from))} and ${soql(iso(to))}`,
    $group: "primary_type",
    $order: "n DESC",
    $limit: "40",
  }, "chicago_crimes");
  const stats = rows.map((r) => ({ category: titleCase(r.primary_type), count: Number(r.n) }));
  return {
    providerName: "Chicago Police Department, via City of Chicago Data Portal",
    boundary: `Within ${radiusMeters} m of the building`,
    from: from.toISOString().slice(0, 10),
    to: to.toISOString().slice(0, 10),
    dataUpdatedAt: null,
    total: stats.reduce((s, x) => s + x.count, 0),
    stats,
    context:
      "Reported incidents only, shown at block level. Counts depend on population, foot traffic and reporting rates, so they are not a measure of personal risk. Compare with other areas you are considering rather than reading the numbers alone.",
    url: "https://data.cityofchicago.org/d/ijzp-q8t2",
  };
}
