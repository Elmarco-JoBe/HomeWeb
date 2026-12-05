import assert from "node:assert/strict";
import test from "node:test";
import { getCurrentWeather, getWeatherLocation } from "./weather.ts";

test("requires a complete and valid custom location", () => {
  assert.deepEqual(getWeatherLocation({}), { name: "Liberec", latitude: 50.76711, longitude: 15.05619 });
  assert.deepEqual(getWeatherLocation({ name: "Test", latitude: "0", longitude: "-12.5" }), {
    name: "Test", latitude: 0, longitude: -12.5,
  });
  assert.throws(() => getWeatherLocation({ name: "Test", latitude: "50" }), /not configured/);
  assert.throws(() => getWeatherLocation({ name: "Test", latitude: "91", longitude: "10" }), /coordinates/);
  assert.throws(() => getWeatherLocation({ name: "Test", latitude: "50", longitude: "NaN" }), /coordinates/);
});

test("requests and maps current Open-Meteo data", async () => {
  const location = getWeatherLocation({ name: "Test", latitude: "50", longitude: "14" });
  const fetcher = async (url, options) => {
    assert.equal(url.origin, "https://api.open-meteo.com");
    assert.equal(url.pathname, "/v1/forecast");
    assert.equal(url.searchParams.get("latitude"), "50");
    assert.equal(url.searchParams.get("current"), "temperature_2m,relative_humidity_2m,wind_speed_10m");
    assert.equal(url.searchParams.get("timeformat"), "unixtime");
    assert.equal(url.searchParams.get("wind_speed_unit"), "kmh");
    assert.equal(options.cache, "no-store");
    return Response.json({ current: {
      temperature_2m: -2.5, relative_humidity_2m: 89, wind_speed_10m: 0, time: 1796502600,
    } });
  };
  assert.deepEqual(await getCurrentWeather(location, fetcher), {
    location: "Test", temperature: -2.5, humidity: 89, windSpeed: 0, observedAt: "2026-12-05T20:30:00.000Z",
  });
});

test("rejects unsuccessful or malformed weather responses", async () => {
  const location = getWeatherLocation({});
  await assert.rejects(getCurrentWeather(location, async () => new Response(null, { status: 429 })), /HTTP 429/);
  const response = (current) => async () => Response.json({ current });
  await assert.rejects(getCurrentWeather(location, response(null)), /Invalid Open-Meteo response/);
  await assert.rejects(getCurrentWeather(location, response({
    temperature_2m: 1, relative_humidity_2m: 101, wind_speed_10m: 1, time: 1,
  })), /Invalid Open-Meteo values/);
  await assert.rejects(getCurrentWeather(location, response({
    temperature_2m: 1, relative_humidity_2m: 50, wind_speed_10m: -1, time: 1,
  })), /Invalid Open-Meteo values/);
});
