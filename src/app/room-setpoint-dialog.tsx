"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { MAX_MANUAL_SECONDS, MAX_ROOM_SETPOINT, MIN_ROOM_SETPOINT } from "@/lib/room-setpoint";

function localDateTime(date: Date) {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function RoomSetpointDialog({
  room, currentSetpoint, onClose, onSaved,
}: {
  room: string;
  currentSetpoint: number | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const submitting = useRef(false);
  const [pending, setPending] = useState(false);
  const [temperature, setTemperature] = useState(() => currentSetpoint === null ? 20 :
    Math.min(MAX_ROOM_SETPOINT, Math.max(MIN_ROOM_SETPOINT, Math.round(currentSetpoint * 2) / 2)));
  const [end, setEnd] = useState(() => localDateTime(new Date(Date.now() + 60 * 60 * 1000)));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const endtime = Math.floor(new Date(end).getTime() / 1000);
    const now = Math.floor(Date.now() / 1000);
    if (!Number.isSafeInteger(endtime) || endtime <= now || endtime > now + MAX_MANUAL_SECONDS) {
      setError("Zvolte čas v budoucnu, nejvýše za 7 dní.");
      return;
    }
    submitting.current = true;
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/netatmo/setpoint", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ room, temperature, endtime }),
        signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) {
        const payload: unknown = await response.json();
        if (payload && typeof payload === "object" && "error" in payload && typeof payload.error === "string") {
          setError(payload.error);
        } else {
          setError("Zápis se nepodařilo potvrdit. Před opakováním zkontrolujte stav v Netatmo.");
        }
        return;
      }
      const payload: unknown = await response.json();
      if (!payload || typeof payload !== "object" || !("ok" in payload) || payload.ok !== true) {
        throw new Error("Neplatná odpověď serveru");
      }
      onSaved();
      dialog.current?.close();
    } catch (error) {
      console.error("Potvrzení teploty se nezdařilo.", error);
      setError("Zápis se nepodařilo potvrdit. Před opakováním zkontrolujte stav v Netatmo.");
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  return (
    <dialog
      aria-labelledby="room-setpoint-title"
      className="m-auto max-h-[90vh] w-[min(94vw,28rem)] overflow-y-auto rounded-2xl bg-surface p-5 text-foreground shadow-xl backdrop:bg-black/60 sm:p-6"
      onCancel={(event) => { if (pending) event.preventDefault(); }}
      onClose={onClose}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          if (!pending) dialog.current?.close();
        }
      }}
      ref={dialog}
    >
      <form onSubmit={submit}>
        <h2 className="text-xl font-semibold" id="room-setpoint-title">Nastavení teploty: {room}</h2>
        <label className="mt-5 block font-medium" htmlFor="room-setpoint">
          Požadovaná teplota: {temperature.toLocaleString("cs-CZ", { minimumFractionDigits: 1 })} °C
        </label>
        <input
          className="mt-3 h-11 w-full accent-brand"
          disabled={pending}
          id="room-setpoint"
          max={MAX_ROOM_SETPOINT}
          min={MIN_ROOM_SETPOINT}
          onChange={(event) => setTemperature(Number(event.target.value))}
          step="0.5"
          type="range"
          value={temperature}
        />
        <div className="flex justify-between text-xs text-muted"><span>5 °C</span><span>30 °C</span></div>
        {currentSetpoint === null ? (
          <p className="mt-2 text-sm text-muted">Aktuální požadovaná teplota není dostupná; předvyplněno 20 °C.</p>
        ) : currentSetpoint !== Math.min(MAX_ROOM_SETPOINT, Math.max(MIN_ROOM_SETPOINT, Math.round(currentSetpoint * 2) / 2)) && (
          <p className="mt-2 text-sm text-muted">Aktuální požadovaná teplota byla upravena na dostupný rozsah a krok posuvníku.</p>
        )}
        <label className="mt-5 block font-medium" htmlFor="room-setpoint-end">Konec manuální teploty</label>
        <input
          className="mt-2 h-12 w-full min-w-0 rounded-lg border border-line bg-background px-3 text-foreground"
          disabled={pending}
          id="room-setpoint-end"
          onChange={(event) => setEnd(event.target.value)}
          required
          type="datetime-local"
          value={end}
        />
        <p className="mt-2 text-sm text-muted">Místní čas, nejvýše 7 dní od potvrzení.</p>
        {error && <p className="mt-4 text-sm text-danger" role="alert">{error}</p>}
        <div className="mt-6 flex justify-end gap-3">
          <button className="min-h-11 rounded-lg border border-line px-5 disabled:opacity-50" disabled={pending} onClick={() => dialog.current?.close()} type="button">Zrušit</button>
          <button className="min-h-11 rounded-lg bg-brand px-6 font-semibold text-background disabled:opacity-50" disabled={pending} type="submit">{pending ? "Ukládání…" : "OK"}</button>
        </div>
      </form>
    </dialog>
  );
}
