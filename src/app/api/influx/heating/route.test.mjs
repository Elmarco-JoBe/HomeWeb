import assert from "node:assert/strict";
import fs from "node:fs";
import Module from "node:module";
import path from "node:path";
import test from "node:test";
import ts from "typescript";

function setup({ authenticated, configured = true, fail = false }) {
  let queries = 0;
  const filename = path.resolve("src", "app", "api", "influx", "heating", "route.ts");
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
    if (id === "@/lib/influx") return {
      InfluxDataError: class InfluxDataError extends Error {},
      influxConfig: () => {
        if (!configured) throw new Error("not configured");
        return {};
      },
      loadHeatingTemperatures: async () => {
        queries++;
        if (fail) throw new Error("query failed");
        return [{ name: "TempAcuUpper", temperature: 42, measuredAt: "2026-12-05T12:00:00Z" }];
      },
    };
    return nativeRequire(id);
  };
  mod._compile(source, filename);
  return { get: mod.exports.GET, queries: () => queries };
}

test("requires authentication before querying InfluxDB", async () => {
  const api = setup({ authenticated: false });
  const response = await api.get();
  assert.equal(response.status, 401);
  assert.equal(api.queries(), 0);
});

test("returns the readings without caching for an authenticated user", async () => {
  const api = setup({ authenticated: true });
  const response = await api.get();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal((await response.json()).temperatures[0].temperature, 42);
  assert.equal(api.queries(), 1);
});

test("reports missing configuration and query failures", async () => {
  const originalError = console.error;
  console.error = () => {};
  try {
    const unconfigured = setup({ authenticated: true, configured: false });
    assert.equal((await unconfigured.get()).status, 503);
    assert.equal(unconfigured.queries(), 0);
    const failed = setup({ authenticated: true, fail: true });
    assert.equal((await failed.get()).status, 502);
  } finally {
    console.error = originalError;
  }
});
