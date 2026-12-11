import { REQUIREMENT_LABELS, RequirementKey } from "@leaselens/core";
import type { HealthResponse, Importance, Preferences, Settings } from "@leaselens/core";
import { ArrowLeft, CircleCheck, CircleSlash, FlaskConical, ShieldCheck, SlidersHorizontal, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge, Button, Card, CardBody, CardHeader, Disclosure, Field, IconButton, Segmented, Toggle, inputClass } from "../components/ui/primitives";
import { clearAllData } from "../lib/storage";

const IMPORTANCE: Array<{ value: Importance; label: string }> = [
  { value: "off", label: "Skip" },
  { value: "nice", label: "Nice" },
  { value: "must", label: "Must" },
];

function numberOrNull(v: string): number | null {
  const n = Number(v.replace(/[$,]/g, ""));
  return v.trim() === "" || !Number.isFinite(n) ? null : n;
}

export function PreferencesEditor({ prefs, onChange }: { prefs: Preferences; onChange: (p: Preferences) => void }) {
  const [p, setP] = useState(prefs);
  useEffect(() => setP(prefs), [prefs]);
  const commit = (next: Preferences) => {
    setP(next);
    onChange(next);
  };
  return (
    <Card>
      <CardHeader icon={SlidersHorizontal} title="Your requirements" />
      <CardBody className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <Field label="Max monthly budget" htmlFor="budget">
            <input id="budget" inputMode="numeric" className={inputClass} placeholder="$2,000" defaultValue={p.budgetMax ?? ""} onBlur={(e) => commit({ ...p, budgetMax: numberOrNull(e.target.value) })} />
          </Field>
          <Field label="Min bedrooms" htmlFor="beds">
            <input id="beds" inputMode="numeric" className={inputClass} placeholder="1" defaultValue={p.bedroomsMin ?? ""} onBlur={(e) => commit({ ...p, bedroomsMin: numberOrNull(e.target.value) })} />
          </Field>
          <Field label="Move-in date" htmlFor="movein">
            <input id="movein" type="date" className={inputClass} defaultValue={p.moveInDate ?? ""} onChange={(e) => commit({ ...p, moveInDate: e.target.value || null })} />
          </Field>
          <Field label="Pets" htmlFor="pets">
            <select id="pets" className={inputClass} value={p.pets} onChange={(e) => commit({ ...p, pets: e.target.value as Preferences["pets"] })}>
              <option value="none">No pets</option>
              <option value="cat">Cat</option>
              <option value="dog">Dog</option>
              <option value="cat_and_dog">Cat and dog</option>
            </select>
          </Field>
        </div>
        <Field label="Preferred neighborhoods" htmlFor="hoods" hint="Comma separated, e.g. Lakeview, Logan Square">
          <input id="hoods" className={inputClass} defaultValue={p.neighborhoods.join(", ")} onBlur={(e) => commit({ ...p, neighborhoods: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })} />
        </Field>
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <Field label="Commute destination" htmlFor="dest">
            <input id="dest" className={inputClass} placeholder="Work address" defaultValue={p.commuteDestination ?? ""} onBlur={(e) => commit({ ...p, commuteDestination: e.target.value.trim() || null })} />
          </Field>
          <Field label="Max minutes" htmlFor="maxmin">
            <input id="maxmin" inputMode="numeric" className={`${inputClass} w-20`} defaultValue={p.commuteMaxMinutes ?? ""} onBlur={(e) => commit({ ...p, commuteMaxMinutes: numberOrNull(e.target.value) })} />
          </Field>
        </div>
        <Field label="Commute mode" htmlFor="mode">
          <select id="mode" className={inputClass} value={p.commuteMode} onChange={(e) => commit({ ...p, commuteMode: e.target.value as Preferences["commuteMode"] })}>
            <option value="transit">Transit</option>
            <option value="walking">Walking</option>
            <option value="bicycling">Bike</option>
            <option value="driving">Driving</option>
          </select>
        </Field>
        <div>
          <p className="mb-1.5 text-xs font-medium text-fg">How much each one matters</p>
          <ul className="space-y-1.5">
            {RequirementKey.options.map((k) => (
              <li key={k} className="flex items-center justify-between gap-2">
                <span className="text-xs text-fg-muted">{REQUIREMENT_LABELS[k]}</span>
                <Segmented label={REQUIREMENT_LABELS[k]} value={p.importance[k] ?? "off"} options={IMPORTANCE} onChange={(v) => commit({ ...p, importance: { ...p.importance, [k]: v } })} />
              </li>
            ))}
          </ul>
          <p className="mt-2 text-2xs text-fg-subtle">Unknown details are shown as "not yet verified", never as a failure.</p>
        </div>
      </CardBody>
    </Card>
  );
}

