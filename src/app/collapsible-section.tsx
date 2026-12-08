"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { useSectionPreferences } from "@/app/section-preferences";
import type { SectionKey } from "@/lib/section-preferences";

export function CollapsibleSection({ title, section, summary, children }: {
  title: string;
  section: SectionKey;
  summary: ReactNode;
  children: ReactNode;
}) {
  const { preferences, loading, update } = useSectionPreferences();
  const expanded = preferences[section];
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const busy = useRef(false);
  const headingId = useId();
  const contentId = useId();

  async function toggle() {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    setError(false);
    update(section, !expanded);
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 10_000);
    try {
      const response = await fetch("/api/section-preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ section, expanded: !expanded }),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
    } catch (error) {
      console.error("Předvolbu sekce se nepodařilo uložit.", error);
      setError(true);
    } finally {
      window.clearTimeout(timeout);
      busy.current = false;
      setSaving(false);
    }
  }

  return (
    <section
      aria-labelledby={headingId}
      className={expanded ? "rounded-[28px] border border-line/70 bg-surface px-4 py-5 shadow-[0_14px_38px_rgba(30,36,31,0.06)]" : "w-full"}
    >
      <h2 className="text-lg font-semibold" id={headingId}>
        <button
          aria-controls={contentId}
          aria-expanded={expanded}
          className={`flex w-full items-center gap-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${
            expanded ? "px-1" : "min-h-12 rounded-full bg-black px-4 py-2 text-white"
          }`}
          disabled={loading || saving}
          onClick={() => void toggle()}
          type="button"
        >
          <span className="shrink-0">{title}</span>
          {!expanded && <span className="min-w-0 flex-1 text-right text-xs font-medium">{summary}</span>}
          <svg
            aria-hidden="true"
            className={`ml-auto h-4 w-4 shrink-0 ${expanded ? "rotate-180" : ""}`}
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2"
            viewBox="0 0 24 24"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
      </h2>
      {error && <p className="mt-2 px-4 text-sm text-danger" role="alert">Předvolbu sekce se nepodařilo uložit; po obnovení stránky se může změnit.</p>}
      <div hidden={!expanded} id={contentId}>
        {children}
      </div>
    </section>
  );
}
