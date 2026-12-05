import assert from "node:assert/strict";
import fs from "node:fs";
import Module from "node:module";
import path from "node:path";
import test from "node:test";
import ts from "typescript";

function setup({ authenticated = true, fail = false } = {}) {
  let queries = 0;
  const filename = path.resolve("src", "app", "api", "netatmo", "history", "route.ts");
  const source = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const mod = new Module(filename);
  mod.filename = filename;
  mod.paths = Module._nodeModulePaths(path.dirname(filename));
  const nativeRequire = mod.require.bind(mod);
  mod.require = (id) => {
    if (id === "@/lib/supabase/server") return {
      createClient: async () => ({
        auth: { getClaims: async () => ({ data: authenticated ? { claims: { sub: "user" } } : null, error: null }) },
      }),
    };
    if (id === "@/lib/room-names") return { roomNames: ["Mary’s room"] };
    if (id === "@/lib/netatmo-token-store") return { getNetatmoAccessToken: async () => "test-token" };
    if (id === "@/lib/netatmo") return { getRoomTemperatureHistory: async (homeId, token, room) => {
      queries++;
      assert.equal(homeId, "test-home");
      assert.equal(token, "test-token");
      assert.equal(room, "Mary’s room");
      if (fail) throw new Error("failed");
      return { from: 1, to: 2, points: [] };
    } };
    return nativeRequire(id);
  };
  mod._compile(source, filename);
  return { get: mod.exports.GET, queries: () => queries };
}

test("requires authentication and validates the room before accessing Netatmo", async () => {
  const request = new Request("http://localhost/api/netatmo/history?room=bad");
  const anonymous = setup({ authenticated: false });
  assert.equal((await anonymous.get(request)).status, 401);
  const authenticated = setup();
  assert.equal((await authenticated.get(request)).status, 400);
  assert.equal(authenticated.queries(), 0);
});

test("returns uncached history and reports upstream failure", async () => {
  const oldHome = process.env.NETATMO_HOME_ID;
  const oldError = console.error;
  process.env.NETATMO_HOME_ID = "test-home";
  console.error = () => {};
  try {
    const request = new Request(`http://localhost/api/netatmo/history?${new URLSearchParams({ room: "Mary’s room" })}`);
    const api = setup();
    const response = await api.get(request);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.deepEqual(await response.json(), { from: 1, to: 2, points: [] });
    assert.equal(api.queries(), 1);
    assert.equal((await setup({ fail: true }).get(request)).status, 502);
    delete process.env.NETATMO_HOME_ID;
    assert.equal((await setup().get(request)).status, 503);
  } finally {
    if (oldHome === undefined) delete process.env.NETATMO_HOME_ID;
    else process.env.NETATMO_HOME_ID = oldHome;
    console.error = oldError;
  }
});
