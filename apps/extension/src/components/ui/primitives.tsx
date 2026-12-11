import clsx from "clsx";
import { Check, ChevronDown, Copy, ExternalLink as ExternalIcon, Star } from "lucide-react";
import type { ButtonHTMLAttributes, ComponentType, ReactNode } from "react";
import { useState } from "react";

export type Tone = "neutral" | "accent" | "success" | "warning" | "danger" | "info" | "demo";

const TONE_BADGE: Record<Tone, string> = {
  neutral: "bg-surface-2 text-fg-muted border-border",
  accent: "bg-accent-soft text-accent-soft-fg border-transparent",
  success: "bg-success-soft text-success border-transparent",
  warning: "bg-warning-soft text-warning border-transparent",
  danger: "bg-danger-soft text-danger border-transparent",
  info: "bg-info-soft text-info border-transparent",
  demo: "bg-demo-soft text-demo border-transparent",
};

export const TONE_TEXT: Record<Tone, string> = {
  neutral: "text-fg-muted",
  accent: "text-accent",
  success: "text-success",
  warning: "text-warning",
  danger: "text-danger",
  info: "text-info",
  demo: "text-demo",
};

type IconType = ComponentType<{ className?: string; "aria-hidden"?: boolean; strokeWidth?: number }>;

export function Badge({ tone = "neutral", icon: Icon, children, className, title }: { tone?: Tone; icon?: IconType; children: ReactNode; className?: string; title?: string }) {
  return (
    <span title={title} className={clsx("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-2xs font-medium whitespace-nowrap", TONE_BADGE[tone], className)}>
      {Icon && <Icon className="size-3" aria-hidden strokeWidth={2.25} />}
      {children}
    </span>
  );
}

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
const BUTTON: Record<ButtonVariant, string> = {
  primary: "bg-accent text-accent-fg hover:bg-accent-hover border-transparent",
  secondary: "bg-surface text-fg border-border hover:bg-surface-2",
  ghost: "bg-transparent text-fg-muted border-transparent hover:bg-surface-2 hover:text-fg",
  danger: "bg-surface text-danger border-border hover:bg-danger-soft",
};

export function Button({ variant = "secondary", size = "md", icon: Icon, children, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: "sm" | "md"; icon?: IconType }) {
  return (
    <button
      type="button"
      {...rest}
      className={clsx(
        "inline-flex items-center justify-center gap-1.5 rounded-control border font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        size === "sm" ? "h-7 px-2.5 text-xs" : "h-8 px-3 text-[13px]",
        BUTTON[variant],
        className,
      )}
    >
      {Icon && <Icon className={size === "sm" ? "size-3.5" : "size-4"} aria-hidden />}
      {children}
    </button>
  );
}

export function IconButton({ label, icon: Icon, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; icon: IconType }) {
  return (
    <button type="button" aria-label={label} title={label} {...rest} className={clsx("inline-flex size-8 items-center justify-center rounded-control text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg disabled:opacity-50", className)}>
      <Icon className="size-4" aria-hidden />
    </button>
  );
}

export function Card({ children, className, as: As = "section" }: { children: ReactNode; className?: string; as?: "section" | "div" | "article" | "li" }) {
  return <As className={clsx("rounded-card border border-border bg-surface shadow-card", className)}>{children}</As>;
}

export function CardHeader({ icon: Icon, title, meta, action }: { icon?: IconType; title: ReactNode; meta?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-2 px-3.5 pt-3">
      <div className="flex min-w-0 items-center gap-2">
        {Icon && <Icon className="size-4 shrink-0 text-fg-subtle" aria-hidden />}
        <h2 className="truncate text-[13px] font-semibold text-fg">{title}</h2>
        {meta}
      </div>
      {action}
    </div>
  );
}

export function CardBody({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={clsx("px-3.5 pt-2 pb-3.5", className)}>{children}</div>;
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={clsx("animate-pulse rounded-md bg-surface-3", className)} aria-hidden />;
}

export function SkeletonCard({ lines = 3 }: { lines?: number }) {
  return (
    <Card className="p-3.5" as="div">
      <span className="sr-only">Loading</span>
      <Skeleton className="mb-3 h-4 w-1/3" />
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton key={i} className={clsx("mb-2 h-3", i === lines - 1 ? "w-2/3" : "w-full")} />
      ))}
    </Card>
  );
}

