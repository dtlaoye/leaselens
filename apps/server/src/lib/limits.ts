/** Per-client sliding-window rate limiter and per-provider daily budgets with usage tracking. */

export class RateLimiter {
  private hits = new Map<string, number[]>();

  constructor(private readonly perMinute: number) {}

  /** Returns seconds to wait, or 0 when allowed. */
  check(key: string, now = Date.now()): number {
    const windowStart = now - 60_000;
    const list = (this.hits.get(key) ?? []).filter((t) => t > windowStart);
    if (list.length >= this.perMinute) {
      this.hits.set(key, list);
      return Math.max(1, Math.ceil(((list[0] ?? now) + 60_000 - now) / 1000));
    }
    list.push(now);
    this.hits.set(key, list);
    if (this.hits.size > 10_000) {
      for (const [k, v] of this.hits) if (!v.some((t) => t > windowStart)) this.hits.delete(k);
    }
    return 0;
  }
}

export interface UsageRow {
  provider: string;
  day: string;
  calls: number;
  cacheHits: number;
  errors: number;
  blockedByCap: number;
}

export class UsageTracker {
  private rows = new Map<string, UsageRow>();

  constructor(private readonly caps: Record<string, number> = {}) {}

  private row(provider: string): UsageRow {
    const day = new Date().toISOString().slice(0, 10);
    const key = `${provider}|${day}`;
    let r = this.rows.get(key);
    if (!r) {
      r = { provider, day, calls: 0, cacheHits: 0, errors: 0, blockedByCap: 0 };
      this.rows.set(key, r);
    }
    return r;
  }

  /** Reserve one billable call. Returns false when the provider's daily cap is reached. */
  reserve(provider: string): boolean {
    const r = this.row(provider);
    const cap = this.caps[provider];
    if (cap !== undefined && r.calls >= cap) {
      r.blockedByCap++;
      return false;
    }
    r.calls++;
    return true;
  }

  error(provider: string): void {
    this.row(provider).errors++;
  }

  snapshot(): UsageRow[] {
    return [...this.rows.values()].sort((a, b) => b.day.localeCompare(a.day) || a.provider.localeCompare(b.provider));
  }
}

export class CapReachedError extends Error {
  constructor(public readonly provider: string) {
    super(`Daily request cap reached for ${provider}`);
  }
}

export class UpstreamError extends Error {
  constructor(
    public readonly provider: string,
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
