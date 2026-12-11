import { z } from "zod";

const Env = z.object({
  PORT: z.coerce.number().default(8787),
  NODE_ENV: z.string().default("development"),
  /** Comma-separated origins allowed by CORS, e.g. chrome-extension://abcdefghijklmnop. Empty in dev = any chrome-extension origin. */
  ALLOWED_ORIGINS: z.string().default(""),
  /** Protects /v1/usage. Leave empty in development. */
  ADMIN_TOKEN: z.string().default(""),

  GOOGLE_MAPS_API_KEY: z.string().default(""),
  /** Daily hard caps protect against runaway cost. */
  GOOGLE_TEXT_SEARCH_DAILY_CAP: z.coerce.number().default(300),
  GOOGLE_DETAILS_DAILY_CAP: z.coerce.number().default(150),
  GOOGLE_ROUTES_DAILY_CAP: z.coerce.number().default(150),

  ANTHROPIC_API_KEY: z.string().default(""),
  ANTHROPIC_MODEL: z.string().default("claude-opus-5-5"),
  AI_DAILY_CAP: z.coerce.number().default(100),

  CHICAGO_APP_TOKEN: z.string().default(""),
  /**
   * Overpass endpoint. The public overpass-api.de instance is for the OSM community, not commercial
   * apps: use it only for local development and point production at a self-hosted or commercial instance.
   */
  OVERPASS_URL: z.string().default(""),
  CENSUS_GEOCODER_ENABLED: z
    .string()
    .default("true")
    .transform((v) => v !== "false"),

  RATE_LIMIT_PER_MINUTE: z.coerce.number().default(60),
});
export type Env = z.infer<typeof Env>;

export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  return Env.parse(source);
}
