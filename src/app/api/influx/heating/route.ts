import { InfluxDataError, influxConfig, loadHeatingTemperatures } from "@/lib/influx";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  let config: ReturnType<typeof influxConfig>;
  try {
    config = influxConfig();
  } catch {
    console.error("InfluxDB: konfigurace není platná.");
    return Response.json({ error: "InfluxDB není nakonfigurováno." }, { status: 503 });
  }

  try {
    const temperatures = await loadHeatingTemperatures(config);
    return Response.json({ temperatures }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error(
      "InfluxDB: načtení teplot se nezdařilo.",
      error instanceof InfluxDataError ? error.message : error instanceof Error ? error.name : "Neznámá chyba",
    );
    return Response.json({ error: "Teploty topného systému se nepodařilo načíst." }, { status: 502 });
  }
}
