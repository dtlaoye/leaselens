import {
  DEFAULT_PREFERENCES,
  analyzeThemesKeyword,
  buildResearchLinks,
  deriveRedFlags,
  estimateCosts,
  evaluateRequirements,
  generateTourQuestions,
  manualListing,
  normalizeAddress,
} from "@leaselens/core";
import type { AnalyzeResponse, EvidenceItem, ExtractedListing, SavedProperty } from "@leaselens/core";
import clsx from "clsx";
import { Bookmark, Building2, FlaskConical, LayoutDashboard, MapPin, MessageSquareQuote, ScanSearch, Settings as SettingsIcon, WifiOff } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Badge, IconButton } from "./components/ui/primitives";
import { AreaTab } from "./features/AreaTab";
import { BuildingTab } from "./features/BuildingTab";
import { ListingSummary } from "./features/ListingSummary";
import { OverviewTab } from "./features/OverviewTab";
import { PageStateView } from "./features/PageStates";
import { ReviewsTab } from "./features/ReviewsTab";
import { SavedTab } from "./features/SavedTab";
import { SettingsPanel } from "./features/SettingsPanel";
import type { ResearchView, TabId } from "./features/view";
import { createHttpApi, isAbort } from "./lib/api";
import type { ResearchApi } from "./lib/api";
import { DEMO_REVIEW_EVIDENCE, createDemoApi, demoListing } from "./lib/demo";
import { buildingFacts } from "./lib/facts";
import { useStore } from "./lib/storage";
import { useActivePage } from "./lib/usePage";
import { listingKey, useResearch } from "./lib/useResearch";
import type { Async } from "./lib/useResearch";

const TABS: Array<{ id: TabId; label: string; icon: typeof LayoutDashboard }> = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "reviews", label: "Reviews", icon: MessageSquareQuote },
  { id: "building", label: "Building", icon: Building2 },
  { id: "area", label: "Area", icon: MapPin },
  { id: "saved", label: "Saved", icon: Bookmark },
];

function useTheme(theme: "system" | "light" | "dark" | undefined) {
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => document.documentElement.classList.toggle("dark", theme === "dark" || (theme !== "light" && mq.matches));
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [theme]);
}

function notesToEvidence(notes: string, demo: boolean): EvidenceItem[] {
  const parts = notes.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const items: EvidenceItem[] = parts.map((text, i) => ({ id: `note-${i + 1}`, source: "user", providerId: "user_notes", providerName: "Your notes", subject: "unknown", title: "", text: text.slice(0, 4000), date: null, url: null, analysisAllowed: true, aiAllowed: true }));
  if (demo) DEMO_REVIEW_EVIDENCE.forEach((text, i) => items.push({ id: `demo-${i + 1}`, source: "demo", providerId: "user_notes", providerName: "Demo reviews", subject: "building", title: "", text, date: new Date(Date.now() - (i + 1) * 30 * 86400_000).toISOString(), url: null, analysisAllowed: true, aiAllowed: true }));
  return items;
}

