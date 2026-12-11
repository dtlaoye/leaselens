import { THEME_LABELS } from "@leaselens/core";
import type { ReviewSourceResult, ThemeFinding } from "@leaselens/core";
import clsx from "clsx";
import { MessageCircle, NotebookPen, Sparkles, Star, TrendingDown, TrendingUp } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge, Button, Card, CardBody, CardHeader, Disclosure, EmptyState, ExternalLink, SkeletonCard, Stars, formatDate } from "../components/ui/primitives";
import type { Tone } from "../components/ui/primitives";
import { ResearchLinksCard } from "./Findings";
import type { ResearchView } from "./view";

function ReviewText({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const long = text.length > 260;
  return (
    <p className="text-xs whitespace-pre-line text-fg">
      {long && !open ? text.slice(0, 260).trimEnd() + "…" : text}
      {long && (
        <button type="button" className="ml-1 text-accent hover:underline" onClick={() => setOpen(!open)}>
          {open ? "Less" : "More"}
        </button>
      )}
    </p>
  );
}

function SourceCard({ s, demo }: { s: ReviewSourceResult; demo: boolean }) {
  return (
    <Card>
      <CardHeader
        icon={Star}
        title={s.providerName}
        meta={demo ? <Badge tone="demo">Demo data</Badge> : <Badge>{s.subject === "management" ? "Management company" : "This building"}</Badge>}
        action={s.url ? <ExternalLink href={s.url} className="text-xs">Open</ExternalLink> : undefined}
      />
      <CardBody className="space-y-3">
        {s.rating !== null ? (
          <div className="flex items-center gap-2">
            <span className="text-2xl font-semibold text-fg">{s.rating.toFixed(1)}</span>
            <div>
              <Stars rating={s.rating} scale={s.ratingScale} />
              <p className="text-2xs text-fg-subtle">{s.ratingCount ?? 0} ratings for {s.subjectName}</p>
            </div>
          </div>
        ) : (
          <p className="text-xs text-fg-muted">No rating available from this source.</p>
        )}
        {s.ratingCount !== null && s.ratingCount < 10 && s.rating !== null && <p className="text-2xs text-warning">Few ratings: treat the average with caution.</p>}

        {s.summary && (
          <div className="rounded-control bg-surface-2 p-2.5">
            <p className="mb-1 text-2xs font-semibold text-fg">Review summary</p>
            <p className="text-xs text-fg">{s.summary.text}</p>
            <p className="mt-1 text-2xs text-fg-subtle">{s.summary.disclosure}</p>
            {s.summary.url && <ExternalLink href={s.summary.url} className="mt-1 text-2xs">See reviews</ExternalLink>}
          </div>
        )}

        {s.reviews.length > 0 && (
          <ul className="space-y-3">
            {s.reviews.map((r) => (
              <li key={r.id} className="space-y-1 border-t border-border pt-3 first:border-t-0 first:pt-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-2xs text-fg-subtle">
                  {r.authorPhotoUrl && <img src={r.authorPhotoUrl} alt="" className="size-5 rounded-full" referrerPolicy="no-referrer" />}
                  {r.rating !== null && <Stars rating={r.rating} />}
                  {r.authorName && (r.authorUrl ? <ExternalLink href={r.authorUrl} icon={false} className="font-medium">{r.authorName}</ExternalLink> : <span className="font-medium text-fg-muted">{r.authorName}</span>)}
                  <span>{r.relativeDate ?? formatDate(r.date)}</span>
                </div>
                {r.text ? <ReviewText text={r.text} /> : <p className="text-xs text-fg-subtle">Rating only, no text.</p>}
                {r.url && <ExternalLink href={r.url} className="text-2xs">View on source</ExternalLink>}
              </li>
            ))}
          </ul>
        )}
        <p className="text-2xs text-fg-subtle">
          Source: {s.attribution.notice ?? s.providerName}. Retrieved {formatDate(s.attribution.retrievedAt)}. Shown as provided, not analyzed by LeaseLens.
        </p>
      </CardBody>
    </Card>
  );
}

const SENTIMENT: Record<ThemeFinding["sentiment"], { tone: Tone; label: string }> = {
  positive: { tone: "success", label: "Mostly positive" },
  negative: { tone: "danger", label: "Mostly negative" },
  mixed: { tone: "warning", label: "Mixed" },
  neutral: { tone: "neutral", label: "Neutral" },
};

function ThemesCard({ themes, method, sourcesCount, dropped }: { themes: ThemeFinding[]; method: "keyword" | "ai"; sourcesCount: number; dropped: number }) {
  return (
    <Card>
      <CardHeader icon={method === "ai" ? Sparkles : MessageCircle} title="What residents mention" meta={<Badge tone={method === "ai" ? "accent" : "neutral"}>{method === "ai" ? "AI, quotes verified" : "Keyword match"}</Badge>} />
      <CardBody className="space-y-3">
        <p className="text-xs text-fg-muted">
          From {sourcesCount} item{sourcesCount === 1 ? "" : "s"} you collected. Every point quotes the original text. A theme mentioned by one source is shown as isolated, not as a pattern.
          {dropped > 0 && ` ${dropped} AI claim${dropped === 1 ? " was" : "s were"} removed because the quote could not be found in your notes.`}
        </p>
        {themes.length === 0 ? (
          <p className="text-xs text-fg-subtle">No recognizable themes yet. Add more notes or reviews above.</p>
        ) : (
          <ul className="space-y-3">
            {themes.map((t) => (
              <li key={t.category} className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[13px] font-medium text-fg">{THEME_LABELS[t.category]}</span>
                  <Badge tone={SENTIMENT[t.sentiment].tone}>{SENTIMENT[t.sentiment].label}</Badge>
                  <Badge>{t.pattern === "recurring" ? `Recurring · ${t.distinctSources} sources` : "Isolated · 1 source"}</Badge>
                </div>
                {t.negatives.map((q, i) => (
                  <p key={`n${i}`} className="flex gap-1.5 text-xs text-fg-muted">
                    <TrendingDown className="mt-0.5 size-3 shrink-0 text-danger" aria-label="Negative" />“{q}”
                  </p>
                ))}
                {t.positives.map((q, i) => (
                  <p key={`p${i}`} className="flex gap-1.5 text-xs text-fg-muted">
                    <TrendingUp className="mt-0.5 size-3 shrink-0 text-success" aria-label="Positive" />“{q}”
                  </p>
                ))}
                {t.newestDate && <p className="text-2xs text-fg-subtle">Most recent mention {formatDate(t.newestDate)}</p>}
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}

function NotesCard({ view }: { view: ResearchView }) {
  const [draft, setDraft] = useState(view.notes);
  useEffect(() => setDraft(view.notes), [view.notes]);
  const aiReady = view.settings.aiAnalysis && view.state.health.status === "ok" && Boolean(view.state.health.data.providers["anthropic"]?.enabled);
  return (
    <Card>
      <CardHeader icon={NotebookPen} title="Your research notes" />
      <CardBody className="space-y-2">
        <p className="text-xs text-fg-muted">
          Paste reviews or comments you read (separate each with a blank line) or write your own notes. They stay on this device and feed the themes below.
        </p>
        <textarea
          aria-label="Research notes"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => draft !== view.notes && view.actions.setNotes(draft)}
          rows={5}
          placeholder={"Example: Packages went missing from the lobby twice.\n\nMaintenance fixed our sink the same day."}
          className="w-full resize-y rounded-control border border-border bg-surface p-2.5 text-xs text-fg placeholder:text-fg-subtle focus:border-accent focus:outline-none"
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" onClick={() => view.actions.setNotes(draft)} disabled={draft === view.notes}>
            Save notes
          </Button>
          {aiReady && (
            <Button size="sm" variant="primary" icon={Sparkles} onClick={() => { view.actions.setNotes(draft); view.actions.runAiAnalysis(); }} disabled={!draft.trim() || view.aiThemes.status === "loading"}>
              {view.aiThemes.status === "loading" ? "Analyzing…" : "Analyze with AI"}
            </Button>
          )}
        </div>
        {aiReady && <p className="text-2xs text-fg-subtle">AI analysis sends your notes to the LeaseLens server and Claude. Don't paste content from sites whose terms forbid AI processing, such as Yelp.</p>}
        {view.aiThemes.status === "error" && <p className="text-2xs text-danger">{view.aiThemes.message}</p>}
      </CardBody>
    </Card>
  );
}

export function ReviewsTab({ view }: { view: ResearchView }) {
  const { state, selected, userConfirmed } = view;
  const reviews = state.reviews;
  const ai = view.aiThemes.status === "ok" ? view.aiThemes.data : null;
  const themes = ai?.themes ?? view.themes;
  const noteCount = view.notes.split(/\n\s*\n/).filter((p) => p.trim()).length + (view.demo ? 3 : 0);
  const needsConfirm = selected?.googlePlaceId && selected.confidence !== "high" && !userConfirmed;

  return (
    <div className="space-y-3">
      {reviews.status === "loading" && <SkeletonCard lines={4} />}
      {reviews.status === "ok" && reviews.data.sources.map((s) => <SourceCard key={s.providerId} s={s} demo={view.demo} />)}
      {reviews.status === "ok" && reviews.data.sources.length === 0 && (
        <Card>
          <EmptyState icon={Star} title="No ratings from connected sources">
            {reviews.data.notes[0]?.message ?? "No connected review source has this building."} That is not evidence of a good or bad building.
          </EmptyState>
        </Card>
      )}
      {reviews.status === "error" && (
        <Card>
          <EmptyState icon={Star} title="Ratings could not be loaded" tone="warning" action={<Button size="sm" onClick={view.actions.retry}>Try again</Button>}>
            {reviews.message}
          </EmptyState>
        </Card>
      )}
      {reviews.status === "idle" && (
        <Card>
          <EmptyState icon={Star} title={needsConfirm ? "Confirm the building to see ratings" : "No rating source for this building"}>
            {needsConfirm
              ? "LeaseLens only attaches ratings to a building you have confirmed, so reviews of a different property never show up here."
              : view.offline
                ? "Connect the research server in Settings to load ratings."
                : "No business listing was matched to this building. Use the links below to look for reviews."}
          </EmptyState>
          {needsConfirm && selected && (
            <div className="flex justify-center pb-5">
              <Button size="sm" variant="primary" onClick={() => view.actions.confirm(selected.id)}>
                Confirm {selected.displayName}
              </Button>
            </div>
          )}
        </Card>
      )}

      <NotesCard view={view} />
      {(noteCount > 0 || ai) && <ThemesCard themes={themes} method={ai ? "ai" : "keyword"} sourcesCount={noteCount} dropped={ai?.droppedClaims ?? 0} />}
      <ResearchLinksCard links={view.links.filter((l) => l.group === "reviews" || l.group === "community" || l.group === "complaints")} />
      <Disclosure summary="Why aren't Yelp, Reddit or ApartmentRatings shown here?" className="px-1">
        <p className="text-xs text-fg-muted">
          Their terms don't allow LeaseLens to retrieve and display their content automatically (or require paid commercial agreements). The links above open their results for you to read directly.
        </p>
      </Disclosure>
      <span className={clsx("sr-only")} aria-live="polite">{reviews.status === "loading" ? "Loading ratings" : ""}</span>
    </div>
  );
}
