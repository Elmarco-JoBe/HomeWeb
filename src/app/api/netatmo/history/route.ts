import { getRoomTemperatureHistory } from "@/lib/netatmo";
import { getNetatmoAccessToken } from "@/lib/netatmo-token-store";
import { roomNames } from "@/lib/room-names";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const name = new URL(request.url).searchParams.get("room");
  if (!name || !roomNames.some((room) => room === name)) {
    return Response.json({ error: "Neplatná místnost." }, { status: 400 });
  }
  const homeId = process.env.NETATMO_HOME_ID;
  if (!homeId) return Response.json({ error: "Netatmo není nakonfigurováno." }, { status: 503 });

  try {
    const token = await getNetatmoAccessToken();
    const history = await getRoomTemperatureHistory(homeId, token, name);
    return Response.json(history, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Netatmo: načtení historie se nezdařilo.", error instanceof Error ? error.name : "Neznámá chyba");
    return Response.json({ error: "Historii teplot se nepodařilo načíst." }, { status: 502 });
  }
}
