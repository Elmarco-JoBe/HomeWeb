"use client";

import { useEffect, useRef } from "react";
import type { HeatingTemperature } from "@/lib/heating-temperatures";

export function HeatingHistory({ name, onClose }: {
  name: HeatingTemperature["name"];
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const panel = name === "TempSystemDirect" ? "panel-2" : "panel-1";
  const query = "from=now-24h&to=now&timezone=browser&refresh=5m&orgId=1";
  const dashboardUrl = `https://bednarhome.grafana.net/d/pef7hl9/details?${query}&viewPanel=${panel}`;
  const embedUrl = `https://bednarhome.grafana.net/d-solo/pef7hl9/details?${query}&panelId=${panel}&theme=dark`;

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

  return (
    <dialog
      aria-labelledby="heating-history-title"
      className="m-auto w-[min(94vw,52rem)] rounded-2xl bg-surface p-5 text-foreground shadow-xl backdrop:bg-black/60 sm:p-6"
      onClose={onClose}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          dialog.current?.close();
        }
      }}
      ref={dialog}
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold" id="heating-history-title">Historie teploty: {name}</h2>
          <p className="mt-1 text-sm text-muted">Grafana · posledních 24 hodin</p>
        </div>
        <button aria-label="Zavřít graf" className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-2xl focus-visible:outline-2 focus-visible:outline-brand" onClick={() => dialog.current?.close()} type="button">×</button>
      </div>
      <iframe
        className="mt-4 h-[min(60vh,28rem)] w-full rounded-lg border border-line"
        src={embedUrl}
        title={`Graf teploty ${name} z Grafany`}
      />
      <p className="mt-3 text-sm text-muted">
        Pokud se graf nezobrazí, může být nutné přihlášení nebo povolení vložení v Grafana Cloud.{" "}
        <a className="underline" href={dashboardUrl} rel="noopener noreferrer" target="_blank">
          Otevřít graf v Grafaně (nová karta)
        </a>
      </p>
    </dialog>
  );
}
