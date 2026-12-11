import assert from "node:assert/strict";
import fs from "node:fs";
import Module from "node:module";
import path from "node:path";
import test from "node:test";
import ts from "typescript";

function load(filename, mocks = {}) {
  const mod = new Module(filename);
  mod.filename = filename;
  mod.paths = Module._nodeModulePaths(path.dirname(filename));
  const nativeRequire = mod.require.bind(mod);
  mod.require = (id) => id in mocks ? mocks[id] : nativeRequire(id);
  mod._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText, filename);
  return mod.exports;
}

const modes = load(path.resolve("src", "lib", "heating-mode.ts"));
const piAuth = load(path.resolve("src", "lib", "pi-auth.ts"));
const token = "a".repeat(64);
const originalId = "7bf282bc-21a1-44db-a942-6a55226816ac";

function setup({ authenticated = true, failRead = false, failWrite = false } = {}) {
  let mode = { desired_mode: "AUTO", command_id: originalId };
  let applied = { applied_mode: "AUTO", applied_command_id: originalId, last_seen_at: "2026-12-11T12:00:00Z" };
  let writes = 0;
  function from() {
    return {
      select: () => ({ eq: () => ({
        single: async () => ({ data: failRead ? null : mode, error: failRead ? new Error("read") : null }),
        maybeSingle: async () => ({ data: failRead ? null : applied, error: failRead ? new Error("read") : null }),
      }) }),
      update: (value) => ({ eq: () => ({ select: () => ({ single: async () => {
        writes++;
        if (failWrite) return { data: null, error: new Error("write") };
        mode = value;
        return { data: { id: 1 }, error: null };
      } }) }) }),
    };
  }
  const mocks = {
    "@/lib/heating-mode": modes,
    "@/lib/pi-auth": piAuth,
    "@/lib/supabase/admin": { createAdminClient: () => ({ from }) },
    "@/lib/supabase/server": {
      createClient: async () => ({
        auth: { getClaims: async () => ({ data: authenticated ? { claims: { sub: "user" } } : null, error: null }) },
        from,
      }),
    },
  };
  return {
    browser: load(path.resolve("src", "app", "api", "heating-mode", "route.ts"), mocks),
    pi: load(path.resolve("src", "app", "api", "pi", "mode", "route.ts"), mocks),
    writes: () => writes,
    mode: () => mode,
    setApplied: (value) => { applied = value; },
  };
}

function write(body, { origin = "https://home.example", contentType = "application/json" } = {}) {
  return new Request("https://home.example/api/heating-mode", {
    method: "PUT",
    headers: { origin, "content-type": contentType },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function piRequest(authorization = `Bearer ${token}`) {
  return new Request("https://home.example/api/pi/mode", { headers: { authorization } });
}

test("requires a user and same-origin JSON, and rejects unsupported modes", async () => {
  assert.equal((await setup({ authenticated: false }).browser.PUT(write({ mode: "AUTO" }))).status, 401);
  const api = setup();
  assert.equal((await api.browser.PUT(write({ mode: "AUTO" }, { origin: "https://evil.example" }))).status, 403);
  assert.equal((await api.browser.PUT(write({ mode: "AUTO" }, { contentType: "text/plain" }))).status, 403);
  assert.equal((await api.browser.PUT(write("{"))).status, 400);
  for (const mode of ["LOW TEMP", "STOVE", null, 1]) {
    assert.equal((await api.browser.PUT(write({ mode }))).status, 400);
  }
  assert.equal(api.writes(), 0);
});

test("stores a unique command, separates desired and applied, and protects Pi reads", async () => {
  const oldToken = process.env.HOMEWEB_PI_STATUS_TOKEN;
  process.env.HOMEWEB_PI_STATUS_TOKEN = token;
  try {
    const api = setup();
    assert.equal((await setup({ authenticated: false }).browser.GET()).status, 401);
    assert.equal((await api.pi.GET(piRequest("Bearer invalid"))).status, 401);
    const response = await api.browser.PUT(write({ mode: "ALL ON" }));
    assert.equal(response.status, 200);
    const { commandId } = await response.json();
    assert.ok(modes.isCommandId(commandId));
    assert.notEqual(commandId, originalId);
    assert.deepEqual(api.mode(), { desired_mode: "ALL ON", command_id: commandId });
    const pi = await api.pi.GET(piRequest());
    assert.equal(pi.headers.get("cache-control"), "no-store");
    assert.deepEqual(await pi.json(), { mode: "ALL ON", commandId });
    const browser = await api.browser.GET();
    assert.deepEqual(await browser.json(), {
      desiredMode: "ALL ON", commandId, appliedMode: "AUTO",
      appliedCommandId: originalId, lastSeenAt: "2026-12-11T12:00:00Z",
    });
    const second = await api.browser.PUT(write({ mode: "AUTO" }));
    assert.notEqual((await second.json()).commandId, originalId);
    for (const mode of ["ALL OFF", "KAMNA"]) {
      const updated = await api.browser.PUT(write({ mode }));
      assert.equal(updated.status, 200);
      const { commandId: updatedId } = await updated.json();
      assert.deepEqual(await (await api.pi.GET(piRequest())).json(), { mode, commandId: updatedId });
      api.setApplied({ applied_mode: mode, applied_command_id: updatedId, last_seen_at: "2026-12-11T12:00:00Z" });
      const status = await (await api.browser.GET()).json();
      assert.equal(status.appliedMode, mode);
      assert.equal(status.appliedCommandId, updatedId);
    }
    api.setApplied(null);
    assert.equal((await api.browser.GET()).status, 200);
  } finally {
    if (oldToken === undefined) delete process.env.HOMEWEB_PI_STATUS_TOKEN;
    else process.env.HOMEWEB_PI_STATUS_TOKEN = oldToken;
  }
});

test("reports database failures and missing Pi configuration", async () => {
  const oldToken = process.env.HOMEWEB_PI_STATUS_TOKEN;
  const oldError = console.error;
  console.error = () => {};
  try {
    delete process.env.HOMEWEB_PI_STATUS_TOKEN;
    assert.equal((await setup().pi.GET(piRequest())).status, 503);
    process.env.HOMEWEB_PI_STATUS_TOKEN = token;
    assert.equal((await setup({ failRead: true }).pi.GET(piRequest())).status, 500);
    assert.equal((await setup({ failRead: true }).browser.GET()).status, 500);
    assert.equal((await setup({ failWrite: true }).browser.PUT(write({ mode: "AUTO" }))).status, 500);
  } finally {
    console.error = oldError;
    if (oldToken === undefined) delete process.env.HOMEWEB_PI_STATUS_TOKEN;
    else process.env.HOMEWEB_PI_STATUS_TOKEN = oldToken;
  }
});
