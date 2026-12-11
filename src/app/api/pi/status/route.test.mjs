import assert from "node:assert/strict";
import fs from "node:fs";
import Module from "node:module";
import path from "node:path";
import test from "node:test";
import ts from "typescript";

function setup({ authenticated = true, fail = false, throwError = false } = {}) {
  let written = null;
  const filename = path.resolve("src", "app", "api", "pi", "status", "route.ts");
  const source = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const mod = new Module(filename);
  mod.filename = filename;
  mod.paths = Module._nodeModulePaths(path.dirname(filename));
  const nativeRequire = mod.require.bind(mod);
  mod.require = (id) => {
    if (id === "@/lib/heating-mode" || id === "@/lib/pi-auth") {
      const sourceFile = path.resolve("src", "lib", id.endsWith("pi-auth") ? "pi-auth.ts" : "heating-mode.ts");
      const helper = new Module(sourceFile);
      helper.filename = sourceFile;
      helper.paths = Module._nodeModulePaths(path.dirname(sourceFile));
      helper._compile(ts.transpileModule(fs.readFileSync(sourceFile, "utf8"), {
        compilerOptions: { module: ts.ModuleKind.CommonJS },
      }).outputText, sourceFile);
      return helper.exports;
    }
    if (id === "@/lib/supabase/server") return {
      createClient: async () => ({
        auth: { getClaims: async () => ({ data: authenticated ? { claims: { sub: "user" } } : null, error: null }) },
        from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({
          data: fail ? null : { heat_pump_on: true, pump_heat_pump_on: false, pump_system_on: true, aux_heater_on: false, last_seen_at: "2026-12-07T12:00:00Z" },
          error: fail ? new Error("database failure") : null,
        }) }) }) }),
      }),
    };
    if (id === "@/lib/supabase/admin") return {
      createAdminClient: () => {
        if (throwError) throw new Error("configuration failure");
        return { from: () => ({ upsert: async (value) => {
          written = value;
          return { error: fail ? new Error("database failure") : null };
        } }) };
      },
    };
    return nativeRequire(id);
  };
  mod._compile(source, filename);
  return { get: mod.exports.GET, post: mod.exports.POST, written: () => written };
}

const token = "a".repeat(64);
const valid = { heatPump: true, pumpHeatPump: false, pumpSystem: true, auxHeater: false };

function request(payload, authorization = `Bearer ${token}`) {
  return new Request("https://example.test/api/pi/status", {
    method: "POST",
    headers: { authorization, "content-type": "application/json" },
    body: typeof payload === "string" ? payload : JSON.stringify(payload),
  });
}

test("requires a configured token, rejects unauthorized and invalid requests", async () => {
  const oldToken = process.env.HOMEWEB_PI_STATUS_TOKEN;
  const oldError = console.error;
  console.error = () => {};
  try {
    const api = setup();
    delete process.env.HOMEWEB_PI_STATUS_TOKEN;
    assert.equal((await api.post(request(valid))).status, 503);
    process.env.HOMEWEB_PI_STATUS_TOKEN = token;
    assert.equal((await api.post(request(valid, "Bearer wrong"))).status, 401);
    assert.equal((await api.post(request("{"))).status, 400);
    assert.equal((await api.post(request({ ...valid, heatPump: 1 }))).status, 400);
    assert.equal((await api.post(request({ ...valid, mode: "AUTO" }))).status, 400);
    assert.equal((await api.post(request({ ...valid, mode: "LOW TEMP", commandId: "7bf282bc-21a1-44db-a942-6a55226816ac" }))).status, 400);
    assert.equal(api.written(), null);
  } finally {
    if (oldToken === undefined) delete process.env.HOMEWEB_PI_STATUS_TOKEN;
    else process.env.HOMEWEB_PI_STATUS_TOKEN = oldToken;
    console.error = oldError;
  }
});

test("saves the reported states and reports database errors", async () => {
  const oldToken = process.env.HOMEWEB_PI_STATUS_TOKEN;
  const oldError = console.error;
  process.env.HOMEWEB_PI_STATUS_TOKEN = token;
  console.error = () => {};
  try {
    const api = setup();
    const before = Date.now();
    const response = await api.post(request(valid));
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true });
    assert.equal(response.headers.get("cache-control"), "no-store");
    const written = api.written();
    assert.deepEqual({ ...written, last_seen_at: null }, {
      id: 1, heat_pump_on: true, pump_heat_pump_on: false, pump_system_on: true, aux_heater_on: false, last_seen_at: null,
      applied_mode: null, applied_command_id: null,
    });
    assert.ok(Date.parse(written.last_seen_at) >= before);
    assert.ok(Date.parse(written.last_seen_at) <= Date.now());
    const commandId = "7bf282bc-21a1-44db-a942-6a55226816ac";
    for (const mode of ["ALL ON", "ALL OFF", "KAMNA"]) {
      assert.equal((await api.post(request({ ...valid, mode, commandId }))).status, 200);
      assert.equal(api.written().applied_mode, mode);
      assert.equal(api.written().applied_command_id, commandId);
    }
    assert.equal((await setup({ fail: true }).post(request(valid))).status, 500);
    assert.equal((await setup({ throwError: true }).post(request(valid))).status, 500);
  } finally {
    if (oldToken === undefined) delete process.env.HOMEWEB_PI_STATUS_TOKEN;
    else process.env.HOMEWEB_PI_STATUS_TOKEN = oldToken;
    console.error = oldError;
  }
});

test("only authenticated users can read the stored state", async () => {
  assert.equal((await setup({ authenticated: false }).get()).status, 401);
  const response = await setup().get();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual((await response.json()).status, {
    ...valid, lastSeenAt: "2026-12-07T12:00:00Z",
  });
});
