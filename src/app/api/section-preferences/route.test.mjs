import assert from "node:assert/strict";
import fs from "node:fs";
import Module from "node:module";
import path from "node:path";
import test from "node:test";
import ts from "typescript";

function compile(filename, overrides = {}) {
  const source = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const mod = new Module(filename);
  mod.filename = filename;
  mod.paths = Module._nodeModulePaths(path.dirname(filename));
  const nativeRequire = mod.require.bind(mod);
  mod.require = (id) => id in overrides ? overrides[id] : nativeRequire(id);
  mod._compile(source, filename);
  return mod.exports;
}

function setup({ user = "user-a", fail = false, rows = [] } = {}) {
  const preferences = compile(path.resolve("src", "lib", "section-preferences.ts"));
  const api = compile(path.resolve("src", "app", "api", "section-preferences", "route.ts"), {
    "@/lib/section-preferences": preferences,
    "@/lib/supabase/server": {
      createClient: async () => ({
        auth: { getClaims: async () => ({ data: user ? { claims: { sub: user } } : null, error: null }) },
        from: () => ({
          select: () => ({ eq: async (_field, id) => ({
            data: rows.filter((row) => row.user_id === id),
            error: fail ? new Error("database failure") : null,
          }) }),
          upsert: async (value) => {
            if (fail) return { error: new Error("database failure") };
            const index = rows.findIndex((row) => row.user_id === value.user_id && row.section === value.section);
            if (index >= 0) rows[index] = value;
            else rows.push(value);
            return { error: null };
          },
        }),
      }),
    },
  });
  return api;
}

function request(payload) {
  return new Request("https://example.test/api/section-preferences", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: typeof payload === "string" ? payload : JSON.stringify(payload),
  });
}

test("persists individual section preferences separately for each user", async () => {
  const rows = [];
  const first = setup({ rows });
  const second = setup({ user: "user-b", rows });
  const empty = await first.GET();
  assert.equal(empty.headers.get("cache-control"), "no-store");
  assert.deepEqual((await empty.json()).preferences, { rooms: false, heating: false, weather: false, outputs: false });
  assert.equal((await first.PUT(request({ section: "rooms", expanded: true }))).status, 200);
  assert.equal((await first.PUT(request({ section: "weather", expanded: true }))).status, 200);
  assert.equal((await second.PUT(request({ section: "outputs", expanded: true }))).status, 200);
  assert.deepEqual((await (await first.GET()).json()).preferences, { rooms: true, heating: false, weather: true, outputs: false });
  assert.deepEqual((await (await second.GET()).json()).preferences, { rooms: false, heating: false, weather: false, outputs: true });
  assert.equal((await first.PUT(request({ section: "rooms", expanded: false }))).status, 200);
  assert.equal((await (await first.GET()).json()).preferences.rooms, false);
});

test("rejects unauthorized and invalid requests and reports database errors", async () => {
  const anonymous = setup({ user: null });
  assert.equal((await anonymous.GET()).status, 401);
  assert.equal((await anonymous.PUT(request({ section: "rooms", expanded: true }))).status, 401);
  const api = setup();
  assert.equal((await api.PUT(request("{"))).status, 400);
  assert.equal((await api.PUT(request({ section: "other", expanded: true }))).status, 400);
  assert.equal((await api.PUT(request({ section: "rooms", expanded: 1 }))).status, 400);
  const oldError = console.error;
  console.error = () => {};
  try {
    const failing = setup({ fail: true });
    assert.equal((await failing.GET()).status, 500);
    assert.equal((await failing.PUT(request({ section: "rooms", expanded: true }))).status, 500);
  } finally {
    console.error = oldError;
  }
});