export function SettingsPanel({ settings, prefs, health, onSettings, onPrefs, onClose, focus }: { settings: Settings; prefs: Preferences; health: HealthResponse | null; onSettings: (s: Settings) => void; onPrefs: (p: Preferences) => void; onClose: () => void; focus?: string }) {
  const [url, setUrl] = useState(settings.backendUrl);
  const [confirmClear, setConfirmClear] = useState(false);
  useEffect(() => {
    if (focus === "preferences") document.getElementById("budget")?.focus();
  }, [focus]);
  return (
    <div className="space-y-3 p-3">
      <div className="flex items-center gap-1">
        <IconButton label="Back" icon={ArrowLeft} onClick={onClose} />
        <h1 className="text-sm font-semibold text-fg">Settings</h1>
      </div>

      <PreferencesEditor prefs={prefs} onChange={onPrefs} />

      <Card>
        <CardHeader icon={ShieldCheck} title="Research server" />
        <CardBody className="space-y-3">
          <Field label="Server URL" htmlFor="backend" hint="Keeps API keys off your device. Leave empty for free mode (listing extraction, notes and research links only).">
            <div className="flex gap-2">
              <input id="backend" className={inputClass} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="http://localhost:8787" />
              <Button size="md" onClick={() => onSettings({ ...settings, backendUrl: url.trim() })} disabled={url.trim() === settings.backendUrl}>Save</Button>
            </div>
          </Field>
          {health ? (
            <ul className="space-y-1">
              {Object.entries(health.providers).map(([id, p]) => (
                <li key={id} className="flex items-center justify-between text-xs">
                  <span className="text-fg-muted">{p.name}</span>
                  {p.enabled ? <Badge tone="success" icon={CircleCheck}>On</Badge> : <Badge icon={CircleSlash} title={p.reason}>Off</Badge>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-fg-subtle">{settings.backendUrl ? "Server not reachable. LeaseLens works in free mode until it is." : "Free mode."}</p>
          )}
          <Toggle checked={settings.aiAnalysis} onChange={(v) => onSettings({ ...settings, aiAnalysis: v })} label="AI analysis of my notes" description="Sends notes you paste to Claude via the server, only when you press Analyze." />
        </CardBody>
      </Card>

      <Card>
        <CardHeader icon={SlidersHorizontal} title="Appearance" />
        <CardBody>
          <Segmented label="Theme" value={settings.theme} onChange={(theme) => onSettings({ ...settings, theme })} options={[{ value: "system", label: "System" }, { value: "light", label: "Light" }, { value: "dark", label: "Dark" }]} />
        </CardBody>
      </Card>

      <Card>
        <CardHeader icon={FlaskConical} title="Demo mode" />
        <CardBody>
          <Toggle checked={settings.demoMode} onChange={(v) => onSettings({ ...settings, demoMode: v })} label="Use demo data" description="Shows a fictional building with fabricated data, clearly labeled, to explore the interface without API keys." />
        </CardBody>
      </Card>

      <Card>
        <CardHeader icon={ShieldCheck} title="Privacy and data" />
        <CardBody className="space-y-2 text-xs text-fg-muted">
          <p>LeaseLens reads a page only when you open it on that page, and only the listing details (address, price, facts). It never reads forms, logins, messages or your browsing history.</p>
          <Disclosure summary="What is sent where">
            <ul className="list-disc space-y-1 pl-4 text-2xs">
              <li>The building address (never your unit number) goes to your research server, which checks the US Census geocoder, City of Chicago open data, and, if configured, Google Maps and OpenStreetMap.</li>
              <li>Notes you choose to analyze with AI are sent to Claude (Anthropic) through the server.</li>
              <li>Your shortlist, notes, requirements and settings are stored only in this browser.</li>
              <li>Ratings and reviews from Google are shown live and never saved.</li>
            </ul>
          </Disclosure>
          {confirmClear ? (
            <div className="flex flex-wrap items-center gap-2 rounded-control bg-danger-soft p-2.5">
              <p className="text-2xs text-danger">This permanently deletes your shortlist, notes and settings from this browser.</p>
              <Button size="sm" variant="danger" onClick={async () => { await clearAllData(); setConfirmClear(false); }}>Delete everything</Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirmClear(false)}>Cancel</Button>
            </div>
          ) : (
            <Button size="sm" variant="danger" icon={Trash2} onClick={() => setConfirmClear(true)}>Clear all LeaseLens data</Button>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
