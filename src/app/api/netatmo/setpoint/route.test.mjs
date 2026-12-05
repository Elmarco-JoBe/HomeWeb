import assert from "node:assert/strict";
import fs from "node:fs";
import Module from "node:module";
import path from "node:path";
import test from "node:test";
import ts from "typescript";

function load(filename, mocks) {
  const source = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const mod = new Module(filename);
  mod.filename = filename;
  mod.paths = Module._nodeModulePaths(path.dirname(filename));
  const nativeRequire = mod.require.bind(mod);
  mod.require = (id) => id in mocks ? mocks[id] : nativeRequire(id);
  mod._compile(source, filename);
  return mod.exports;
}

function setup({ authenticated = true, fail = false } = {}) {
  let writes = 0;
  let received;
  const validator = load(path.resolve("src", "lib", "room-setpoint.ts"), {
    "./room-names": { roomNames: ["Mary’s room"] },
  });
  const route = load(path.resolve("src", "app", "api", "netatmo", "setpoint", "route.ts"), {
    "@/lib/room-setpoint": validator,
    "@/lib/supabase/server": {
      createClient: async () => ({ auth: { getClaims: async () => ({
        data: authenticated ? { claims: { sub: "user" } } : null, error: null,
      }) } }),
    },
    "@/lib/netatmo-token-store": { getNetatmoAccessToken: async () => "test-token" },
    "@/lib/netatmo": { setRoomTemperature: async (...args) => {
      writes++;
      received = args;
      if (fail) throw new Error("failed");
    } },
  });
  return { post: route.POST, writes: () => writes, received: () => received };
}

function request(body, options = {}) {
  return new Request("https://home.example/api/netatmo/setpoint", {
    method: "POST",
    headers: { origin: options.origin ?? "https://home.example", "content-type": options.contentType ?? "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

test("requires authentication and same-origin JSON before any write", async () => {
  const input = { room: "Mary’s room", temperature: 21, endtime: Math.floor(Date.now() / 1000) + 3600 };
  const anonymous = setup({ authenticated: false });
  assert.equal((await anonymous.post(request(input))).status, 401);
  const api = setup();
  assert.equal((await api.post(request(input, { origin: "https://evil.example" }))).status, 403);
  assert.equal((await api.post(request(input, { contentType: "text/plain" }))).status, 403);
  assert.equal((await api.post(request("{"))).status, 400);
  assert.equal(api.writes(), 0);
});

test("rejects unknown rooms, invalid temperatures and invalid end times", async () => {
  const now = Math.floor(Date.now() / 1000);
  const valid = { room: "Mary’s room", temperature: 21, endtime: now + 3600 };
  const api = setup();
  for (const change of [
    { room: "unknown" }, { temperature: 4.5 }, { temperature: 30.5 }, { temperature: 21.1 },
    { temperature: "21" }, { endtime: now }, { endtime: now + 7 * 86400 + 10 }, { endtime: 1.5 },
  ]) {
    assert.equal((await api.post(request({ ...valid, ...change }))).status, 400);
  }
  assert.equal(api.writes(), 0);
});

test("writes only a valid request and reports unconfirmed writes", async () => {
  const originalHome = process.env.NETATMO_HOME_ID;
  const originalError = console.error;
  process.env.NETATMO_HOME_ID = "test-home";
  console.error = () => {};
  try {
    const endtime = Math.floor(Date.now() / 1000) + 3600;
    const input = { room: "Mary’s room", temperature: 21.5, endtime };
    const api = setup();
    const response = await api.post(request(input));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.deepEqual(api.received(), ["test-home", "test-token", "Mary’s room", 21.5, endtime]);
    assert.equal(api.writes(), 1);
    const failed = await setup({ fail: true }).post(request(input));
    assert.equal(failed.status, 502);
    assert.match((await failed.json()).error, /zkontrolujte stav/);
    delete process.env.NETATMO_HOME_ID;
    assert.equal((await setup().post(request(input))).status, 503);
  } finally {
    if (originalHome === undefined) delete process.env.NETATMO_HOME_ID;
    else process.env.NETATMO_HOME_ID = originalHome;
    console.error = originalError;
  }
});
