"use client";

import { useEffect, useState } from "react";
import { Carousel } from "@/app/carousel";
import { ChartIcon } from "@/app/chart-icon";
import { CollapsibleSection } from "@/app/collapsible-section";
import { RoomHistory } from "@/app/room-history";
import { RoomSetpointDialog } from "@/app/room-setpoint-dialog";
import { roomNames as rooms, type RoomTemperature } from "@/lib/room-names";

function isRoomTemperatures(value: unknown): value is RoomTemperature[] {
  return Array.isArray(value) && value.every((room: unknown) => {
    if (!room || typeof room !== "object") return false;
    const item = room as Record<string, unknown>;
    return typeof item.name === "string"
      && (item.temperature === null || (typeof item.temperature === "number" && Number.isFinite(item.temperature)))
      && (item.setpoint === null || (typeof item.setpoint === "number" && Number.isFinite(item.setpoint)));
  });
}

function formatTemperature(value: number | null | undefined) {
  return value == null ? "--" : value.toLocaleString("cs-CZ", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

export function RoomTemperatures() {
  const [temperatures, setTemperatures] = useState<RoomTemperature[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [historyRoom, setHistoryRoom] = useState<string | null>(null);
  const [setpointRoom, setSetpointRoom] = useState<string | null>(null);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    async function refresh() {
      try {
        const response = await fetch("/api/netatmo/rooms", { signal: controller.signal, cache: "no-store" });
        if (!response.ok) {
          setTemperatures([]);
          setError(response.status === 503 ? "Netatmo není nakonfigurováno." : "Teploty z Netatmo se nepodařilo načíst.");
          return;
        }
        const payload: unknown = await response.json();
        if (!payload || typeof payload !== "object" || !("rooms" in payload) || !isRoomTemperatures(payload.rooms)) {
          throw new Error("Neplatná odpověď serveru");
        }
        setTemperatures(payload.rooms);
        setError(null);
      } catch (error) {
        if (!controller.signal.aborted) {
          console.error("Teploty z Netatmo se nepodařilo načíst.", error);
          setTemperatures([]);
          setError("Teploty z Netatmo se nepodařilo načíst.");
        }
      }
    }

    void refresh();
    const interval = window.setInterval(() => void refresh(), 300_000);
    return () => {
      controller.abort();
      window.clearInterval(interval);
    };
  }, [refreshVersion]);

  const summaryRooms = ["Living room", "Mary’s room", "Adam's room"];
  const summary = summaryRooms.map((room) => {
    const temperature = temperatures.find((item) => item.name === room)?.temperature;
    return temperature == null ? "-- °C" : `${temperature.toLocaleString("cs-CZ", { maximumFractionDigits: 1 })} °C`;
  }).join(" | ");

  return (
    <CollapsibleSection section="rooms" title="Místnosti" summary={
      <span title={error ?? "Living room | Mary’s room | Adam's room"}>
        {summary}{error && <span className="ml-1" aria-label={error}>!</span>}
      </span>
    }>
      <Carousel
        itemKind="místnosti"
        items={rooms.map((room) => {
          const reading = temperatures.find((item) => item.name === room);
          const temperature = formatTemperature(reading?.temperature);
          const setpoint = formatTemperature(reading?.setpoint);
          return {
            name: room,
            content: (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="sr-only">
                  Aktuální teplota: {temperature === "--" ? "nedostupná" : `${temperature} stupňů`},
                  požadovaná teplota: {setpoint === "--" ? "nedostupná" : `${setpoint} stupňů`}.
                </span>
                <span aria-hidden="true" className="text-4xl font-bold tracking-tight">
                  {temperature} °C
                </span>
                <span aria-hidden="true" className="text-lg text-muted">
                  / {setpoint} °C
                </span>
                <button
                  aria-label={`Zobrazit graf teploty místnosti ${room}`}
                  className="grid h-11 w-11 place-items-center rounded-full text-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                  onClick={() => setHistoryRoom(room)}
                  type="button"
                >
                  <ChartIcon />
                </button>
                <button
                  aria-label={`Nastavit teplotu místnosti ${room}`}
                  className="grid h-11 w-11 place-items-center rounded-full text-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                  onClick={() => { setSavedMessage(null); setSetpointRoom(room); }}
                  type="button"
                >
                  <svg aria-hidden="true" fill="none" height="22" viewBox="0 0 24 24" width="22">
                    <path d="M14 14.76V5a3 3 0 0 0-6 0v9.76a5 5 0 1 0 6 0ZM11 10v7m0 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
                  </svg>
                </button>
              </div>
            ),
          };
        })}
        label="Teploty místností"
        status={error && (
          <p className="mt-3 px-1 text-xs text-danger" role="status">
            {error}{" "}
            <a className="underline" href="/api/netatmo/connect">Připojit Netatmo</a>
          </p>
        )}
      />
      {savedMessage && <p className="mt-2 px-1 text-sm text-muted" role="status">{savedMessage}</p>}
      {historyRoom && <RoomHistory onClose={() => setHistoryRoom(null)} room={historyRoom} />}
      {setpointRoom && (
        <RoomSetpointDialog
          currentSetpoint={temperatures.find((item) => item.name === setpointRoom)?.setpoint ?? null}
          onClose={() => setSetpointRoom(null)}
          onSaved={() => {
            setSavedMessage(`Netatmo přijalo požadavek pro ${setpointRoom}. Změna se může projevit se zpožděním.`);
            setRefreshVersion((version) => version + 1);
          }}
          room={setpointRoom}
        />
      )}
    </CollapsibleSection>
  );
}
