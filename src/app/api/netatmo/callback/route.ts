import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { exchangeNetatmoToken, NETATMO_SCOPE, netatmoConfig } from "@/lib/netatmo-oauth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const cookieStore = await cookies();
  const saved = cookieStore.get("netatmo_oauth_state")?.value;
  cookieStore.set("netatmo_oauth_state", "", { path: "/api/netatmo", maxAge: 0 });

  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims) return new Response("Unauthorized", { status: 401 });

  try {
    const config = netatmoConfig();
    const url = new URL(request.url);
    const state = url.searchParams.get("state");
    const code = url.searchParams.get("code");
    const [expected, owner] = saved?.split(".") ?? [];
    if (
      url.origin !== new URL(config.redirectUri).origin ||
      data.claims.sub !== config.ownerId || owner !== config.ownerId ||
      !state || !expected || !/^[A-Za-z0-9_-]{43}$/.test(state) ||
      !/^[A-Za-z0-9_-]{43}$/.test(expected) ||
      !timingSafeEqual(Buffer.from(state), Buffer.from(expected)) || !code
    ) {
      return new Response("Autorizace Netatmo se nezdařila.", { status: 400 });
    }

    const tokens = await exchangeNetatmoToken(new URLSearchParams({
      grant_type: "authorization_code",
      client_id: config.clientId,
      client_secret: config.clientSecret,
      redirect_uri: config.redirectUri,
      scope: NETATMO_SCOPE,
      code,
    }));
    const { data: stored, error: storageError } = await createAdminClient().rpc("netatmo_store_authorization", {
      p_access_token: tokens.accessToken,
      p_refresh_token: tokens.refreshToken,
      p_expires_at: tokens.expiresAt,
    });
    if (storageError || stored !== true) throw new Error("Could not save Netatmo authorization");

    const response = NextResponse.redirect(new URL("/", config.redirectUri), 303);
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch {
    console.error("Netatmo OAuth: autorizace se nezdařila.");
    return new Response("Autorizace Netatmo se nezdařila. Zkuste připojení znovu.", { status: 502 });
  }
}
