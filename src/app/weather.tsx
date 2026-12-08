"use client";

import { useEffect, useState } from "react";
import { CollapsibleSection } from "@/app/collapsible-section";
import type { Weather } from "@/lib/weather";

function isWeather(value: unknown): value is Weather {
  if (!value || typeof value !== "object") return false;
  const weather = value as Record<string, unknown>;
  return typeof weather.location === "string" && weather.location.length > 0 &&
    typeof weather.temperature === "number" && Number.isFinite(weather.temperature) &&
    typeof weather.humidity === "number" && Number.isFinite(weather.humidity) &&
    weather.humidity >= 0 && weather.humidity <= 100 &&
    typeof weather.windSpeed === "number" && Number.isFinite(weather.windSpeed) && weather.windSpeed >= 0 &&
    typeof weather.observedAt === "string" && Number.isFinite(Date.parse(weather.observedAt));
}

function formatNumber(value: number, decimals: number) {
  return value.toLocaleString("cs-CZ", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

export function WeatherSection() {
  const [weather, setWeather] = useState<Weather | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    async function refresh() {
      try {
        const response = await fetch("/api/weather", { signal: controller.signal, cache: "no-store" });
        if (!response.ok) {
          setWeather(null);
          setError(response.status === 503
            ? "Lokalita počasí není správně nakonfigurována."
            : "Počasí se nepodařilo načíst.");
          return;
        }
        const payload: unknown = await response.json();
        if (!payload || typeof payload !== "object" || !("weather" in payload) || !isWeather(payload.weather)) {
          throw new Error("Neplatná odpověď serveru");
        }
        setWeather(payload.weather);
        setError(null);
      } catch (error) {
        if (!controller.signal.aborted) {
          console.error("Počasí se nepodařilo načíst.", error);
          setWeather(null);
          setError("Počasí se nepodařilo načíst.");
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
    <CollapsibleSection section="weather" title="Počasí" summary={
      <span title={error ?? "Venkovní teplota | vlhkost"}>
        {weather ? `${weather.temperature.toLocaleString("cs-CZ", { maximumFractionDigits: 1 })} °C | ${formatNumber(weather.humidity, 0)} %` : "-- °C | -- %"}
        {error && <span className="ml-1" aria-label={error}>!</span>}
      </span>
    }>
      {weather ? (
        <div className="mt-4 px-1">
          <p className="text-sm text-muted">{weather.location} (modelový odhad)</p>
          <dl className="mt-3 grid grid-cols-3 gap-2">
            <div>
              <dt className="text-xs text-muted">Teplota</dt>
              <dd className="mt-1 text-lg font-bold">{formatNumber(weather.temperature, 1)} °C</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Vlhkost</dt>
              <dd className="mt-1 text-lg font-bold">{formatNumber(weather.humidity, 0)} %</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Vítr</dt>
              <dd className="mt-1 text-lg font-bold">{formatNumber(weather.windSpeed, 1)} km/h</dd>
            </div>
          </dl>
          <p className="mt-3 text-xs text-muted">
            Stav k {new Date(weather.observedAt).toLocaleString("cs-CZ", { dateStyle: "short", timeStyle: "short" })}.
            {" "}Zaokrouhlená data:{" "}
            <a className="underline" href="https://open-meteo.com/">Open-Meteo</a>
            {" "}(<a className="underline" href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>).
          </p>
        </div>
      ) : (
        <p className={`mt-4 px-1 text-xs ${error ? "text-danger" : "text-muted"}`} role="status">
          {error ?? "Načítání počasí…"}
        </p>
      )}
    </CollapsibleSection>
  );
}
