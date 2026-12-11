import { PageSnapshot, classifyUrl, collectPageSnapshot, extractListing, hintsFor } from "@leaselens/core";
import type { ExtractedListing, ListingSite } from "@leaselens/core";
import { useCallback, useEffect, useRef, useState } from "react";

export type PageState =
  | { status: "loading" }
  | { status: "no_access"; tabId: number | null }
  | { status: "restricted"; url: string }
  | { status: "not_listing"; url: string; site: ListingSite; label: string }
  | { status: "scanning"; url: string; site: ListingSite; label: string }
  | { status: "ready"; url: string; site: ListingSite; label: string; listing: ExtractedListing }
  | { status: "no_address"; url: string; site: ListingSite; label: string; listing: ExtractedListing }
  | { status: "error"; url: string; label: string; message: string; needsPermission: boolean };

const SCAN_RETRIES = 3;
const RETRY_DELAY_MS = 1200;
const NAV_DEBOUNCE_MS = 450;

function isRestricted(url: string): boolean {
  return !/^https?:\/\//.test(url) || /^https:\/\/chromewebstore\.google\.com|^https:\/\/chrome\.google\.com\/webstore/.test(url);
}

/**
 * Optional `?tab=<id>` pins the panel to one tab. Used by the Playwright end-to-end tests, which
 * open the panel page in its own tab because automated browsers cannot open the real side panel.
 */
const PINNED_TAB: number | null = (() => {
  const v = new URLSearchParams(globalThis.location?.search ?? "").get("tab");
  return v && /^\d+$/.test(v) ? Number(v) : null;
})();

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Tracks the active tab in this window and extracts listing data on demand.
 * - Follows SPA navigation (URL changes without reloads) via tabs.onUpdated.
 * - Every scan carries a token; results from an older page are discarded, so stale
 *   listing data is never shown after navigating.
 * - Re-scans briefly when a page has not finished rendering its address yet.
 */
export function useActivePage() {
  const [state, setState] = useState<PageState>({ status: "loading" });
  const windowId = useRef<number | null>(null);
  const token = useRef(0);
  const lastUrl = useRef<string | null>(null);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scan = useCallback(async (tabId: number, url: string, force = false) => {
    if (!force && url === lastUrl.current) return;
    lastUrl.current = url;
    const my = ++token.current;
    const cls = classifyUrl(url);
    if (isRestricted(url)) {
      setState({ status: "restricted", url });
      return;
    }
    if (cls.supported && !cls.isListingPage) {
      setState({ status: "not_listing", url, site: cls.site, label: cls.label });
      return;
    }
    setState({ status: "scanning", url, site: cls.site, label: cls.label });

    for (let attempt = 1; attempt <= SCAN_RETRIES; attempt++) {
      let snapshot: PageSnapshot;
      try {
        const [res] = await chrome.scripting.executeScript({ target: { tabId }, func: collectPageSnapshot, args: [hintsFor(url)] });
        const parsed = PageSnapshot.safeParse(res?.result);
        if (!parsed.success) throw new Error("Unexpected page data");
        snapshot = parsed.data;
      } catch (e) {
        if (my !== token.current) return;
        const msg = e instanceof Error ? e.message : String(e);
        const needsPermission = /permission|Cannot access|host/i.test(msg);
        setState({ status: "error", url, label: cls.label, needsPermission, message: needsPermission ? "LeaseLens needs your permission to read this page." : "This page could not be read." });
        return;
      }
      if (my !== token.current) return; // navigated away meanwhile
      if (snapshot.url.split("#")[0] !== url.split("#")[0]) return; // page changed under us; a new scan will follow
      const listing = extractListing(snapshot);
      if (listing.addressText || attempt === SCAN_RETRIES) {
        setState(listing.addressText ? { status: "ready", url, site: cls.site, label: cls.label, listing } : { status: "no_address", url, site: cls.site, label: cls.label, listing });
        return;
      }
      await sleep(RETRY_DELAY_MS);
      if (my !== token.current) return;
    }
  }, []);

  const refresh = useCallback(
    async (force = false) => {
      if (typeof chrome === "undefined" || !chrome.tabs) {
        setState({ status: "no_access", tabId: null });
        return;
      }
      let tab: chrome.tabs.Tab | undefined;
      if (PINNED_TAB !== null) {
        tab = await chrome.tabs.get(PINNED_TAB).catch(() => undefined);
      } else {
        if (windowId.current === null) {
          windowId.current = (await chrome.windows.getCurrent()).id ?? null;
        }
        [tab] = await chrome.tabs.query({ active: true, windowId: windowId.current ?? undefined });
      }
      if (!tab?.id) return;
      if (!tab.url) {
        token.current++;
        lastUrl.current = null;
        setState({ status: "no_access", tabId: tab.id });
        return;
      }
      await scan(tab.id, tab.url, force);
    },
    [scan],
  );

  useEffect(() => {
    void refresh();
    if (typeof chrome === "undefined" || !chrome.tabs) return;
    const schedule = () => {
      if (debounce.current) clearTimeout(debounce.current);
      debounce.current = setTimeout(() => void refresh(), NAV_DEBOUNCE_MS);
    };
    const onActivated = (info: chrome.tabs.OnActivatedInfo) => {
      if (PINNED_TAB !== null) return;
      if (windowId.current === null || info.windowId === windowId.current) schedule();
    };
    const onUpdated = (id: number, change: chrome.tabs.OnUpdatedInfo, tab: chrome.tabs.Tab) => {
      if (PINNED_TAB !== null ? id !== PINNED_TAB : !tab.active || (windowId.current !== null && tab.windowId !== windowId.current)) return;
      if (change.url) {
        // Invalidate immediately so the old listing disappears before the new one loads.
        token.current++;
        lastUrl.current = null;
        setState((s) => (s.status === "ready" || s.status === "no_address" ? { status: "loading" } : s));
        schedule();
      } else if (change.status === "complete") {
        schedule();
      }
    };
    chrome.tabs.onActivated.addListener(onActivated);
    chrome.tabs.onUpdated.addListener(onUpdated);
    return () => {
      chrome.tabs.onActivated.removeListener(onActivated);
      chrome.tabs.onUpdated.removeListener(onUpdated);
      if (debounce.current) clearTimeout(debounce.current);
    };
  }, [refresh]);

  /** Ask for access to the current site (user gesture required). */
  const requestAccess = useCallback(async () => {
    const url = state.status === "error" ? state.url : null;
    const origins = url ? [`${new URL(url).origin}/*`] : ["https://*/*"];
    const granted = await chrome.permissions.request({ origins });
    if (granted) await refresh(true);
    return granted;
  }, [state, refresh]);

  return { state, rescan: () => refresh(true), requestAccess };
}
