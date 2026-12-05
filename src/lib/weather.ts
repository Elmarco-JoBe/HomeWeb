import "server-only";

type WeatherLocation = {
  name: string;
  latitude: number;
  longitude: number;
};

export type Weather = {
  location: string;
  temperature: number;
  humidity: number;
  windSpeed: number;
  observedAt: string;
};

export function getWeatherLocation(config: {
  name?: string;
  latitude?: string;
  longitude?: string;
}): WeatherLocation {
  if (config.name === undefined && config.latitude === undefined && config.longitude === undefined) {
    return { name: "Liberec", latitude: 50.76711, longitude: 15.05619 };
  }
  const name = config.name?.trim();
  const latitudeText = config.latitude?.trim();
  const longitudeText = config.longitude?.trim();
  if (!name || !latitudeText || !longitudeText || name.length > 80) {
    throw new Error("Weather location is not configured");
  }
  const latitude = Number(latitudeText);
  const longitude = Number(longitudeText);
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
      !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    throw new Error("Invalid weather coordinates");
  }
  return { name, latitude, longitude };
}

export async function getCurrentWeather(
  location: WeatherLocation,
  fetcher: typeof fetch = fetch,
): Promise<Weather> {
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.search = new URLSearchParams({
    latitude: String(location.latitude),
    longitude: String(location.longitude),
    current: "temperature_2m,relative_humidity_2m,wind_speed_10m",
    temperature_unit: "celsius",
    wind_speed_unit: "kmh",
    timeformat: "unixtime",
  }).toString();
  const response = await fetcher(url, { cache: "no-store", signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`Open-Meteo HTTP ${response.status}`);
  const body: unknown = await response.json();
  if (!body || typeof body !== "object" || !("current" in body) ||
      !body.current || typeof body.current !== "object") {
    throw new Error("Invalid Open-Meteo response");
  }
  const current = body.current as Record<string, unknown>;
  const { temperature_2m: temperature, relative_humidity_2m: humidity, wind_speed_10m: windSpeed, time } = current;
  if (typeof temperature !== "number" || !Number.isFinite(temperature) ||
      typeof humidity !== "number" || !Number.isFinite(humidity) || humidity < 0 || humidity > 100 ||
      typeof windSpeed !== "number" || !Number.isFinite(windSpeed) || windSpeed < 0 ||
      typeof time !== "number" || !Number.isSafeInteger(time)) {
    throw new Error("Invalid Open-Meteo values");
  }
  const date = new Date(time * 1000);
  if (!Number.isFinite(date.getTime())) throw new Error("Invalid Open-Meteo time");
  return { location: location.name, temperature, humidity, windSpeed, observedAt: date.toISOString() };
}
