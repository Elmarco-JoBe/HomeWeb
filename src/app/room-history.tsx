"use client";

import { useEffect, useRef, useState } from "react";

type History = {
  from: number;
  to: number;
  points: { time: number; temperature: number | null }[];
};

function isHistory(value: unknown): value is History {
  if (!value || typeof value !== "object") return false;
  const history = value as Record<string, unknown>;
  return typeof history.from === "number" && Number.isFinite(history.from) &&
    typeof history.to === "number" && Number.isFinite(history.to) && history.to > history.from &&
    Array.isArray(history.points) && history.points.every((point: unknown) => {
      if (!point || typeof point !== "object") return false;
      const item = point as Record<string, unknown>;
      return typeof item.time === "number" && Number.isFinite(item.time) &&
        (item.temperature === null || (typeof item.temperature === "number" && Number.isFinite(item.temperature)));
    });
}

function formatTime(time: number) {
  return new Date(time * 1000).toLocaleString("cs-CZ", { dateStyle: "short", timeStyle: "short" });
}

function HistoryChart({ history }: { history: History }) {
  const measured = history.points.filter((point): point is { time: number; temperature: number } => point.temperature !== null);
  if (!measured.length) return <p className="mt-4 text-muted">Za posledních 24 hodin nejsou data.</p>;
  const values = measured.map((point) => point.temperature);
  const min = Math.floor(Math.min(...values) - 0.5);
  const max = Math.ceil(Math.max(...values) + 0.5);
  let previous: number | null = null;
  let path = "";
  for (const point of history.points) {
    if (point.temperature === null) {
      previous = null;
      continue;
    }
    const x = 50 + 520 * (point.time - history.from) / (history.to - history.from);
    const y = 200 - 170 * (point.temperature - min) / (max - min);
    path += `${previous === null || point.time - previous > 1800 ? "M" : "L"}${x},${y} `;
    previous = point.time;
  }
  return (
    <>
      <svg aria-label={`Graf teplot od ${formatTime(history.from)} do ${formatTime(history.to)}`} className="mt-4 w-full" role="img" viewBox="0 0 600 230">
        <path d="M50 30v170h520" fill="none" stroke="currentColor" strokeOpacity=".35" />
        <text fill="currentColor" fontSize="13" x="4" y="35">{max} °C</text>
        <text fill="currentColor" fontSize="13" x="4" y="200">{min} °C</text>
        <path d={path} fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" />
        {measured.map((point) => (
          <circle
            cx={50 + 520 * (point.time - history.from) / (history.to - history.from)}
            cy={200 - 170 * (point.temperature - min) / (max - min)}
            fill="currentColor"
            key={point.time}
            r="3"
          />
        ))}
      </svg>
      <div className="flex justify-between gap-2 text-xs text-muted">
        <span>{formatTime(history.from)}</span><span>{formatTime(history.to)}</span>
      </div>
      <details className="mt-4 text-sm">
        <summary className="cursor-pointer">Zobrazit naměřené hodnoty</summary>
        <ul className="mt-2 max-h-40 overflow-y-auto">
          {measured.map((point) => (
            <li key={point.time}>{formatTime(point.time)}: {point.temperature?.toLocaleString("cs-CZ")} °C</li>
          ))}
        </ul>
      </details>
    </>
  );
}

export function RoomHistory({ room, onClose }: { room: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [history, setHistory] = useState<History | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(`/api/netatmo/history?${new URLSearchParams({ room })}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const payload: unknown = await response.json();
        if (!isHistory(payload)) throw new Error("Neplatná odpověď serveru");
        setHistory(payload);
      } catch (error) {
        if (!controller.signal.aborted) {
          console.error("Historii teplot se nepodařilo načíst.", error);
          setError("Historii teplot z Netatmo se nepodařilo načíst.");
        }
      }
    }
    void load();
    return () => controller.abort();
  }, [room]);

  return (
    <dialog
      aria-labelledby="room-history-title"
      className="m-auto w-[min(94vw,42rem)] rounded-2xl bg-surface p-5 text-foreground shadow-xl backdrop:bg-black/60 sm:p-6"
      onClose={onClose}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          dialog.current?.close();
        }
      }}
      ref={dialog}
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold" id="room-history-title">Historie teploty: {room}</h2>
          <p className="mt-1 text-sm text-muted">Posledních 24 hodin · interval 30 minut</p>
        </div>
        <button aria-label="Zavřít graf" className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-2xl focus-visible:outline-2 focus-visible:outline-brand" onClick={() => dialog.current?.close()} type="button">×</button>
      </div>
      {error ? <p className="mt-4 text-danger" role="alert">{error}</p> :
        history ? <HistoryChart history={history} /> : <p className="mt-4 text-muted" role="status">Načítání historie…</p>}
    </dialog>
  );
}
