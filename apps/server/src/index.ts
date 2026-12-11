import { serve } from "@hono/node-server";
import { createApp } from "./app";
import { loadEnv } from "./env";

const env = loadEnv();
const { app } = createApp(env);

serve({ fetch: app.fetch, port: env.PORT }, (info) => {
  const enabled = [
    env.CENSUS_GEOCODER_ENABLED && "census",
    env.GOOGLE_MAPS_API_KEY && "google",
    env.OVERPASS_URL && "osm",
    env.ANTHROPIC_API_KEY && "claude",
    "chicago",
  ].filter(Boolean);
  console.log(`[leaselens] research server on http://localhost:${info.port} (providers: ${enabled.join(", ")})`);
});
