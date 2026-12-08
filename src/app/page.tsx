import { Suspense } from "react";
import { redirect } from "next/navigation";
import { HeatingModeStatus } from "@/app/heating-mode-status";
import { HeatingTemperatures } from "@/app/heating-temperatures";
import { RaspberryStatusProvider, RaspberryStatusIndicator, RaspberryOutputs } from "@/app/raspberry-status";
import { RoomTemperatures } from "@/app/room-temperatures";
import { SectionPreferencesProvider } from "@/app/section-preferences";
import { SignOutButton } from "@/app/sign-out-button";
import { WeatherSection } from "@/app/weather";
import { createClient } from "@/lib/supabase/server";

export default function Home() {
  return (
    <Suspense
      fallback={
        <main className="grid min-h-screen place-items-center bg-background px-4 text-muted">
          Načítání zabezpečeného dashboardu…
        </main>
      }
    >
      <HeatingDashboard />
    </Suspense>
  );
}

async function HeatingDashboard() {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;

  if (error || !claims) {
    redirect("/login");
  }

  return (
    <main className="min-h-screen bg-[radial-gradient(circle_at_top,_rgba(255,255,255,0.72),_transparent_38%),linear-gradient(180deg,_var(--background)_0%,_#e7dcc8_100%)] px-4 py-5 text-foreground sm:px-6">
      <RaspberryStatusProvider>
        <div className="mx-auto flex w-full max-w-md flex-col gap-4 pb-8">
          <header className="grid grid-cols-[1fr_auto_1fr] items-start gap-2">
            <RaspberryStatusIndicator />
            <HeatingModeStatus mode={null} />
            <div className="justify-self-end">
              <SignOutButton />
            </div>
          </header>

          <SectionPreferencesProvider>
            <RoomTemperatures />
            <HeatingTemperatures />
            <RaspberryOutputs />
            <WeatherSection />
          </SectionPreferencesProvider>
        </div>
      </RaspberryStatusProvider>
    </main>
  );
}
