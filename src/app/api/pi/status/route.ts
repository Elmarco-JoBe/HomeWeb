import { NextResponse } from "next/server";
import { isCommandId, isHeatingMode, type HeatingMode } from "@/lib/heating-mode";
import { hasValidPiToken, isPiTokenConfigured } from "@/lib/pi-auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

type RelayStatus = {
  heatPump: boolean;
  pumpHeatPump: boolean;
  pumpSystem: boolean;
  auxHeater: boolean;
  mode?: HeatingMode;
  commandId?: string;
};

function isRelayStatus(payload: unknown): payload is RelayStatus {
  if (typeof payload !== "object" || payload === null) {
    return false;
  }

  const value = payload as Record<string, unknown>;
  return ["heatPump", "pumpHeatPump", "pumpSystem", "auxHeater"].every(
    (key) => typeof value[key] === "boolean",
  ) && (value.mode === undefined && value.commandId === undefined ||
    isHeatingMode(value.mode) && isCommandId(value.commandId));
}

export async function GET() {
  const supabase = await createClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();

  if (claimsError || !claimsData?.claims) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data, error } = await supabase
    .from("heating_state")
    .select("heat_pump_on, pump_heat_pump_on, pump_system_on, aux_heater_on, last_seen_at")
    .eq("id", 1)
    .maybeSingle();

  if (error) {
    console.error("Raspberry Pi: načtení stavu z databáze se nezdařilo.");
    return NextResponse.json({ error: "Unable to load heating status" }, { status: 500 });
  }

  return NextResponse.json(
    {
      status: data
        ? {
            heatPump: data.heat_pump_on,
            pumpHeatPump: data.pump_heat_pump_on,
            pumpSystem: data.pump_system_on,
            auxHeater: data.aux_heater_on,
            lastSeenAt: data.last_seen_at,
          }
        : null,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  if (!isPiTokenConfigured()) {
    console.error("Raspberry Pi: token není nakonfigurován.");
    return NextResponse.json({ error: "Pi reporting is not configured" }, { status: 503 });
  }

  if (!hasValidPiToken(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (!isRelayStatus(payload)) {
    return NextResponse.json({ error: "Invalid relay status" }, { status: 400 });
  }

  try {
    const supabase = createAdminClient();
    const { error } = await supabase.from("heating_state").upsert(
      {
        id: 1,
        heat_pump_on: payload.heatPump,
        pump_heat_pump_on: payload.pumpHeatPump,
        pump_system_on: payload.pumpSystem,
        aux_heater_on: payload.auxHeater,
        applied_mode: payload.mode ?? null,
        applied_command_id: payload.commandId ?? null,
        last_seen_at: new Date().toISOString(),
      },
      { onConflict: "id" },
    );

    if (error) {
      console.error("Raspberry Pi: uložení stavu do databáze se nezdařilo.");
      return NextResponse.json({ error: "Unable to save heating status" }, { status: 500 });
    }
  } catch (error) {
    console.error("Raspberry Pi: uložení stavu se nezdařilo.", error instanceof Error ? error.name : "Neznámá chyba");
    return NextResponse.json({ error: "Unable to save heating status" }, { status: 500 });
  }

  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}