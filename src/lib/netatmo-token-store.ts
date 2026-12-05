import "server-only";

import { randomUUID } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { exchangeNetatmoToken, netatmoConfig } from "@/lib/netatmo-oauth";

type StoredToken = {
  access_token: string;
  refresh_token: string;
  expires_at: string;
  refresh_locked_until: string | null;
};

function isStoredToken(value: unknown): value is StoredToken {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return typeof row.access_token === "string" && !!row.access_token
    && typeof row.refresh_token === "string" && !!row.refresh_token
    && typeof row.expires_at === "string" && Number.isFinite(Date.parse(row.expires_at))
    && (row.refresh_locked_until === null || typeof row.refresh_locked_until === "string");
}

export async function getNetatmoAccessToken(): Promise<string> {
  const config = netatmoConfig();
  const database = createAdminClient();
  const columns = "access_token,refresh_token,expires_at,refresh_locked_until";

  for (let attempt = 0; attempt < 6; attempt++) {
    const { data: current, error } = await database
      .from("netatmo_credentials").select(columns).eq("id", 1).maybeSingle();
    if (error || !isStoredToken(current)) throw new Error("Netatmo account is not connected");

    const locked = current.refresh_locked_until !== null && Date.parse(current.refresh_locked_until) > Date.now();
    if (!locked && Date.parse(current.expires_at) > Date.now() + 120_000) {
      return current.access_token;
    }

    const lock = randomUUID();
    const now = new Date();
    const { data: acquired, error: lockError } = await database
      .from("netatmo_credentials")
      .update({ refresh_lock: lock, refresh_locked_until: new Date(now.getTime() + 120_000).toISOString() })
      .eq("id", 1)
      .or(`refresh_locked_until.is.null,refresh_locked_until.lt.${now.toISOString()}`)
      .select(columns)
      .maybeSingle();
    if (lockError) throw new Error("Could not lock Netatmo credentials");
    if (!acquired) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      continue;
    }
    try {
      if (!isStoredToken(acquired)) throw new Error("Invalid Netatmo credentials");
      if (Date.parse(acquired.expires_at) > Date.now() + 120_000) {
        return acquired.access_token;
      }
      const tokens = await exchangeNetatmoToken(new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: acquired.refresh_token,
        client_id: config.clientId,
        client_secret: config.clientSecret,
      }));
      const { data: saved, error: saveError } = await database.from("netatmo_credentials")
        .update({
          access_token: tokens.accessToken,
          refresh_token: tokens.refreshToken,
          expires_at: tokens.expiresAt,
        })
        .eq("id", 1).eq("refresh_lock", lock).select("id").maybeSingle();
      if (saveError || !saved) throw new Error("Could not save refreshed Netatmo credentials; reconnect required");
      return tokens.accessToken;
    } finally {
      const { error: unlockError } = await database.from("netatmo_credentials")
        .update({ refresh_lock: null, refresh_locked_until: null })
        .eq("id", 1).eq("refresh_lock", lock);
      if (unlockError) console.error("Could not release Netatmo refresh lock");
    }
  }
  throw new Error("Netatmo token refresh is in progress");
}