export function App() {
  const [settings, setSettings] = useStore("settings");
  const [prefsStored, setPrefs] = useStore("preferences");
  const [saved, setSaved] = useStore("saved");
  const [confirmations, setConfirmations] = useStore("confirmations");
  const [notesStore, setNotesStore] = useStore("notes");
  const prefs = prefsStored ?? DEFAULT_PREFERENCES;
  useTheme(settings?.theme);

  const { state: page, rescan, requestAccess } = useActivePage();
  const [manual, setManual] = useState<ExtractedListing | null>(null);
  const [tab, setTab] = useState<TabId>("overview");
  const [settingsOpen, setSettingsOpen] = useState<false | string>(false);
  const [commuteMinutes, setCommuteMinutes] = useState<number | null>(null);
  const [aiThemes, setAiThemes] = useState<Async<AnalyzeResponse>>({ status: "idle" });
  const mainRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const open = (e: Event) => setSettingsOpen((e as CustomEvent<string>).detail ?? "general");
    window.addEventListener("leaselens:open-settings", open);
    return () => window.removeEventListener("leaselens:open-settings", open);
  }, []);

  const demo = settings?.demoMode ?? false;
  const api: ResearchApi | null = useMemo(() => {
    if (!settings) return null;
    if (settings.demoMode) return createDemoApi();
    return settings.backendUrl ? createHttpApi(settings.backendUrl, settings.installId) : null;
  }, [settings?.demoMode, settings?.backendUrl, settings?.installId]); // eslint-disable-line react-hooks/exhaustive-deps

  // A page listing replaces a manual lookup when the user navigates to a new listing.
  const pageListing = page.status === "ready" ? page.listing : null;
  const lastPageUrl = useRef<string | null>(null);
  useEffect(() => {
    if (pageListing && pageListing.url !== lastPageUrl.current) {
      lastPageUrl.current = pageListing.url;
      setManual(null);
    }
  }, [pageListing]);
  const listing = manual ?? pageListing ?? (demo ? demoListing() : null);
  const key = listingKey(listing);

  // Reset per-listing UI state on listing change.
  useEffect(() => {
    setCommuteMinutes(null);
    setAiThemes({ status: "idle" });
    mainRef.current?.scrollTo({ top: 0 });
  }, [key]);

  const buildingKey = useMemo(() => (listing?.addressText ? normalizeAddress(listing.addressText, { unitHint: listing.unitHint }).buildingKey : null), [listing?.addressText, listing?.unitHint]); // eslint-disable-line react-hooks/exhaustive-deps
  const confirmedId = buildingKey && confirmations ? (confirmations[buildingKey] ?? null) : null;
  const r = useResearch(listing, settings ? api : null, confirmedId);

  const records = useMemo(() => (r.state.building.status === "ok" ? r.state.building.data.records : []), [r.state.building]);
  const notes = buildingKey && notesStore ? (notesStore[buildingKey] ?? "") : "";
  const themes = useMemo(() => analyzeThemesKeyword(notesToEvidence(notes, demo)), [notes, demo]);

  const view: ResearchView | null = useMemo(() => {
    if (!listing || !r.state.address || !settings) return null;
    const address = r.state.address;
    const selected = r.selected;
    const effectiveThemes = aiThemes.status === "ok" ? aiThemes.data.themes : themes;
    const facts = buildingFacts(selected, listing, records);
    const flags = deriveRedFlags({ listing, records, themes: effectiveThemes, officialName: selected?.officialName ?? null, altNames: selected?.altNames ?? [], unit: address.unit });
    const requirements = evaluateRequirements(prefs, { listing, facts, commuteMinutes, locationText: [listing.addressText, address.display].join(" ") });
    const questions = generateTourQuestions({ listing, flags, requirements, buildingName: selected?.officialName ?? null, unit: address.unit });
    const costs = listing.price !== null ? estimateCosts(listing, { needsParking: prefs.importance.parking !== "off", hasPet: prefs.pets !== "none", extraMonthly: null }) : null;
    const links = buildResearchLinks({
      buildingName: selected?.officialName ?? listing.advertisedBuildingName,
      streetLine: (selected && !selected.id.startsWith("address:") ? selected.addressLine : address.display).split(",")[0] ?? address.display,
      city: address.city ? address.city.charAt(0) + address.city.slice(1).toLowerCase() : r.match?.city ?? null,
      state: address.state ?? r.match?.state ?? null,
      zip: address.zip,
      managementCompany: listing.managementOrAgent,
      isChicago: (address.city ?? r.match?.city ?? "").toUpperCase() === "CHICAGO" || /^606/.test(address.zip ?? ""),
    });
    return {
      listing,
      address,
      state: r.state,
      match: r.match,
      matchNotes: r.matchNotes,
      offline: r.offline,
      selected,
      userConfirmed: r.userConfirmed,
      records,
      facts,
      flags,
      themes,
      aiThemes,
      requirements,
      questions,
      costs,
      links,
      prefs,
      settings,
      notes,
      demo: demo && !manual && !pageListing,
      api,
      isSaved: Boolean(saved?.some((s) => s.buildingKey === address.buildingKey && s.unit === address.unit && s.listing.url === listing.url)),
      commuteMinutes,
      actions: {
        confirm: (id) => buildingKey && void setConfirmations((c) => ({ ...c, [buildingKey]: id })),
        unconfirm: () =>
          buildingKey &&
          void setConfirmations((c) => {
            const next = { ...c };
            delete next[buildingKey];
            return next;
          }),
        save: () => undefined,
        retry: r.retry,
        setNotes: (text) => buildingKey && void setNotesStore((n) => ({ ...n, [buildingKey]: text })),
        runAiAnalysis: () => undefined,
        setCommuteMinutes,
        goTo: setTab,
      },
    };
  }, [listing, r, settings, records, themes, aiThemes, prefs, commuteMinutes, notes, demo, manual, pageListing, api, saved, buildingKey, setConfirmations, setNotesStore]);

  const toggleSave = useCallback(() => {
    if (!view) return;
    const { address, listing: l, selected, flags, records: recs, costs } = view;
    const id = `${address.buildingKey ?? address.display}|${address.unit ?? ""}|${l.url}`;
    void setSaved((list) => {
      if (list.some((s) => s.id === id)) return list.filter((s) => s.id !== id);
      const now = new Date().toISOString();
      const entry: SavedProperty = {
        id,
        savedAt: now,
        updatedAt: now,
        status: "interested",
        notes: "",
        listing: l,
        buildingName: selected && !selected.id.startsWith("address:") ? selected.displayName : l.advertisedBuildingName,
        addressLine: address.display,
        buildingKey: address.buildingKey,
        unit: address.unit,
        confidence: view.match?.confidence ?? null,
        userConfirmed: view.userConfirmed,
        googlePlaceId: selected?.googlePlaceId ?? null, // place IDs may be stored per Google terms
        location: selected?.location ?? view.match?.addressLocation ?? null,
        redFlagTitles: flags.map((f) => f.title),
        recordCounts: view.state.building.status === "ok" && view.state.building.data.cityAdapter ? { violations: recs.filter((x) => x.kind === "violation").length, openViolations: recs.filter((x) => x.kind === "violation" && /OPEN/i.test(x.status ?? "")).length, complaints: recs.filter((x) => x.kind === "complaint_311").length } : null,
        commuteMinutes: view.commuteMinutes,
        costs: { monthly: costs?.monthly ?? null, moveIn: costs?.moveIn ?? null },
        extraMonthlyCosts: null,
        demo: view.demo,
      };
      return [entry, ...list];
    });
  }, [view, setSaved]);

  const runAiAnalysis = useCallback(async () => {
    if (!api || !view) return;
    setAiThemes({ status: "loading" });
    try {
      const res = await api.analyze({ evidence: notesToEvidence(view.notes, view.demo), preferAi: true });
      setAiThemes(res.method === "ai" ? { status: "ok", data: res } : { status: "error", message: res.notes.at(-1)?.message ?? "AI analysis was not available; keyword themes are shown." });
    } catch (e) {
      if (!isAbort(e)) setAiThemes({ status: "error", message: e instanceof Error ? e.message : "AI analysis failed." });
    }
  }, [api, view]);

  if (!settings) return null;

  const health = r.state.health.status === "ok" ? r.state.health.data : null;
  const statusBadge = settings.demoMode ? (
    <Badge tone="demo" icon={FlaskConical}>Demo data</Badge>
  ) : !api ? (
    <Badge icon={WifiOff} title="No research server configured">Free mode</Badge>
  ) : r.offline && listing ? (
    <Badge tone="warning" icon={WifiOff} title="The research server could not be reached">Offline</Badge>
  ) : null;

  if (settingsOpen) {
    return (
      <main className="scrollbar-thin h-full overflow-y-auto">
        <SettingsPanel settings={settings} prefs={prefs} health={health} onSettings={(s) => void setSettings(s)} onPrefs={(p) => void setPrefs(p)} onClose={() => setSettingsOpen(false)} focus={settingsOpen} />
      </main>
    );
  }

  const fullView = view ? { ...view, actions: { ...view.actions, save: toggleSave, runAiAnalysis: () => void runAiAnalysis() } } : null;

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center justify-between gap-2 border-b border-border bg-surface px-3 py-2">
        <div className="flex items-center gap-2">
          <span className="flex size-7 items-center justify-center rounded-control bg-accent text-accent-fg">
            <ScanSearch className="size-4" aria-hidden />
          </span>
          <span className="text-sm font-semibold tracking-tight text-fg">LeaseLens</span>
          {statusBadge}
        </div>
        <IconButton label="Settings" icon={SettingsIcon} onClick={() => setSettingsOpen("general")} />
      </header>

      {settings.demoMode && <div className="bg-demo-soft px-3 py-1.5 text-2xs text-demo" role="note">Demo mode is on. Buildings, records and reviews shown for the demo listing are fabricated.</div>}

      {fullView && tab !== "saved" && (
        <ListingSummary listing={fullView.listing} address={fullView.address} onRescan={manual || fullView.demo ? undefined : rescan} onSave={toggleSave} saved={fullView.isSaved} demo={fullView.demo} />
      )}

      <nav aria-label="Sections" className="flex border-b border-border bg-surface px-1">
        {TABS.map((t) => {
          const disabled = !fullView && t.id !== "saved";
          return (
            <button
              key={t.id}
              type="button"
              aria-current={tab === t.id ? "page" : undefined}
              disabled={disabled}
              onClick={() => setTab(t.id)}
              className={clsx(
                "relative flex flex-1 flex-col items-center gap-0.5 py-2 text-2xs font-medium transition-colors disabled:opacity-40",
                tab === t.id ? "text-accent" : "text-fg-muted hover:text-fg",
              )}
            >
              <t.icon className="size-4" aria-hidden />
              {t.label}
              {t.id === "saved" && saved && saved.length > 0 && <span className="absolute top-1 right-[22%] min-w-3.5 rounded-full bg-accent px-1 text-[9px] leading-3.5 text-accent-fg">{saved.length}</span>}
              {tab === t.id && <span className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-accent" />}
            </button>
          );
        })}
      </nav>

      <main ref={mainRef} className="scrollbar-thin flex-1 overflow-y-auto">
        {tab === "saved" ? (
          <div className="p-3">
            <SavedTab
              saved={saved ?? []}
              prefs={prefs}
              onUpdate={(id, patch) => void setSaved((list) => list.map((s) => (s.id === id ? { ...s, ...patch, updatedAt: new Date().toISOString() } : s)))}
              onRemove={(id) => void setSaved((list) => list.filter((s) => s.id !== id))}
            />
          </div>
        ) : !fullView ? (
          <PageStateView page={page} onManual={(a, n) => { setManual(manualListing(a, n)); setTab("overview"); }} onRequestAccess={() => void requestAccess()} onRescan={() => void rescan()} />
        ) : (
          <div className="p-3" key={key ?? "none"}>
            {r.matchNotes.some((n) => n.providerId === "backend") && (
              <p className="mb-3 rounded-control bg-warning-soft px-3 py-2 text-xs text-warning" role="status">
                The research server is unreachable, so only listing details and research links are available. Check Settings.
              </p>
            )}
            {tab === "overview" && <OverviewTab view={fullView} />}
            {tab === "reviews" && <ReviewsTab view={fullView} />}
            {tab === "building" && <BuildingTab view={fullView} />}
            {tab === "area" && <AreaTab view={fullView} />}
            {manual && (
              <button type="button" className="mt-4 w-full text-center text-xs text-fg-muted underline-offset-2 hover:text-fg hover:underline" onClick={() => setManual(null)}>
                Clear manual lookup
              </button>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
