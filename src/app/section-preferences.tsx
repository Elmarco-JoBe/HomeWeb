"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { defaultSectionPreferences, sectionKeys, type SectionKey, type SectionPreferences } from "@/lib/section-preferences";

type PreferenceContext = {
  preferences: SectionPreferences;
  loading: boolean;
  update: (section: SectionKey, expanded: boolean) => void;
};

const Context = createContext<PreferenceContext | null>(null);

function isPreferences(value: unknown): value is SectionPreferences {
  if (!value || typeof value !== "object") return false;
  const preferences = value as Record<string, unknown>;
  return sectionKeys.every((key) => typeof preferences[key] === "boolean");
}

export function SectionPreferencesProvider({ children }: { children: ReactNode }) {
  const [preferences, setPreferences] = useState<SectionPreferences>(defaultSectionPreferences);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const timeout = window.setTimeout(() => controller.abort(), 10_000);
    async function load() {
      try {
        const response = await fetch("/api/section-preferences", { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const payload: unknown = await response.json();
        if (!payload || typeof payload !== "object" || !("preferences" in payload) || !isPreferences(payload.preferences)) {
          throw new Error("Neplatná odpověď serveru");
        }
        setPreferences(payload.preferences);
      } catch (error) {
        if (active) {
          console.error("Předvolby sekcí se nepodařilo načíst.", error);
          setError(true);
        }
      } finally {
        window.clearTimeout(timeout);
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
      controller.abort();
      window.clearTimeout(timeout);
    };
  }, []);

  return (
    <Context.Provider value={{
      preferences,
      loading,
      update: (section, expanded) => setPreferences((current) => ({ ...current, [section]: expanded })),
    }}>
      {error && <p className="text-sm text-danger" role="alert">Předvolby sekcí se nepodařilo načíst.</p>}
      {children}
    </Context.Provider>
  );
}

export function useSectionPreferences() {
  const value = useContext(Context);
  if (!value) throw new Error("Chybí SectionPreferencesProvider");
  return value;
}
