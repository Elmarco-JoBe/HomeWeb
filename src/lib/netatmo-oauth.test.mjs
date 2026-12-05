import assert from "node:assert/strict";
import test from "node:test";
import { exchangeNetatmoToken } from "./netatmo-oauth.ts";

test("exchanges and validates rotating tokens", async () => {
  const fetcher = async (url, options) => {
    assert.equal(url, "https://api.netatmo.com/oauth2/token");
    assert.equal(options.method, "POST");
    assert.equal(options.body.get("grant_type"), "refresh_token");
    return Response.json({ access_token: "new-access", refresh_token: "new-refresh", expires_in: 10800 });
  };
  const result = await exchangeNetatmoToken(new URLSearchParams({ grant_type: "refresh_token" }), fetcher);
  assert.equal(result.accessToken, "new-access");
  assert.equal(result.refreshToken, "new-refresh");
  assert.ok(Date.parse(result.expiresAt) > Date.now());
});

test("rejects unsuccessful or malformed token responses", async () => {
  await assert.rejects(exchangeNetatmoToken(new URLSearchParams(), async () => new Response(null, { status: 401 })));
  await assert.rejects(exchangeNetatmoToken(new URLSearchParams(), async () => Response.json({
    access_token: "access", refresh_token: "", expires_in: 10800,
  })));
});
