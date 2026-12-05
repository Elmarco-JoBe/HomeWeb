import assert from "node:assert/strict";
import fs from "node:fs";
import Module from "node:module";
import path from "node:path";
import test from "node:test";
import ts from "typescript";

function setup({ authenticated, configured = true, fail = false }) {
  let queries = 0;
  const filename = path.resolve("src", "app", "api", "weather", "route.ts");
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
    if (id === "@/lib/weather") return {
      getWeatherLocation: () => {
        if (!configured) throw new Error("invalid location");
        return { name: "Test", latitude: 50, longitude: 14 };
      },
      getCurrentWeather: async () => {
        queries++;
        if (fail) throw new Error("request failed");
        return { location: "Test", temperature: 1, humidity: 50, windSpeed: 2, observedAt: "2026-12-05T20:30:00Z" };
      },
    };
    return nativeRequire(id);
  };
  mod._compile(source, filename);
  return { get: mod.exports.GET, queries: () => queries };
}

test("requires authentication before requesting weather", async () => {
  const api = setup({ authenticated: false });
  assert.equal((await api.get()).status, 401);
  assert.equal(api.queries(), 0);
});

test("returns weather without caching for an authenticated user", async () => {
  const api = setup({ authenticated: true });
  const response = await api.get();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal((await response.json()).weather.temperature, 1);
  assert.equal(api.queries(), 1);
});

test("reports invalid location and provider failure", async () => {
  const originalError = console.error;
  console.error = () => {};
  try {
    const invalid = setup({ authenticated: true, configured: false });
    assert.equal((await invalid.get()).status, 503);
    assert.equal(invalid.queries(), 0);
    const failed = setup({ authenticated: true, fail: true });
    assert.equal((await failed.get()).status, 502);
  } finally {
    console.error = originalError;
  }
});
