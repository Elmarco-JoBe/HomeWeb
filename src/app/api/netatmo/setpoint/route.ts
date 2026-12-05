import { setRoomTemperature } from "@/lib/netatmo";
import { getNetatmoAccessToken } from "@/lib/netatmo-token-store";
import { isRoomSetpoint } from "@/lib/room-setpoint";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims) return Response.json({ error: "Pro nastavení teploty se přihlaste." }, { status: 401 });

  if (request.headers.get("origin") !== new URL(request.url).origin ||
    request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return Response.json({ error: "Neplatný požadavek." }, { status: 403 });
  }
  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return Response.json({ error: "Neplatný požadavek." }, { status: 400 });
  }
  if (!isRoomSetpoint(input, Math.floor(Date.now() / 1000))) {
    return Response.json({ error: "Neplatná místnost, teplota nebo čas ukončení." }, { status: 400 });
  }
  const homeId = process.env.NETATMO_HOME_ID;
  if (!homeId) return Response.json({ error: "Netatmo není nakonfigurováno." }, { status: 503 });

  try {
    const token = await getNetatmoAccessToken();
    await setRoomTemperature(homeId, token, input.room, input.temperature, input.endtime);
    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Netatmo: nastavení teploty se nezdařilo.", error instanceof Error ? error.name : "Neznámá chyba");
    return Response.json({ error: "Zápis se nepodařilo potvrdit. Před opakováním zkontrolujte stav v Netatmo." }, { status: 502 });
  }
}
