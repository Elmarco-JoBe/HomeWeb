import { isCommandId, isHeatingMode } from "@/lib/heating-mode";
import { hasValidPiToken, isPiTokenConfigured } from "@/lib/pi-auth";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET(request: Request) {
  if (!isPiTokenConfigured()) {
    console.error("Raspberry Pi: token není nakonfigurován.");
    return Response.json({ error: "Pi access is not configured" }, { status: 503 });
  }
  if (!hasValidPiToken(request)) return Response.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { data, error } = await createAdminClient().from("heating_mode")
      .select("desired_mode, command_id").eq("id", 1).single();
    if (error || !data || !isHeatingMode(data.desired_mode) || !isCommandId(data.command_id)) {
      console.error("Raspberry Pi: načtení režimu se nezdařilo.");
      return Response.json({ error: "Unable to load mode" }, { status: 500 });
    }
    return Response.json({ mode: data.desired_mode, commandId: data.command_id }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("Raspberry Pi: načtení režimu se nezdařilo.", error instanceof Error ? error.name : "Neznámá chyba");
    return Response.json({ error: "Unable to load mode" }, { status: 500 });
  }
}
