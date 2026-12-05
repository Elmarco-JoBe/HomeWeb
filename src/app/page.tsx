import { Suspense } from "react";
import { redirect } from "next/navigation";
import { HeatingModeStatus } from "@/app/heating-mode-status";
import { HeatingTemperatures } from "@/app/heating-temperatures";
import { RoomTemperatures } from "@/app/room-temperatures";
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
      <div className="mx-auto flex w-full max-w-md flex-col gap-4 pb-8">
        <header className="grid grid-cols-[1fr_auto_1fr] items-start gap-2">
          <div className="flex min-w-0 items-center gap-3">
            <span
              aria-label="Raspberry Pi: propojení se připravuje"
              className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line bg-surface text-brand"
              role="img"
              title="Raspberry Pi: propojení se připravuje"
            >
              <svg
                aria-hidden="true"
                className="h-6 w-6"
                fill="none"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="1.75"
                viewBox="0 0 24 24"
              >
                <path d="M12 7c-1-2-3-3-5-3 0 2 1 4 3 5M12 7c1-2 3-3 5-3 0 2-1 4-3 5" />
                <circle cx="8" cy="11" r="2" />
                <circle cx="12" cy="11" r="2" />
                <circle cx="16" cy="11" r="2" />
                <circle cx="10" cy="15" r="2" />
                <circle cx="14" cy="15" r="2" />
                <path d="M10 19c.6.7 1.3 1 2 1s1.4-.3 2-1" />
              </svg>
            </span>
            <span
              className="rounded bg-surface px-1.5 py-0.5 text-sm font-semibold text-danger"
              title="Žádná data z Raspberry Pi"
            >
              <span className="sr-only">Žádná data z Raspberry Pi</span>
              <span aria-hidden="true">---</span>
            </span>
          </div>
          <HeatingModeStatus mode={null} />
          <div className="justify-self-end">
            <SignOutButton />
          </div>
        </header>

        <RoomTemperatures />
        <HeatingTemperatures />
        <WeatherSection />
      </div>
    </main>
  );
}
