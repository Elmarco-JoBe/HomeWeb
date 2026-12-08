import { createClient } from "@/lib/supabase/server";
import { defaultSectionPreferences, isSectionKey } from "@/lib/section-preferences";

export async function GET() {
  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getClaims();
  const userId = auth?.claims?.sub;
  if (authError || !userId) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const { data, error } = await supabase
    .from("section_preferences")
    .select("section, expanded")
    .eq("user_id", userId);
  if (error) {
    console.error("Předvolby sekcí: načtení se nezdařilo.");
    return Response.json({ error: "Unable to load preferences" }, { status: 500 });
  }

  const preferences = { ...defaultSectionPreferences };
  for (const row of data) {
    if (!isSectionKey(row.section) || typeof row.expanded !== "boolean") {
      console.error("Předvolby sekcí: neplatná data.");
      return Response.json({ error: "Invalid preferences" }, { status: 500 });
    }
    preferences[row.section] = row.expanded;
  }
  return Response.json({ preferences }, { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(request: Request) {
  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getClaims();
  const userId = auth?.claims?.sub;
  if (authError || !userId) return Response.json({ error: "Unauthorized" }, { status: 401 });

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!payload || typeof payload !== "object" || !("section" in payload) ||
    !("expanded" in payload) || !isSectionKey(payload.section) || typeof payload.expanded !== "boolean") {
    return Response.json({ error: "Invalid preference" }, { status: 400 });
  }

  const { error } = await supabase.from("section_preferences").upsert(
    { user_id: userId, section: payload.section, expanded: payload.expanded },
    { onConflict: "user_id,section" },
  );
  if (error) {
    console.error("Předvolby sekcí: uložení se nezdařilo.");
    return Response.json({ error: "Unable to save preference" }, { status: 500 });
  }
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
