import { getNetatmoRooms } from "@/lib/netatmo";
import { getNetatmoAccessToken } from "@/lib/netatmo-token-store";
import { roomNames } from "@/lib/room-names";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const homeId = process.env.NETATMO_HOME_ID;
  if (!homeId) {
    return Response.json({ error: "Netatmo není nakonfigurováno." }, { status: 503 });
  }

  try {
    const token = await getNetatmoAccessToken();
    const rooms = await getNetatmoRooms(homeId, token, roomNames);
    return Response.json({ rooms }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Netatmo: načtení teplot se nezdařilo.", error instanceof Error ? error.name : "Neznámá chyba");
    return Response.json({ error: "Teploty z Netatmo se nepodařilo načíst." }, { status: 502 });
  }
}
