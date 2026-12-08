"use client";

import { useEffect, useState } from "react";
import { Carousel } from "@/app/carousel";
import { ChartIcon } from "@/app/chart-icon";
import { CollapsibleSection } from "@/app/collapsible-section";
import { HeatingHistory } from "@/app/heating-history";
import { heatingSensorNames, type HeatingTemperature } from "@/lib/heating-temperatures";

function isHeatingTemperatures(value: unknown): value is HeatingTemperature[] {
  if (!Array.isArray(value) || value.length !== heatingSensorNames.length) return false;
  const names = new Set<string>();
  return value.every((reading: unknown) => {
    if (!reading || typeof reading !== "object") return false;
    const item = reading as Record<string, unknown>;
    if (
      typeof item.name !== "string" ||
      !heatingSensorNames.some((name) => name === item.name) ||
      names.has(item.name)
    ) return false;
    names.add(item.name);
    return (item.temperature === null && item.measuredAt === null) ||
      (typeof item.temperature === "number" && Number.isFinite(item.temperature) &&
       typeof item.measuredAt === "string" && Number.isFinite(Date.parse(item.measuredAt)));
  });
}

export function HeatingTemperatures() {
  const [temperatures, setTemperatures] = useState<HeatingTemperature[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [historySensor, setHistorySensor] = useState<HeatingTemperature["name"] | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    async function refresh() {
      try {
        const response = await fetch("/api/influx/heating", { signal: controller.signal, cache: "no-store" });
        if (!response.ok) {
          setTemperatures(null);
          setError(response.status === 503
            ? "InfluxDB není nakonfigurováno."
            : "Teploty topného systému se nepodařilo načíst.");
          return;
        }
        const payload: unknown = await response.json();
        if (!payload || typeof payload !== "object" || !("temperatures" in payload) ||
          !isHeatingTemperatures(payload.temperatures)) {
          throw new Error("Neplatná odpověď serveru");
        }
        setTemperatures(payload.temperatures);
        setError(null);
      } catch (error) {
        if (!controller.signal.aborted) {
          console.error("Teploty topného systému se nepodařilo načíst.", error);
          setTemperatures(null);
          setError("Teploty topného systému se nepodařilo načíst.");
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

  const summary = (["TempAcuUpper", "TempAcuBottom"] as const).map((name) => {
    const temperature = temperatures?.find((item) => item.name === name)?.temperature;
    return temperature == null ? "-- °C" : `${temperature.toLocaleString("cs-CZ", { maximumFractionDigits: 1 })} °C`;
  }).join(" | ");

  return (
    <CollapsibleSection section="heating" title="Topení" summary={
      <span title={error ?? "Akumulační nádrž nahoře | dole"}>
        {summary}{error && <span className="ml-1" aria-label={error}>!</span>}
      </span>
    }>
      <Carousel
        itemKind="teploty"
        items={heatingSensorNames.map((name) => {
          const reading = temperatures?.find((item) => item.name === name);
          const temperature = reading?.temperature == null
            ? "--"
            : reading.temperature.toLocaleString("cs-CZ", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
          return {
            name,
            content: (
              <>
                <div className="mt-2 flex items-center gap-3">
                  <p className="text-4xl font-bold tracking-tight">{temperature} °C</p>
                  <button
                    aria-label={`Zobrazit graf ${name}`}
                    className="grid h-11 w-11 place-items-center rounded-full text-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                    onClick={() => setHistorySensor(name)}
                    type="button"
                  >
                    <ChartIcon />
                  </button>
                </div>
                {reading?.measuredAt ? (
                  <p className="mt-2 text-xs text-muted">
                    Naměřeno: <time dateTime={reading.measuredAt}>
                      {new Date(reading.measuredAt).toLocaleString("cs-CZ", { dateStyle: "short", timeStyle: "short" })}
                    </time>
                  </p>
                ) : temperatures && (
                  <p className="mt-2 text-xs text-muted">Za posledních 7 dní nejsou data.</p>
                )}
              </>
            ),
          };
        })}
        label="Teploty topného systému"
        status={error ? (
          <p className="mt-3 px-1 text-xs text-danger" role="status">{error}</p>
        ) : !temperatures ? (
          <p className="mt-3 px-1 text-xs text-muted" role="status">Načítání teplot topného systému…</p>
        ) : null}
      />
      {historySensor && <HeatingHistory name={historySensor} onClose={() => setHistorySensor(null)} />}
    </CollapsibleSection>
  );
}
