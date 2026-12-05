import assert from "node:assert/strict";
import fs from "node:fs";
import Module from "node:module";
import path from "node:path";
import test from "node:test";
import ts from "typescript";
import { NETATMO_SCOPE } from "../../../../lib/netatmo-oauth.ts";

function setup({ state, user = "owner" }) {
  let saved = `${state}.owner`;
  let exchanges = 0;
  let stored = 0;
  const filename = path.resolve("src", "app", "api", "netatmo", "callback", "route.ts");
  const source = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const mod = new Module(filename);
  mod.filename = filename;
  mod.paths = Module._nodeModulePaths(path.dirname(filename));
  const nativeRequire = mod.require.bind(mod);
  mod.require = (id) => {
    if (id === "next/headers") return {
      cookies: async () => ({
        get: () => saved ? { value: saved } : undefined,
        set: () => { saved = ""; },
      }),
    };
    if (id === "next/server") return {
      NextResponse: { redirect: (url, status) => new Response(null, { status, headers: { location: String(url) } }) },
    };
    if (id === "@/lib/netatmo-oauth") return {
      NETATMO_SCOPE,
      netatmoConfig: () => ({
        ownerId: "owner", clientId: "id", clientSecret: "secret",
        redirectUri: "https://example.test/api/netatmo/callback",
      }),
      exchangeNetatmoToken: async (params) => {
        assert.equal(params.get("scope"), "read_thermostat write_thermostat");
        exchanges++;
        return { accessToken: "access", refreshToken: "refresh", expiresAt: "2030-01-01T00:00:00Z" };
      },
    };
    if (id === "@/lib/supabase/admin") return {
      createAdminClient: () => ({
        rpc: async (name, args) => {
          assert.equal(name, "netatmo_store_authorization");
          assert.equal(args.p_refresh_token, "refresh");
          stored++;
          return { data: true, error: null };
        },
      }),
    };
    if (id === "@/lib/supabase/server") return {
      createClient: async () => ({
        auth: { getClaims: async () => ({ data: { claims: { sub: user } }, error: null }) },
      }),
    };
    return nativeRequire(id);
  };
  mod._compile(source, filename);
  return {
    GET: mod.exports.GET,
    counts: () => ({ exchanges, stored }),
  };
}

test("callback rejects invalid state and unauthorized owner without exchanging tokens", async () => {
  const state = "a".repeat(43);
  const invalidState = setup({ state });
  const bad = await invalidState.GET(new Request(`https://example.test/api/netatmo/callback?state=${"b".repeat(43)}&code=code`));
  assert.equal(bad.status, 400);
  assert.deepEqual(invalidState.counts(), { exchanges: 0, stored: 0 });

  const wrongOwner = setup({ state, user: "other" });
  const forbidden = await wrongOwner.GET(new Request(`https://example.test/api/netatmo/callback?state=${state}&code=code`));
  assert.equal(forbidden.status, 400);
  assert.deepEqual(wrongOwner.counts(), { exchanges: 0, stored: 0 });
});

test("callback stores a validated authorization once and rejects replay", async () => {
  const state = "a".repeat(43);
  const callback = setup({ state });
  const url = `https://example.test/api/netatmo/callback?state=${state}&code=code`;
  const response = await callback.GET(new Request(url));
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("location"), "https://example.test/");
  assert.deepEqual(callback.counts(), { exchanges: 1, stored: 1 });
  assert.equal((await callback.GET(new Request(url))).status, 400);
  assert.deepEqual(callback.counts(), { exchanges: 1, stored: 1 });
});
