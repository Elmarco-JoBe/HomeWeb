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

async function netatmoGet(endpoint: string, params: URLSearchParams, token: string, fetcher: typeof fetch): Promise<unknown> {
  const url = new URL(`https://api.netatmo.com/api/${endpoint}`);
  url.search = params.toString();
  const response = await fetcher(url, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Netatmo ${endpoint}: HTTP ${response.status}`);
  const json: unknown = await response.json();
  const envelope = object(json);
  if (!envelope || !("body" in envelope)) throw new Error(`Netatmo ${endpoint}: invalid response`);
  return envelope.body;
}

function roomIds(topology: ObjectValue, homeId: string): Map<string, string> {
  const homes = topology.homes;
  const home = Array.isArray(homes)
    ? homes.map(object).find((entry) => entry?.id === homeId)
    : undefined;
  if (!home || !Array.isArray(home.rooms)) throw new Error("Netatmo: invalid home data");
  const names = new Map<string, string>();
  for (const room of home.rooms) {
    const entry = object(room);
    if (typeof entry?.name !== "string" || typeof entry.id !== "string") {
      throw new Error("Netatmo: invalid room");
    }
    const key = entry.name.trim().toLocaleLowerCase("cs-CZ");
    if (names.has(key)) throw new Error("Netatmo: duplicate room names");
    names.set(key, entry.id);
  }
  return names;
}

async function findRoomId(homeId: string, token: string, roomName: string, fetcher: typeof fetch): Promise<string> {
  const topology = object(await netatmoGet("homesdata", new URLSearchParams({ home_id: homeId }), token, fetcher));
  if (!topology) throw new Error("Netatmo homesdata: invalid response");
  const roomId = roomIds(topology, homeId).get(roomName.trim().toLocaleLowerCase("cs-CZ"));
  if (!roomId) throw new Error("Netatmo: room not found");
  return roomId;
}

export async function setRoomTemperature(
  homeId: string,
  token: string,
  roomName: string,
  temperature: number,
  endtime: number,
  fetcher: typeof fetch = fetch,
): Promise<void> {
  const roomId = await findRoomId(homeId, token, roomName, fetcher);
  if (endtime <= Math.floor(Date.now() / 1000)) throw new Error("Netatmo: end time has passed");
  const response = await fetcher("https://api.netatmo.com/api/setroomthermpoint", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      home_id: homeId,
      room_id: roomId,
      mode: "manual",
      temp: String(temperature),
      endtime: String(endtime),
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Netatmo setroomthermpoint: HTTP ${response.status}`);
  const json: unknown = await response.json();
  if (object(json)?.status !== "ok") throw new Error("Netatmo setroomthermpoint: invalid response");
}

export async function getNetatmoRooms(
  homeId: string,
  token: string,
  roomNames: readonly string[],
  fetcher: typeof fetch = fetch,
) {
  async function get(endpoint: string): Promise<ObjectValue> {
    const body = object(await netatmoGet(endpoint, new URLSearchParams({ home_id: homeId }), token, fetcher));
    if (!body) {
      throw new Error(`Netatmo ${endpoint}: invalid response`);
    }
    return body;
  }

  const [topology, status] = await Promise.all([get("homesdata"), get("homestatus")]);
  const names = roomIds(topology, homeId);
  const statusHome = object(status.home);
  if (!statusHome || !Array.isArray(statusHome.rooms)) {
    throw new Error("Netatmo: invalid home data");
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

export async function getRoomTemperatureHistory(
  homeId: string,
  token: string,
  roomName: string,
  fetcher: typeof fetch = fetch,
  now: number = Math.floor(Date.now() / 1000),
) {
  const roomId = await findRoomId(homeId, token, roomName, fetcher);
  const from = now - 24 * 60 * 60;
  const body = await netatmoGet("getroommeasure", new URLSearchParams({
    home_id: homeId,
    room_id: roomId,
    type: "temperature",
    scale: "30min",
    date_begin: String(from),
    date_end: String(now),
    optimize: "true",
  }), token, fetcher);
  if (!Array.isArray(body)) throw new Error("Netatmo getroommeasure: invalid response");
  const points: { time: number; temperature: number | null }[] = [];
  for (const block of body) {
    const entry = object(block);
    if (!entry || !Number.isSafeInteger(entry.beg_time) || !Number.isSafeInteger(entry.step_time) ||
      typeof entry.beg_time !== "number" || typeof entry.step_time !== "number" || entry.step_time <= 0 ||
      !Array.isArray(entry.value)) {
      throw new Error("Netatmo getroommeasure: invalid block");
    }
    for (const [index, value] of entry.value.entries()) {
      const time = entry.beg_time + index * entry.step_time;
      if (!Number.isSafeInteger(time)) throw new Error("Netatmo getroommeasure: invalid time");
      if (value !== null && (!Array.isArray(value) || value.length !== 1 ||
        (value[0] !== null && finiteNumber(value[0]) === null))) {
        throw new Error("Netatmo getroommeasure: invalid value");
      }
      if (time >= from && time <= now) points.push({ time, temperature: value === null ? null : value[0] });
    }
  }
  points.sort((a, b) => a.time - b.time);
  if (points.some((point, index) => index > 0 && point.time === points[index - 1].time)) {
    throw new Error("Netatmo getroommeasure: duplicate time");
  }
  return { from, to: now, points };
}
