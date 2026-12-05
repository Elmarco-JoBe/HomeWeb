import assert from "node:assert/strict";
import test from "node:test";
import { getNetatmoRooms, getRoomTemperatureHistory, setRoomTemperature } from "./netatmo.ts";
import { roomNames } from "./room-names.ts";

function mockNetatmo(topology, status) {
  return async (url, options) => {
    assert.equal(url.searchParams.get("home_id"), "home-1");
    assert.equal(options.headers.Authorization, "Bearer test-token");
    const body = url.pathname.endsWith("/homesdata") ? topology : status;
    return Response.json({ body });
  };
}

test("matches the configured room names to Netatmo measurements", async () => {
  const rooms = [
    "Adam's room",
    "Mary’s room",
    "Parents kingdom",
    "Working room",
    "Living room",
    "Kitchen",
    "Bathroom",
    "Toilet",
  ].map((name, index) => ({ id: String(index), name }));
  const fetcher = mockNetatmo(
    { homes: [{ id: "home-1", rooms: [...rooms].reverse() }] },
    { home: { rooms: rooms.map((room, index) => ({ id: room.id, therm_measured_temperature: 20 + index })) } },
  );
  assert.deepEqual(await getNetatmoRooms("home-1", "test-token", roomNames, fetcher),
    rooms.map((room, index) => ({ name: room.name, temperature: 20 + index, setpoint: null })));
});

test("maps room IDs, measurements, missing values and zero", async () => {
  const fetcher = mockNetatmo(
    { homes: [{ id: "home-1", rooms: [{ id: "a", name: "Obývák" }, { id: "b", name: "WC" }] }] },
    { home: { rooms: [{ id: "b", therm_measured_temperature: 0 }, { id: "a", therm_measured_temperature: 21.3, therm_setpoint_temperature: 22 }] } },
  );
  assert.deepEqual(await getNetatmoRooms("home-1", "test-token", ["Obývák", "WC", "Kuchyň"], fetcher), [
    { name: "Obývák", temperature: 21.3, setpoint: 22 },
    { name: "WC", temperature: 0, setpoint: null },
    { name: "Kuchyň", temperature: null, setpoint: null },
  ]);
});

test("rejects ambiguous room mappings", async () => {
  const fetcher = mockNetatmo(
    { homes: [{ id: "home-1", rooms: [{ id: "a", name: "WC" }, { id: "b", name: "wc" }] }] },
    { home: { rooms: [] } },
  );
  await assert.rejects(getNetatmoRooms("home-1", "test-token", ["WC"], fetcher), /duplicate room names/);
});

test("rejects failed and malformed responses", async () => {
  const failed = async () => new Response(null, { status: 401 });
  await assert.rejects(getNetatmoRooms("home-1", "test-token", ["WC"], failed), /HTTP 401/);
  const malformed = mockNetatmo({ homes: [] }, { home: { rooms: [] } });
  await assert.rejects(getNetatmoRooms("home-1", "test-token", ["WC"], malformed), /invalid home data/);
});

test("loads the selected room's last 24 hours and preserves gaps", async () => {
  const now = 200000;
  const fetcher = async (url, options) => {
    assert.equal(options.headers.Authorization, "Bearer test-token");
    if (url.pathname.endsWith("/homesdata")) {
      return Response.json({ body: { homes: [{ id: "home-1", rooms: [{ id: "mary", name: "Mary’s room" }] }] } });
    }
    assert.equal(url.pathname, "/api/getroommeasure");
    assert.equal(url.searchParams.get("home_id"), "home-1");
    assert.equal(url.searchParams.get("room_id"), "mary");
    assert.equal(url.searchParams.get("scale"), "30min");
    assert.equal(url.searchParams.get("type"), "temperature");
    assert.equal(url.searchParams.get("date_begin"), String(now - 86400));
    assert.equal(url.searchParams.get("date_end"), String(now));
    assert.equal(url.searchParams.get("optimize"), "true");
    return Response.json({ body: [{ beg_time: now - 5400, step_time: 1800, value: [[20], [null], [0], [21]] }] });
  };
  assert.deepEqual(await getRoomTemperatureHistory("home-1", "test-token", "Mary’s room", fetcher, now), {
    from: now - 86400, to: now,
    points: [
      { time: now - 5400, temperature: 20 },
      { time: now - 3600, temperature: null },
      { time: now - 1800, temperature: 0 },
      { time: now, temperature: 21 },
    ],
  });
});

test("rejects missing rooms, malformed history, and overlapping blocks", async () => {
  const topology = { homes: [{ id: "home-1", rooms: [{ id: "a", name: "WC" }] }] };
  const fetcher = (body) => async (url) => Response.json({
    body: url.pathname.endsWith("/homesdata") ? topology : body,
  });
  await assert.rejects(getRoomTemperatureHistory("home-1", "test", "Kuchyň", fetcher([]), 200000), /room not found/);
  await assert.rejects(getRoomTemperatureHistory("home-1", "test", "WC", fetcher([{ beg_time: 199000, step_time: 1800, value: [["bad"]] }]), 200000), /invalid value/);
  const block = { beg_time: 199000, step_time: 1800, value: [[20]] };
  await assert.rejects(getRoomTemperatureHistory("home-1", "test", "WC", fetcher([block, block]), 200000), /duplicate time/);
  assert.deepEqual((await getRoomTemperatureHistory("home-1", "test", "WC", fetcher([]), 200000)).points, []);
});

test("sends a manual setpoint to the matched room with the selected end time", async () => {
  const endtime = Math.floor(Date.now() / 1000) + 3600;
  const calls = [];
  const fetcher = async (url, options) => {
    calls.push({ url: String(url), options });
    if (calls.length === 1) {
      return Response.json({ body: { homes: [{ id: "home-1", rooms: [{ id: "mary", name: "Mary’s room" }] }] } });
    }
    return Response.json({ status: "ok" });
  };
  await setRoomTemperature("home-1", "test-token", "Mary’s room", 21.5, endtime, fetcher);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].url, "https://api.netatmo.com/api/setroomthermpoint");
  assert.equal(calls[1].options.method, "POST");
  assert.equal(calls[1].options.headers.Authorization, "Bearer test-token");
  assert.deepEqual(Object.fromEntries(calls[1].options.body), {
    home_id: "home-1", room_id: "mary", mode: "manual", temp: "21.5", endtime: String(endtime),
  });
});

test("does not report success for expired requests or failed Netatmo responses", async () => {
  let writes = 0;
  const fetcher = (result) => async (url) => {
    if (String(url).includes("homesdata")) {
      return Response.json({ body: { homes: [{ id: "home-1", rooms: [{ id: "a", name: "WC" }] }] } });
    }
    writes++;
    return result;
  };
  const now = Math.floor(Date.now() / 1000);
  await assert.rejects(setRoomTemperature("home-1", "test", "WC", 20, now, fetcher(Response.json({ status: "ok" }))), /end time/);
  assert.equal(writes, 0);
  await assert.rejects(setRoomTemperature("home-1", "test", "WC", 20, now + 3600, fetcher(new Response(null, { status: 403 }))), /HTTP 403/);
  await assert.rejects(setRoomTemperature("home-1", "test", "WC", 20, now + 3600, fetcher(Response.json({ status: "error" }))), /invalid response/);
});