export function EmptyState({ icon: Icon, title, children, action, tone = "neutral" }: { icon: IconType; title: string; children?: ReactNode; action?: ReactNode; tone?: Tone }) {
  return (
    <div className="flex flex-col items-center px-6 py-8 text-center">
      <div className={clsx("mb-3 flex size-10 items-center justify-center rounded-full", tone === "neutral" ? "bg-surface-2" : TONE_BADGE[tone])}>
        <Icon className={clsx("size-5", TONE_TEXT[tone])} aria-hidden />
      </div>
      <p className="text-[13px] font-semibold text-fg">{title}</p>
      {children && <div className="mt-1 max-w-72 text-xs text-fg-muted">{children}</div>}
      {action && <div className="mt-4 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

export function Disclosure({ summary, children, defaultOpen = false, className }: { summary: ReactNode; children: ReactNode; defaultOpen?: boolean; className?: string }) {
  return (
    <details className={clsx("group", className)} open={defaultOpen}>
      <summary className="flex cursor-pointer list-none items-center gap-1 text-xs font-medium text-fg-muted select-none hover:text-fg [&::-webkit-details-marker]:hidden">
        <ChevronDown className="size-3.5 -rotate-90 transition-transform group-open:rotate-0" aria-hidden />
        {summary}
      </summary>
      <div className="mt-2">{children}</div>
    </details>
  );
}

export function ExternalLink({ href, children, className, icon = true }: { href: string; children: ReactNode; className?: string; icon?: boolean }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={clsx("inline-flex items-center gap-1 text-accent underline-offset-2 hover:underline", className)}>
      {children}
      {icon && <ExternalIcon className="size-3 shrink-0" aria-hidden />}
      <span className="sr-only">(opens in a new tab)</span>
    </a>
  );
}

export function CopyButton({ text, label = "Copy", size = "sm" }: { text: string; label?: string; size?: "sm" | "md" }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      size={size}
      variant="secondary"
      icon={copied ? Check : Copy}
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      <span aria-live="polite">{copied ? "Copied" : label}</span>
    </Button>
  );
}

export function Stars({ rating, scale = 5 }: { rating: number; scale?: number }) {
  const full = Math.round((rating / scale) * 5 * 2) / 2;
  return (
    <span className="inline-flex items-center" aria-label={`${rating} out of ${scale}`}>
      {Array.from({ length: 5 }).map((_, i) => (
        <Star key={i} className={clsx("size-3.5", i + 0.5 <= full ? "fill-current text-warning" : "text-border-strong")} aria-hidden />
      ))}
    </span>
  );
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return <h3 className="mb-1.5 text-2xs font-semibold tracking-wide text-fg-subtle uppercase">{children}</h3>;
}

export function Field({ label, hint, children, htmlFor }: { label: string; hint?: string; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="space-y-1">
      <label htmlFor={htmlFor} className="block text-xs font-medium text-fg">
        {label}
      </label>
      {children}
      {hint && <p className="text-2xs text-fg-subtle">{hint}</p>}
    </div>
  );
}

export const inputClass =
  "h-8 w-full rounded-control border border-border bg-surface px-2.5 text-[13px] text-fg placeholder:text-fg-subtle focus:border-accent focus:outline-none";

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: Array<{ value: T; label: string }>; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-control border border-border bg-surface-2 p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={clsx("h-6 rounded-[6px] px-2 text-2xs font-medium transition-colors", value === o.value ? "bg-surface text-fg shadow-card" : "text-fg-muted hover:text-fg")}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ checked, onChange, label, description }: { checked: boolean; onChange: (v: boolean) => void; label: string; description?: string }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-3">
      <span>
        <span className="block text-xs font-medium text-fg">{label}</span>
        {description && <span className="block text-2xs text-fg-subtle">{description}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={clsx("relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition-colors", checked ? "bg-accent" : "bg-border-strong")}
      >
        <span className={clsx("absolute top-0.5 size-4 rounded-full bg-surface shadow-card transition-transform", checked ? "translate-x-4.5" : "translate-x-0.5")} />
      </button>
    </label>
  );
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "Date unknown";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Date unknown";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function money(n: number | null | undefined): string {
  return n === null || n === undefined ? "Unknown" : `$${Math.round(n).toLocaleString("en-US")}`;
}
