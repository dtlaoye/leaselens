/**
 * Small TTL cache with in-flight request deduplication.
 * TTL 0 means "dedupe concurrent identical calls only, never store" (used for Google content,
 * which provider terms do not allow LeaseLens to cache).
 */
export class TtlCache {
  private store = new Map<string, { value: unknown; expires: number }>();
  private inflight = new Map<string, Promise<unknown>>();

  constructor(private readonly maxEntries = 2000) {}

  async getOrLoad<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
    const hit = this.store.get(key);
    if (hit && hit.expires > Date.now()) {
      // refresh LRU position
      this.store.delete(key);
      this.store.set(key, hit);
      return hit.value as T;
    }
    const pending = this.inflight.get(key);
    if (pending) return pending as Promise<T>;

    const p = load()
      .then((value) => {
        if (ttlMs > 0) {
          this.store.set(key, { value, expires: Date.now() + ttlMs });
          while (this.store.size > this.maxEntries) {
            const oldest = this.store.keys().next().value;
            if (oldest === undefined) break;
            this.store.delete(oldest);
          }
        }
        return value;
      })
      .finally(() => this.inflight.delete(key));
    this.inflight.set(key, p);
    return p;
  }

  clear(): void {
    this.store.clear();
  }

  get size(): number {
    return this.store.size;
  }
}

export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;
