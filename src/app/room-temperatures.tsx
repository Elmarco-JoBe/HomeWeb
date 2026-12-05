"use client";

import { useEffect, useRef, useState } from "react";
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
  const [activeRoom, setActiveRoom] = useState(0);
  const [temperatures, setTemperatures] = useState<RoomTemperature[]>([]);
  const [error, setError] = useState<string | null>(null);
  const carouselRef = useRef<HTMLDivElement>(null);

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

  function showRoom(index: number) {
    const carousel = carouselRef.current;
    if (carousel) {
      carousel.scrollTo({ left: index * carousel.clientWidth });
    }
  }

  return (
    <section
      aria-labelledby="room-temperatures-heading"
      aria-roledescription="karusel"
      className="rounded-[28px] border border-line/70 bg-surface px-4 py-5 shadow-[0_14px_38px_rgba(30,36,31,0.06)]"
    >
      <h2 className="px-1 text-lg font-semibold" id="room-temperatures-heading">
        Teploty místností
      </h2>
      <div
        className="mt-4 flex snap-x snap-mandatory overflow-x-auto scroll-smooth [scrollbar-width:none] motion-reduce:scroll-auto [&::-webkit-scrollbar]:hidden"
        onScroll={(event) => {
          const carousel = event.currentTarget;
          if (carousel.clientWidth > 0) {
            setActiveRoom(
              Math.max(0, Math.min(rooms.length - 1, Math.round(carousel.scrollLeft / carousel.clientWidth))),
            );
          }
        }}
        ref={carouselRef}
      >
        {rooms.map((room, index) => {
          const reading = temperatures.find((item) => item.name === room);
          const temperature = formatTemperature(reading?.temperature);
          const setpoint = formatTemperature(reading?.setpoint);
          return (
          <div
            aria-hidden={index !== activeRoom}
            className="w-full shrink-0 snap-start px-1"
            key={room}
          >
            <h3 className="text-base font-medium text-muted">{room}</h3>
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
          </div>
          );
        })}
      </div>
      {error && (
        <p className="mt-3 px-1 text-xs text-danger" role="status">
          {error}{" "}
          <a className="underline" href="/api/netatmo/connect">Připojit Netatmo</a>
        </p>
      )}
      <div aria-label="Výběr místnosti" className="mt-3 flex justify-center" role="group">
        {rooms.map((room, index) => (
          <button
            aria-current={index === activeRoom ? "true" : undefined}
            aria-label={`Zobrazit místnost ${room} (${index + 1} z ${rooms.length})`}
            className="grid h-10 w-8 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            key={room}
            onClick={() => showRoom(index)}
            type="button"
          >
            <span
              aria-hidden="true"
              className={`h-2.5 w-2.5 rounded-full ${index === activeRoom ? "bg-brand" : "bg-line"}`}
            />
          </button>
        ))}
      </div>
      <p aria-live="polite" className="sr-only">
        {rooms[activeRoom]}, {activeRoom + 1} z {rooms.length}
      </p>
    </section>
  );
}
