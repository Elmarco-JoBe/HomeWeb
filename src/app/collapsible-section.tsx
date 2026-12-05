"use client";

import { useId, useState, type ReactNode } from "react";

export function CollapsibleSection({ title, children }: { title: string; children: ReactNode }) {
  const [expanded, setExpanded] = useState(true);
  const headingId = useId();
  const contentId = useId();

  return (
    <section
      aria-labelledby={headingId}
      className={expanded ? "rounded-[28px] border border-line/70 bg-surface px-4 py-5 shadow-[0_14px_38px_rgba(30,36,31,0.06)]" : ""}
    >
      <h2 className="text-lg font-semibold" id={headingId}>
        <button
          aria-controls={contentId}
          aria-expanded={expanded}
          className={`inline-flex items-center gap-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${
            expanded ? "px-1" : "rounded-full bg-black px-4 py-2 text-white"
          }`}
          onClick={() => setExpanded(!expanded)}
          type="button"
        >
          {title}
          <svg
            aria-hidden="true"
            className={`h-4 w-4 ${expanded ? "rotate-180" : ""}`}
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
      <div hidden={!expanded} id={contentId}>
        {children}
      </div>
    </section>
  );
}
