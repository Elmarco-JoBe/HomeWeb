import assert from "node:assert/strict";
import test from "node:test";
import { getNetatmoRooms } from "./netatmo.ts";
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
