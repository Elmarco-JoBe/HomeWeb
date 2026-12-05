import assert from "node:assert/strict";
import fs from "node:fs";
import Module from "node:module";
import path from "node:path";
import test from "node:test";
import ts from "typescript";

function setup({ expiresAt, exchange }) {
  const state = {
    access_token: "old-access",
    refresh_token: "old-refresh",
    expires_at: expiresAt,
    refresh_lock: null,
    refresh_locked_until: null,
  };
  const database = {
    from() {
      let updates = null;
      let lock = null;
      let acquiring = false;
      const builder = {
        select() { return this; },
        update(value) { updates = value; return this; },
        eq(key, value) { if (key === "refresh_lock") lock = value; return this; },
        or() { acquiring = true; return this; },
        async maybeSingle() {
          if (!updates) return { data: { ...state }, error: null };
          if (acquiring && state.refresh_lock) return { data: null, error: null };
          if (lock && state.refresh_lock !== lock) return { data: null, error: null };
          Object.assign(state, updates);
          return { data: { ...state, id: 1 }, error: null };
        },
        then(resolve, reject) {
          return this.maybeSingle().then(resolve, reject);
        },
      };
      return builder;
    },
  };
  const filename = path.resolve("src", "lib", "netatmo-token-store.ts");
  const source = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const mod = new Module(filename);
  mod.filename = filename;
  mod.paths = Module._nodeModulePaths(path.dirname(filename));
  const nativeRequire = mod.require.bind(mod);
  mod.require = (id) => {
    if (id === "server-only") return {};
    if (id === "@/lib/supabase/admin") return { createAdminClient: () => database };
    if (id === "@/lib/netatmo-oauth") return {
      netatmoConfig: () => ({ clientId: "id", clientSecret: "secret" }),
      exchangeNetatmoToken: exchange,
    };
    return nativeRequire(id);
  };
  mod._compile(source, filename);
  return { state, getToken: mod.exports.getNetatmoAccessToken };
}

test("concurrent refreshes rotate the token once and save the new pair", async () => {
  let exchanges = 0;
  const { state, getToken } = setup({
    expiresAt: new Date(Date.now() - 1000).toISOString(),
    exchange: async (params) => {
      exchanges++;
      assert.equal(params.get("refresh_token"), "old-refresh");
      await new Promise((resolve) => setTimeout(resolve, 50));
      return { accessToken: "new-access", refreshToken: "new-refresh", expiresAt: new Date(Date.now() + 3600000).toISOString() };
    },
  });
  assert.deepEqual(await Promise.all([getToken(), getToken()]), ["new-access", "new-access"]);
  assert.equal(exchanges, 1);
  assert.equal(state.refresh_token, "new-refresh");
  assert.equal(state.refresh_lock, null);
});

test("a valid token is reused without refreshing", async () => {
  const { getToken } = setup({
    expiresAt: new Date(Date.now() + 3600000).toISOString(),
    exchange: async () => { throw new Error("unexpected refresh"); },
  });
  assert.equal(await getToken(), "old-access");
});

test("refresh failure releases the lock and does not replace tokens", async () => {
  const { state, getToken } = setup({
    expiresAt: new Date(Date.now() - 1000).toISOString(),
    exchange: async () => { throw new Error("refresh failed"); },
  });
  await assert.rejects(getToken(), /refresh failed/);
  assert.equal(state.refresh_token, "old-refresh");
  assert.equal(state.refresh_lock, null);
});
