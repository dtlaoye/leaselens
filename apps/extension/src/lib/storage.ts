import { DEFAULT_PREFERENCES, Preferences, SavedProperty, Settings } from "@leaselens/core";
import { useCallback, useEffect, useState } from "react";
import { z } from "zod";

/**
 * Typed chrome.storage.local wrapper. Everything LeaseLens stores lives on this device only.
 * Values are validated with Zod on read so a corrupted or outdated entry falls back to defaults.
 */

export const DEFAULT_BACKEND_URL = import.meta.env.WXT_BACKEND_URL ?? "http://localhost:8787";

function newInstallId(): string {
  return crypto.randomUUID();
}

const Schemas = {
  settings: Settings,
  preferences: Preferences,
  saved: z.array(SavedProperty),
  /** buildingKey -> candidate id the user confirmed */
  confirmations: z.record(z.string(), z.string()),
  /** buildingKey -> the user's own research notes */
  notes: z.record(z.string(), z.string()),
  onboarded: z.boolean(),
} as const;

type Key = keyof typeof Schemas;
export type StoreValue<K extends Key> = z.infer<(typeof Schemas)[K]>;

const DEFAULTS: { [K in Key]: () => StoreValue<K> } = {
  settings: () => ({ backendUrl: DEFAULT_BACKEND_URL, theme: "system", demoMode: false, aiAnalysis: false, installId: newInstallId() }),
  preferences: () => DEFAULT_PREFERENCES,
  saved: () => [],
  confirmations: () => ({}),
  notes: () => ({}),
  onboarded: () => false,
};

function area(): chrome.storage.StorageArea | null {
  return typeof chrome !== "undefined" && chrome.storage?.local ? chrome.storage.local : null;
}

export async function readStore<K extends Key>(key: K): Promise<StoreValue<K>> {
  const a = area();
  const raw = a ? (await a.get(key))[key] : JSON.parse(localStorage.getItem(`ll:${key}`) ?? "null");
  const parsed = Schemas[key].safeParse(raw);
  if (parsed.success) return parsed.data as StoreValue<K>;
  const fallback = DEFAULTS[key]();
  if (raw === undefined || raw === null) await writeStore(key, fallback);
  return fallback;
}

export async function writeStore<K extends Key>(key: K, value: StoreValue<K>): Promise<void> {
  const a = area();
  if (a) await a.set({ [key]: value });
  else localStorage.setItem(`ll:${key}`, JSON.stringify(value));
  listeners.get(key)?.forEach((fn) => fn(value));
}

export async function clearAllData(): Promise<void> {
  const a = area();
  if (a) await a.clear();
  else Object.keys(localStorage).filter((k) => k.startsWith("ll:")).forEach((k) => localStorage.removeItem(k));
  for (const key of Object.keys(Schemas) as Key[]) listeners.get(key)?.forEach((fn) => fn(DEFAULTS[key]()));
}

const listeners = new Map<Key, Set<(v: unknown) => void>>();

/** React hook: current value plus a setter; stays in sync across components. */
export function useStore<K extends Key>(key: K): [StoreValue<K> | null, (next: StoreValue<K> | ((prev: StoreValue<K>) => StoreValue<K>)) => Promise<void>] {
  const [value, setValue] = useState<StoreValue<K> | null>(null);

  useEffect(() => {
    let alive = true;
    void readStore(key).then((v) => alive && setValue(v));
    const fn = (v: unknown) => setValue(v as StoreValue<K>);
    const set = listeners.get(key) ?? new Set();
    set.add(fn);
    listeners.set(key, set);
    return () => {
      alive = false;
      set.delete(fn);
    };
  }, [key]);

  const update = useCallback(
    async (next: StoreValue<K> | ((prev: StoreValue<K>) => StoreValue<K>)) => {
      const prev = await readStore(key);
      const resolved = typeof next === "function" ? (next as (p: StoreValue<K>) => StoreValue<K>)(prev) : next;
      await writeStore(key, resolved);
    },
    [key],
  );

  return [value, update];
}
