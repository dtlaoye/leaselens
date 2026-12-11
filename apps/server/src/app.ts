import {
  AnalyzeRequest,
  BuildingRequest,
  CommuteRequest,
  NeighborhoodRequest,
  ResolveRequest,
  ReviewsRequest,
} from "@leaselens/core";
import type { HealthResponse } from "@leaselens/core";
import { Hono } from "hono";
import type { Context } from "hono";
import { cors } from "hono/cors";
import type { z } from "zod";
import type { Env } from "./env";
import { TtlCache } from "./lib/cache";
import { RateLimiter, UsageTracker } from "./lib/limits";
import { aiEnabled } from "./providers/claude";
import { googleEnabled } from "./providers/google";
import { overpassEnabled } from "./providers/overpass";
import type { ProviderContext } from "./providers/policies";
import * as svc from "./services/research";

export const VERSION = "0.1.0";

export function createApp(env: Env) {
  const ctx: ProviderContext = {
    env,
    cache: new TtlCache(),
    usage: new UsageTracker({
      google_text_search: env.GOOGLE_TEXT_SEARCH_DAILY_CAP,
      google_details: env.GOOGLE_DETAILS_DAILY_CAP,
      google_routes: env.GOOGLE_ROUTES_DAILY_CAP,
      google_nearby: env.GOOGLE_DETAILS_DAILY_CAP,
      anthropic: env.AI_DAILY_CAP,
    }),
  };
  const limiter = new RateLimiter(env.RATE_LIMIT_PER_MINUTE);
  const allowed = env.ALLOWED_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean);
  const app = new Hono();

  app.use(
    "/v1/*",
    cors({
      origin: (origin) => {
        if (!origin) return null;
        if (allowed.length > 0) return allowed.includes(origin) ? origin : null;
        // Development: any extension origin, plus localhost tools.
        return origin.startsWith("chrome-extension://") || /^http:\/\/localhost(:\d+)?$/.test(origin) ? origin : null;
      },
      allowHeaders: ["Content-Type", "X-LeaseLens-Client"],
      allowMethods: ["GET", "POST", "OPTIONS"],
      maxAge: 600,
    }),
  );

  app.use("/v1/*", async (c, next) => {
    if (c.req.method === "OPTIONS" || c.req.path === "/v1/health") return next();
    const client = c.req.header("X-LeaseLens-Client") ?? c.req.header("x-forwarded-for") ?? "anon";
    const wait = limiter.check(client.slice(0, 64));
    if (wait > 0) {
      c.header("Retry-After", String(wait));
      return c.json({ error: { code: "rate_limited", message: "Too many requests. Slow down a little.", retryAfterSeconds: wait } }, 429);
    }
    return next();
  });

  async function body<S extends z.ZodType>(c: Context, schema: S): Promise<z.infer<S> | Response> {
    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      return c.json({ error: { code: "bad_request", message: "Body must be JSON." } }, 400);
    }
    const parsed = schema.safeParse(raw);
    if (!parsed.success) return c.json({ error: { code: "bad_request", message: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ").slice(0, 300) } }, 400);
    return parsed.data;
  }

  app.get("/v1/health", (c) => {
    const res: HealthResponse = {
      ok: true,
      version: VERSION,
      providers: {
        census: { enabled: env.CENSUS_GEOCODER_ENABLED, name: "US Census Geocoder" },
        google_places: { enabled: googleEnabled(ctx), name: "Google Maps", ...(googleEnabled(ctx) ? {} : { reason: "GOOGLE_MAPS_API_KEY not set" }) },
        chicago: { enabled: true, name: "City of Chicago Data Portal" },
        osm: { enabled: overpassEnabled(ctx), name: "OpenStreetMap", ...(overpassEnabled(ctx) ? {} : { reason: "OVERPASS_URL not set" }) },
        anthropic: { enabled: aiEnabled(ctx), name: "Claude", ...(aiEnabled(ctx) ? {} : { reason: "ANTHROPIC_API_KEY not set" }) },
      },
    };
    return c.json(res);
  });

  app.post("/v1/resolve", async (c) => {
    const b = await body(c, ResolveRequest);
    return b instanceof Response ? b : c.json(await svc.resolve(ctx, b));
  });
  app.post("/v1/building", async (c) => {
    const b = await body(c, BuildingRequest);
    return b instanceof Response ? b : c.json(await svc.building(ctx, b));
  });
  app.post("/v1/reviews", async (c) => {
    const b = await body(c, ReviewsRequest);
    return b instanceof Response ? b : c.json(await svc.reviews(ctx, b));
  });
  app.post("/v1/neighborhood", async (c) => {
    const b = await body(c, NeighborhoodRequest);
    return b instanceof Response ? b : c.json(await svc.neighborhood(ctx, b));
  });
  app.post("/v1/commute", async (c) => {
    const b = await body(c, CommuteRequest);
    return b instanceof Response ? b : c.json(await svc.commute(ctx, b));
  });
  app.post("/v1/analyze", async (c) => {
    const b = await body(c, AnalyzeRequest);
    return b instanceof Response ? b : c.json(await svc.analyze(ctx, b));
  });

  app.get("/v1/usage", (c) => {
    if (env.ADMIN_TOKEN && c.req.header("Authorization") !== `Bearer ${env.ADMIN_TOKEN}`) {
      return c.json({ error: { code: "unauthorized", message: "Admin token required." } }, 401);
    }
    if (!env.ADMIN_TOKEN && env.NODE_ENV === "production") {
      return c.json({ error: { code: "disabled", message: "Set ADMIN_TOKEN to enable usage reporting." } }, 404);
    }
    return c.json({ usage: ctx.usage.snapshot(), cacheEntries: ctx.cache.size });
  });

  app.onError((err, c) => {
    console.error("[leaselens] unhandled", err.message);
    return c.json({ error: { code: "internal", message: "Something went wrong on the research server." } }, 500);
  });
  app.notFound((c) => c.json({ error: { code: "not_found", message: "Not found." } }, 404));

  return { app, ctx };
}
