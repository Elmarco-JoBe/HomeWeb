import assert from "node:assert/strict";
import fs from "node:fs";
import Module from "node:module";
import path from "node:path";
import test from "node:test";
import ts from "typescript";
import { NETATMO_SCOPE } from "../../../../lib/netatmo-oauth.ts";

test("authorization requests read and write thermostat permissions", async () => {
  const filename = path.resolve("src", "app", "api", "netatmo", "connect", "route.ts");
  const source = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const mod = new Module(filename);
  mod.filename = filename;
  mod.paths = Module._nodeModulePaths(path.dirname(filename));
  const nativeRequire = mod.require.bind(mod);
  let stateCookie;
  mod.require = (id) => {
    if (id === "next/server") return {
      NextResponse: {
        redirect: (url) => {
          const response = new Response(null, { status: 307, headers: { location: String(url) } });
          response.cookies = { set: (...args) => { stateCookie = args; } };
          return response;
        },
      },
    };
    if (id === "@/lib/netatmo-oauth") return {
      NETATMO_SCOPE,
      netatmoConfig: () => ({ ownerId: "owner", clientId: "id", redirectUri: "https://example.test/api/netatmo/callback" }),
    };
    if (id === "@/lib/supabase/server") return {
      createClient: async () => ({
        auth: { getClaims: async () => ({ data: { claims: { sub: "owner" } }, error: null }) },
      }),
    };
    return nativeRequire(id);
  };
  mod._compile(source, filename);
  const response = await mod.exports.GET(new Request("https://example.test/api/netatmo/connect"));
  const location = new URL(response.headers.get("location"));
  assert.equal(location.origin, "https://api.netatmo.com");
  assert.equal(location.searchParams.get("scope"), "read_thermostat write_thermostat");
  assert.ok(stateCookie[1].startsWith(`${location.searchParams.get("state")}.`));
});
