import "server-only";

type ObjectValue = Record<string, unknown>;

function object(value: unknown): ObjectValue | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as ObjectValue
    : null;
}

function finiteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export async function getNetatmoRooms(
  homeId: string,
  token: string,
  roomNames: readonly string[],
  fetcher: typeof fetch = fetch,
) {
  async function get(endpoint: string): Promise<ObjectValue> {
    const url = new URL(`https://api.netatmo.com/api/${endpoint}`);
    url.searchParams.set("home_id", homeId);
    const response = await fetcher(url, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      throw new Error(`Netatmo ${endpoint}: HTTP ${response.status}`);
    }
    const json: unknown = await response.json();
    const body = object(object(json)?.body);
    if (!body) {
      throw new Error(`Netatmo ${endpoint}: invalid response`);
    }
    return body;
  }

  const [topology, status] = await Promise.all([get("homesdata"), get("homestatus")]);
  const homes = topology.homes;
  const home = Array.isArray(homes)
    ? homes.map(object).find((entry) => entry?.id === homeId)
    : undefined;
  const statusHome = object(status.home);
  if (!home || !Array.isArray(home.rooms) || !statusHome || !Array.isArray(statusHome.rooms)) {
    throw new Error("Netatmo: invalid home data");
  }

  const names = new Map<string, string>();
  for (const room of home.rooms) {
    const entry = object(room);
    if (typeof entry?.name !== "string" || typeof entry.id !== "string") {
      throw new Error("Netatmo: invalid room");
    }
    const key = entry.name.trim().toLocaleLowerCase("cs-CZ");
    if (names.has(key)) {
      throw new Error("Netatmo: duplicate room names");
    }
    names.set(key, entry.id);
  }
  const states = new Map<string, ObjectValue>();
  for (const room of statusHome.rooms) {
    const entry = object(room);
    if (typeof entry?.id !== "string" || states.has(entry.id)) {
      throw new Error("Netatmo: invalid room status");
    }
    states.set(entry.id, entry);
  }

  return roomNames.map((name) => {
    const id = names.get(name.toLocaleLowerCase("cs-CZ"));
    const state = id ? states.get(id) : undefined;
    return {
      name,
      temperature: finiteNumber(state?.therm_measured_temperature),
      setpoint: finiteNumber(state?.therm_setpoint_temperature),
    };
  });
}
