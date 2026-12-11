import {
  AnalyzeResponse,
  BuildingProfile,
  CommuteResponse,
  HealthResponse,
  MatchResult,
  NeighborhoodResponse,
  ProviderNote,
  ReviewsResponse,
} from "@leaselens/core";
import type {
  AnalyzeRequest,
  BuildingRequest,
  CommuteRequest,
  NeighborhoodRequest,
  ResolveRequest,
  ReviewsRequest,
} from "@leaselens/core";
import { z } from "zod";

export const ResolveResponse = z.object({ match: MatchResult, notes: z.array(ProviderNote) });
export type ResolveResponse = z.infer<typeof ResolveResponse>;

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly retryAfterSeconds?: number,
  ) {
    super(message);
  }
}

export interface ResearchApi {
  health(signal?: AbortSignal): Promise<HealthResponse>;
  resolve(req: ResolveRequest, signal?: AbortSignal): Promise<ResolveResponse>;
  building(req: BuildingRequest, signal?: AbortSignal): Promise<BuildingProfile>;
  reviews(req: ReviewsRequest, signal?: AbortSignal): Promise<ReviewsResponse>;
  neighborhood(req: NeighborhoodRequest, signal?: AbortSignal): Promise<NeighborhoodResponse>;
  commute(req: CommuteRequest, signal?: AbortSignal): Promise<CommuteResponse>;
  analyze(req: AnalyzeRequest, signal?: AbortSignal): Promise<AnalyzeResponse>;
}

/**
 * HTTP client for the LeaseLens backend. Every call is cancellable, responses are validated
 * with the shared Zod schemas, and identical in-flight requests are shared.
 */
export function createHttpApi(baseUrl: string, installId: string): ResearchApi {
  const inflight = new Map<string, Promise<unknown>>();
  const root = baseUrl.replace(/\/+$/, "");

  async function call<S extends z.ZodType>(method: "GET" | "POST", path: string, schema: S, body: unknown, signal?: AbortSignal): Promise<z.infer<S>> {
    const key = `${method} ${path} ${body === undefined ? "" : JSON.stringify(body)}`;
    let p = inflight.get(key) as Promise<z.infer<S>> | undefined;
    if (!p) {
      p = (async () => {
        let res: Response;
        try {
          res = await fetch(`${root}${path}`, {
            method,
            headers: { "Content-Type": "application/json", "X-LeaseLens-Client": installId },
            body: body === undefined ? undefined : JSON.stringify(body),
            signal: AbortSignal.timeout(60_000),
          });
        } catch {
          throw new ApiError("The research server could not be reached.", 0);
        }
        const data: unknown = await res.json().catch(() => null);
        if (!res.ok) {
          const err = (data as { error?: { message?: string; retryAfterSeconds?: number } } | null)?.error;
          throw new ApiError(err?.message ?? `Request failed (${res.status})`, res.status, err?.retryAfterSeconds);
        }
        const parsed = schema.safeParse(data);
        if (!parsed.success) throw new ApiError("The research server sent an unexpected response.", 502);
        return parsed.data;
      })().finally(() => inflight.delete(key));
      inflight.set(key, p);
    }
    // Callers abort their own wait without cancelling a request another view still needs.
    if (!signal) return p;
    return Promise.race([
      p,
      new Promise<never>((_, reject) => {
        if (signal.aborted) reject(new DOMException("Aborted", "AbortError"));
        signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
      }),
    ]);
  }

  return {
    health: (signal) => call("GET", "/v1/health", HealthResponse, undefined, signal),
    resolve: (req, signal) => call("POST", "/v1/resolve", ResolveResponse, req, signal),
    building: (req, signal) => call("POST", "/v1/building", BuildingProfile, req, signal),
    reviews: (req, signal) => call("POST", "/v1/reviews", ReviewsResponse, req, signal),
    neighborhood: (req, signal) => call("POST", "/v1/neighborhood", NeighborhoodResponse, req, signal),
    commute: (req, signal) => call("POST", "/v1/commute", CommuteResponse, req, signal),
    analyze: (req, signal) => call("POST", "/v1/analyze", AnalyzeResponse, req, signal),
  };
}

export function isAbort(e: unknown): boolean {
  return e instanceof DOMException && e.name === "AbortError";
}
