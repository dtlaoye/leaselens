import type { PageSnapshot, SnapshotHints } from "../schemas/listing";

/**
 * Captures a minimal snapshot of a listing page.
 *
 * IMPORTANT: this function is serialized and injected with chrome.scripting.executeScript,
 * so it must be fully self-contained: no imports, no references to module scope, and every
 * helper defined inline. Tests call it directly with a jsdom Document.
 *
 * It reads only public, rendered listing content: JSON-LD, meta tags, the H1, text for a few
 * adapter-requested selectors, and a capped slice of visible main-region text. It never reads
 * form fields, cookies, storage or anything outside the current document.
 */
export function collectPageSnapshot(hints: SnapshotHints, docArg?: Document, urlArg?: string): PageSnapshot {
  const doc = docArg ?? document;
  const MAX_JSONLD = 25;
  const MAX_JSONLD_CHARS = 150_000;
  const MAX_TEXT = 25_000;
  const MAX_HINT_MATCHES = 40;

  const clean = (s: string | null | undefined): string => (s ?? "").replace(/\s+/g, " ").trim();

  const jsonLd: string[] = [];
  doc.querySelectorAll('script[type="application/ld+json"]').forEach((el) => {
    if (jsonLd.length >= MAX_JSONLD) return;
    const t = el.textContent ?? "";
    if (t.length > 0 && t.length <= MAX_JSONLD_CHARS) jsonLd.push(t);
  });

  const meta: Record<string, string> = {};
  doc.querySelectorAll("meta[property], meta[name], meta[itemprop]").forEach((el) => {
    const key = el.getAttribute("property") ?? el.getAttribute("name") ?? el.getAttribute("itemprop");
    const content = el.getAttribute("content");
    if (!key || !content) return;
    const k = key.toLowerCase();
    if (/^(og:|twitter:|description$|geo\.|place:|product:|streetaddress|addresslocality|addressregion|postalcode|latitude|longitude)/.test(k)) {
      if (!(k in meta)) meta[k] = clean(content).slice(0, 1000);
    }
  });

  const hintResults: Record<string, string[]> = {};
  for (const [key, selector] of Object.entries(hints)) {
    if (key.startsWith("__")) continue; // control keys, handled below
    const values: string[] = [];
    try {
      doc.querySelectorAll(selector).forEach((el) => {
        if (values.length >= MAX_HINT_MATCHES) return;
        const v =
          el.tagName === "IMG"
            ? (el.getAttribute("src") ?? "")
            : el.tagName === "META"
              ? (el.getAttribute("content") ?? "")
              : clean((el as HTMLElement).innerText ?? el.textContent);
        if (v) values.push(v.slice(0, 500));
      });
    } catch {
      // invalid selector: ignore
    }
    hintResults[key] = values;
  }

  // Text comes from the listing's own container when the adapter names one (`__root`), else an
  // open listing dialog, <main>, or the body. Noise inside it (`__exclude` plus footers, navigation
  // and asides) is removed so other listings' prices and site-wide link lists are never parsed.
  const pick = (selector: string | undefined): Element | null => {
    if (!selector) return null;
    try {
      return doc.querySelector(selector);
    } catch {
      return null;
    }
  };
  const root =
    pick(hints["__root"]) ??
    doc.querySelector('[role="dialog"][aria-modal="true"]') ??
    doc.querySelector("main") ??
    doc.querySelector('[role="main"]') ??
    doc.body;
  const textOf = (el: Element): string => (el as HTMLElement).innerText ?? el.textContent ?? "";
  let rawText = root ? textOf(root) : "";
  const excludeSelector = ['footer', 'nav', 'aside', '[role="contentinfo"]', '[role="navigation"]', hints["__exclude"]].filter(Boolean).join(", ");
  if (root) {
    let noisy: Element[] = [];
    try {
      noisy = Array.from(root.querySelectorAll(excludeSelector));
    } catch {
      noisy = Array.from(root.querySelectorAll('footer, nav, aside, [role="contentinfo"], [role="navigation"]'));
    }
    for (const el of noisy) {
      const t = textOf(el).trim();
      if (t.length >= 20) rawText = rawText.split(t).join("\n");
    }
  }
  const text = rawText.replace(/[ \t]+/g, " ").replace(/\n{2,}/g, "\n").trim().slice(0, MAX_TEXT);

  const canonical = doc.querySelector('link[rel="canonical"]')?.getAttribute("href") ?? null;
  const h1 = clean(doc.querySelector("h1")?.textContent) || null;

  return {
    url: urlArg ?? doc.location?.href ?? "",
    title: clean(doc.title),
    canonical,
    jsonLd,
    meta,
    h1,
    hints: hintResults,
    text,
    capturedAt: new Date().toISOString(),
  };
}
