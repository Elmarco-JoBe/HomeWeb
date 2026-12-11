import { randomUUID } from "node:crypto";
import { isCommandId, isHeatingMode } from "@/lib/heating-mode";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getClaims();
  if (authError || !auth?.claims) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const [mode, state] = await Promise.all([
    supabase.from("heating_mode").select("desired_mode, command_id").eq("id", 1).single(),
    supabase.from("heating_state").select("applied_mode, applied_command_id, last_seen_at").eq("id", 1).maybeSingle(),
  ]);
  if (mode.error || !mode.data || !isHeatingMode(mode.data.desired_mode) ||
    !isCommandId(mode.data.command_id) || state.error ||
    (state.data && !(
      state.data.applied_mode === null && state.data.applied_command_id === null ||
      isHeatingMode(state.data.applied_mode) && isCommandId(state.data.applied_command_id)
    ))) {
    console.error("Režim vytápění: načtení se nezdařilo.");
    return Response.json({ error: "Režim se nepodařilo načíst." }, { status: 500 });
  }
  return Response.json({
    desiredMode: mode.data.desired_mode,
    commandId: mode.data.command_id,
    appliedMode: state.data?.applied_mode ?? null,
    appliedCommandId: state.data?.applied_command_id ?? null,
    lastSeenAt: state.data?.last_seen_at ?? null,
  }, { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(request: Request) {
  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getClaims();
  if (authError || !auth?.claims) return Response.json({ error: "Unauthorized" }, { status: 401 });
  if (request.headers.get("origin") !== new URL(request.url).origin ||
    request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return Response.json({ error: "Neplatný požadavek." }, { status: 403 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return Response.json({ error: "Neplatný požadavek." }, { status: 400 });
  }
  if (!payload || typeof payload !== "object" || !("mode" in payload) || !isHeatingMode(payload.mode)) {
    return Response.json({ error: "Neplatný režim." }, { status: 400 });
  }

  try {
    const commandId = randomUUID();
    const { data, error } = await createAdminClient().from("heating_mode")
      .update({ desired_mode: payload.mode, command_id: commandId })
      .eq("id", 1).select("id").single();
    if (error || !data) throw new Error("Mode update failed");
    return Response.json({ ok: true, commandId }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Režim vytápění: uložení se nezdařilo.", error instanceof Error ? error.name : "Neznámá chyba");
    return Response.json({ error: "Uložení režimu se nepodařilo potvrdit. Zkontrolujte aktuální stav." }, { status: 500 });
  }
}
