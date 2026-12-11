import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "wxt";

// Host permissions are limited to the supported listing sites. Other sites are read only
// when the user invokes the extension (activeTab) or grants access for that scan.
export default defineConfig({
  modules: ["@wxt-dev/module-react"],
  manifest: {
    name: "LeaseLens",
    description: "Research apartments and condos while you browse: building identity, public records, reviews and tour questions.",
    minimum_chrome_version: "116",
    action: { default_title: "Open LeaseLens" },
    permissions: ["sidePanel", "storage", "activeTab", "scripting"],
    host_permissions: [
      "https://*.zillow.com/*",
      "https://*.redfin.com/*",
      "https://*.apartments.com/*",
      "https://*.realtor.com/*",
    ],
    optional_host_permissions: ["https://*/*"],
  },
  vite: () => ({ plugins: [tailwindcss()] }),
});
