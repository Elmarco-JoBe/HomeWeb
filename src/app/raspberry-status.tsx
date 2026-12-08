"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { CollapsibleSection } from "@/app/collapsible-section";

type PiStatus = {
  heatPump: boolean;
  pumpHeatPump: boolean;
  pumpSystem: boolean;
  auxHeater: boolean;
  lastSeenAt: string;
};

type StatusState = {
  status: PiStatus | null;
  loading: boolean;
  error: boolean;
  now: number;
};

const StatusContext = createContext<StatusState>({ status: null, loading: true, error: false, now: 0 });

function isPiStatus(value: unknown): value is PiStatus {
  if (!value || typeof value !== "object") return false;
  const status = value as Record<string, unknown>;
  return typeof status.heatPump === "boolean" &&
    typeof status.pumpHeatPump === "boolean" &&
    typeof status.pumpSystem === "boolean" &&
    typeof status.auxHeater === "boolean" &&
    typeof status.lastSeenAt === "string" && Number.isFinite(Date.parse(status.lastSeenAt));
}

export function RaspberryStatusProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<StatusState>({ status: null, loading: true, error: false, now: 0 });

  useEffect(() => {
    let active = true;
    let nextRefresh: number | undefined;
    let controller: AbortController | undefined;
    const clock = window.setInterval(() => {
      setState((previous) => ({ ...previous, now: Date.now() }));
    }, 1_000);

    async function refresh() {
      controller = new AbortController();
      const requestController = controller;
      const timeout = window.setTimeout(() => requestController.abort(), 10_000);
      try {
        const response = await fetch("/api/pi/status", { cache: "no-store", signal: requestController.signal });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const payload: unknown = await response.json();
        if (!payload || typeof payload !== "object" || !("status" in payload) ||
          (payload.status !== null && !isPiStatus(payload.status))) {
          throw new Error("Neplatná odpověď serveru");
        }
        if (active) setState({ status: payload.status, loading: false, error: false, now: Date.now() });
      } catch (error) {
        if (active) {
          console.error("Stav Raspberry Pi se nepodařilo načíst.", error);
          setState((previous) => ({ ...previous, loading: false, error: true, now: Date.now() }));
        }
      } finally {
        window.clearTimeout(timeout);
        if (active) nextRefresh = window.setTimeout(() => void refresh(), 15_000);
      }
    }

    void refresh();
    return () => {
      active = false;
      controller?.abort();
      window.clearTimeout(nextRefresh);
      window.clearInterval(clock);
    };
  }, []);

  return <StatusContext.Provider value={state}>{children}</StatusContext.Provider>;
}

export function RaspberryStatusIndicator() {
  const { status, loading, error, now } = useContext(StatusContext);
  const age = status ? now - Date.parse(status.lastSeenAt) : Number.POSITIVE_INFINITY;
  const validAge = status !== null && now > 0 && age >= -60_000;
  const online = !error && validAge && age <= 300_000;
  const label = !validAge ? "--" : age > 300_000 ? ">5m" : `${Math.max(0, Math.floor(age / 1_000))} s`;
  const description = loading ? "načítání stavu" : error ? `chyba načítání, poslední příjem ${label}` :
    !validAge ? "čas posledního příjmu není dostupný" : `poslední příjem ${label}, ${online ? "OK" : "timeout"}`;

  return (
    <div className="flex min-w-0 items-center gap-2" role="img" aria-label={`Raspberry Pi: ${description}`} title={`Raspberry Pi: ${description}`}>
      <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line bg-surface ${online ? "text-ok" : "text-danger"}`}>
        <svg aria-hidden="true" className="h-6 w-6" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75" viewBox="0 0 24 24">
          <path d="M12 7c-1-2-3-3-5-3 0 2 1 4 3 5M12 7c1-2 3-3 5-3 0 2-1 4-3 5" />
          <circle cx="8" cy="11" r="2" /><circle cx="12" cy="11" r="2" /><circle cx="16" cy="11" r="2" />
          <circle cx="10" cy="15" r="2" /><circle cx="14" cy="15" r="2" />
          <path d="M10 19c.6.7 1.3 1 2 1s1.4-.3 2-1" />
        </svg>
      </span>
      <span aria-hidden="true" className="rounded bg-surface px-1.5 py-0.5 text-xs font-semibold text-foreground">
        {label}
      </span>
    </div>
  );
}

const outputs: { key: keyof Omit<PiStatus, "lastSeenAt">; label: string }[] = [
  { key: "heatPump", label: "Tepelné čerpadlo" },
  { key: "pumpHeatPump", label: "Čerpadlo tepelného čerpadla" },
  { key: "pumpSystem", label: "Systémové čerpadlo" },
  { key: "auxHeater", label: "Přídavné topení" },
];

function OutputBadge({ value, label, compact = false }: { value: boolean | null; label: string; compact?: boolean }) {
  const description = value === null ? "bez dat" : value ? "zapnuto" : "vypnuto";
  return (
    <span
      aria-label={`${label}: ${description}`}
      className={`inline-flex justify-center rounded-full border text-xs font-bold ${
        compact ? "min-w-8 px-1 py-0.5" : "min-w-14 px-3 py-1"
      } ${value === null ? "border-line text-muted" : value ? "border-ok bg-ok/10 text-ok" : "border-danger bg-danger/10 text-danger"}`}
      role="img"
      title={`${label}: ${description}`}
    >
      {value === null ? "--" : value ? "ON" : "OFF"}
    </span>
  );
}

export function RaspberryOutputs() {
  const { status, loading, error } = useContext(StatusContext);

  return (
    <CollapsibleSection section="outputs" title="Výstupy" summary={
      <span className="inline-flex flex-wrap justify-end gap-1">
        {outputs.map(({ key, label }) => <OutputBadge compact key={key} label={label} value={status?.[key] ?? null} />)}
        {error && <span aria-label="Stav Raspberry Pi se nepodařilo načíst." title="Stav Raspberry Pi se nepodařilo načíst.">!</span>}
      </span>
    }>
      <div className="mt-4 px-1">
        {status ? (
          <>
            <p className="text-xs text-muted">
              Poslední přijaté hodnoty: <time dateTime={status.lastSeenAt}>
                {new Date(status.lastSeenAt).toLocaleString("cs-CZ", { dateStyle: "short", timeStyle: "short" })}
              </time>
            </p>
            <dl className="mt-3 divide-y divide-line">
              {outputs.map(({ key, label }) => (
                <div className="flex items-center justify-between gap-4 py-2" key={key}>
                  <dt className="text-sm">{label}</dt>
                  <dd>
                    <OutputBadge label={label} value={status[key]} />
                  </dd>
                </div>
              ))}
            </dl>
          </>
        ) : !error && (
          <p className="text-sm text-muted" role="status">{loading ? "Načítání stavu…" : "Zatím nebyla přijata žádná data."}</p>
        )}
        {error && <p className="mt-3 text-sm text-danger" role="status">Stav Raspberry Pi se nepodařilo načíst.</p>}
      </div>
    </CollapsibleSection>
  );
}
