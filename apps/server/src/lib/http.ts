import { UpstreamError } from "./limits";

export interface FetchJsonOptions {
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  provider: string;
}

/** fetch with timeout, JSON parsing and typed upstream errors. Never logs request bodies or keys. */
export async function fetchJson<T>(url: string, opts: FetchJsonOptions): Promise<T> {
  const res = await fetch(url, {
    method: opts.method ?? "GET",
    headers: { Accept: "application/json", "User-Agent": "LeaseLens/0.1 (research gateway)", ...opts.headers },
    body: opts.body,
    signal: AbortSignal.timeout(opts.timeoutMs ?? 15_000),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new UpstreamError(opts.provider, res.status, `${opts.provider} responded ${res.status}: ${text.slice(0, 200)}`);
  }
  return (await res.json()) as T;
}

/** SoQL string literal escaping. */
export function soql(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}
