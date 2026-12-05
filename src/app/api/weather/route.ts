import { getCurrentWeather, getWeatherLocation } from "@/lib/weather";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  let location: ReturnType<typeof getWeatherLocation>;
  try {
    location = getWeatherLocation({
      name: process.env.WEATHER_LOCATION,
      latitude: process.env.WEATHER_LATITUDE,
      longitude: process.env.WEATHER_LONGITUDE,
    });
  } catch {
    console.error("Počasí: lokalita není správně nakonfigurována.");
    return Response.json({ error: "Lokalita počasí není správně nakonfigurována." }, { status: 503 });
  }

  try {
    const weather = await getCurrentWeather(location);
    return Response.json({ weather }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Počasí: načtení se nezdařilo.", error instanceof Error ? error.name : "Neznámá chyba");
    return Response.json({ error: "Počasí se nepodařilo načíst." }, { status: 502 });
  }
}
