import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { NETATMO_SCOPE, netatmoConfig } from "@/lib/netatmo-oauth";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims) return new Response("Unauthorized", { status: 401 });

  try {
    const config = netatmoConfig();
    if (data.claims.sub !== config.ownerId) return new Response("Forbidden", { status: 403 });
    if (new URL(request.url).origin !== new URL(config.redirectUri).origin) {
      return new Response("Nesprávná adresa pro připojení Netatmo.", { status: 400 });
    }

    const state = randomBytes(32).toString("base64url");
    const url = new URL("https://api.netatmo.com/oauth2/authorize");
    url.search = new URLSearchParams({
      client_id: config.clientId,
      redirect_uri: config.redirectUri,
      scope: NETATMO_SCOPE,
      state,
    }).toString();
    const response = NextResponse.redirect(url);
    response.cookies.set("netatmo_oauth_state", `${state}.${config.ownerId}`, {
      httpOnly: true,
      secure: new URL(config.redirectUri).protocol === "https:",
      sameSite: "lax",
      path: "/api/netatmo",
      maxAge: 600,
    });
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch {
    console.error("Netatmo OAuth není nakonfigurováno.");
    return new Response("Připojení Netatmo není nakonfigurováno.", { status: 503 });
  }
}
