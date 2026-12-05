type HeatingMode = "AUTO" | "ALL ON" | "ALL OFF" | "LOW TEMP" | "STOVE";

export function HeatingModeStatus({ mode }: { mode: HeatingMode | null }) {
  const description = mode ? `Režim vytápění: ${mode}` : "Režim vytápění není známý";

  return (
    <div className="flex flex-col items-center gap-1" title={description}>
      <span
        aria-label={description}
        className="grid h-11 w-11 place-items-center rounded-full border border-line bg-surface text-brand"
        role="img"
      >
        <svg
          aria-hidden="true"
          className="h-6 w-6"
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.75"
          viewBox="0 0 24 24"
        >
          <path d="M4 6h4m4 0h8M4 12h8m4 0h4M4 18h2m4 0h10" />
          <circle cx="10" cy="6" r="2" />
          <circle cx="14" cy="12" r="2" />
          <circle cx="8" cy="18" r="2" />
        </svg>
      </span>
      <span
        aria-hidden="true"
        className={`whitespace-nowrap rounded bg-surface px-1.5 py-0.5 text-xs font-semibold ${mode ? "text-foreground" : "text-danger"}`}
      >
        {mode ?? "---"}
      </span>
    </div>
  );
}
