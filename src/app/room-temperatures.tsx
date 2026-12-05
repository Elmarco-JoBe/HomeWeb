"use client";

import { useEffect, useState } from "react";
import { Carousel } from "@/app/carousel";
import { CollapsibleSection } from "@/app/collapsible-section";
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
  }, []);

  return (
    <CollapsibleSection title="Teploty místností">
      <Carousel
        itemKind="místnosti"
        items={rooms.map((room) => {
          const reading = temperatures.find((item) => item.name === room);
          const temperature = formatTemperature(reading?.temperature);
          const setpoint = formatTemperature(reading?.setpoint);
          return {
            name: room,
            content: (
              <p className="mt-2 flex items-baseline gap-2">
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
              </p>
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
    </CollapsibleSection>
  );
}
