"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { isCommandId, isHeatingMode, type HeatingMode } from "@/lib/heating-mode";

type ModeStatus = {
  desiredMode: HeatingMode;
  commandId: string;
  appliedMode: HeatingMode | null;
  appliedCommandId: string | null;
  lastSeenAt: string | null;
};

function isModeStatus(value: unknown): value is ModeStatus {
  if (!value || typeof value !== "object") return false;
  const data = value as Record<string, unknown>;
  return isHeatingMode(data.desiredMode) && isCommandId(data.commandId) &&
    (data.appliedMode === null && data.appliedCommandId === null ||
      isHeatingMode(data.appliedMode) && isCommandId(data.appliedCommandId)) &&
    (data.lastSeenAt === null || typeof data.lastSeenAt === "string" && Number.isFinite(Date.parse(data.lastSeenAt)));
}

export function HeatingModeStatus() {
  const dialog = useRef<HTMLDialogElement>(null);
  const epoch = useRef(0);
  const submitting = useRef(false);
  const [data, setData] = useState<ModeStatus | null>(null);
  const [selected, setSelected] = useState<HeatingMode>("AUTO");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [now, setNow] = useState(0);

  useEffect(() => {
    let active = true;
    let timer: number | undefined;
    let controller: AbortController | undefined;

    async function refresh() {
      const requestEpoch = epoch.current;
      controller = new AbortController();
      const timeout = window.setTimeout(() => controller?.abort(), 10_000);
      try {
        const response = await fetch("/api/heating-mode", { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const payload: unknown = await response.json();
        if (!isModeStatus(payload)) throw new Error("Neplatná odpověď serveru");
        if (active && requestEpoch === epoch.current) {
          setData(payload);
          setLoadError(null);
          setNow(Date.now());
        }
      } catch (reason) {
        if (active && requestEpoch === epoch.current) {
          console.error("Režim vytápění se nepodařilo načíst.", reason);
          setLoadError("Režim se nepodařilo načíst. Zkontrolujte spojení.");
        }
      } finally {
        window.clearTimeout(timeout);
        if (active) timer = window.setTimeout(() => void refresh(), 15_000);
      }
    }

    void refresh();
    return () => {
      active = false;
      controller?.abort();
      window.clearTimeout(timer);
    };
  }, [refreshVersion]);

  const age = data?.lastSeenAt ? now - Date.parse(data.lastSeenAt) : Number.POSITIVE_INFINITY;
  const fresh = !loadError && now > 0 && age >= -60_000 && age <= 300_000;
  const confirmed = fresh && data?.appliedMode === data?.desiredMode &&
    data?.appliedCommandId === data?.commandId;
  const label = fresh ? data?.appliedMode ?? "---" : "---";
  const description = confirmed ? `Režim vytápění: ${label}` :
    data ? `Požadovaný režim ${data.desiredMode} není potvrzen aktuálním stavem Raspberry` :
      "Režim vytápění není známý";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    epoch.current++;
    setPending(true);
    setSaveError(null);
    try {
      const response = await fetch("/api/heating-mode", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: selected }),
        signal: AbortSignal.timeout(10_000),
      });
      const payload: unknown = await response.json();
      if (!response.ok || !payload || typeof payload !== "object" || !("ok" in payload) ||
        payload.ok !== true || !("commandId" in payload) || !isCommandId(payload.commandId)) {
        throw new Error("Uložení režimu nebylo potvrzeno");
      }
      const commandId = payload.commandId;
      setData((previous) => previous ? { ...previous, desiredMode: selected, commandId } : previous);
      dialog.current?.close();
    } catch (reason) {
      console.error("Uložení režimu vytápění se nepodařilo potvrdit.", reason);
      setSaveError("Uložení se nepodařilo potvrdit. Před opakováním zkontrolujte stav.");
    } finally {
      submitting.current = false;
      setPending(false);
      epoch.current++;
      setRefreshVersion((version) => version + 1);
    }
  }

  return (
    <>
      <button
        aria-label={`${description}. Změnit režim`}
        className="flex flex-col items-center gap-1"
        onClick={() => { if (data) setSelected(data.desiredMode); setSaveError(null); dialog.current?.showModal(); }}
        title={`${description}. Změnit režim`}
        type="button"
      >
        <span className="grid h-11 w-11 place-items-center rounded-full border border-line bg-surface text-brand">
          <svg aria-hidden="true" className="h-6 w-6" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75" viewBox="0 0 24 24">
            <path d="M4 6h4m4 0h8M4 12h8m4 0h4M4 18h2m4 0h10" />
            <circle cx="10" cy="6" r="2" /><circle cx="14" cy="12" r="2" /><circle cx="8" cy="18" r="2" />
          </svg>
        </span>
        <span className={`whitespace-nowrap rounded bg-surface px-1.5 py-0.5 text-xs font-semibold ${confirmed ? "text-foreground" : "text-danger"}`}>
          {label}
        </span>
      </button>
      <dialog
        aria-labelledby="heating-mode-title"
        className="m-auto w-[min(94vw,28rem)] rounded-2xl bg-surface p-5 text-foreground shadow-xl backdrop:bg-black/60"
        onCancel={(event) => { if (pending) event.preventDefault(); }}
        ref={dialog}
      >
        <form onSubmit={submit}>
          <h2 className="text-xl font-semibold" id="heating-mode-title">Režim vytápění</h2>
          <p className="mt-3 text-sm text-muted">
            Požadováno: {data?.desiredMode ?? "---"}; poslední potvrzený režim: {data?.appliedMode ?? "---"}.
            {!confirmed && " Změna není potvrzena aktuálním stavem Raspberry."}
          </p>
          <label className="mt-5 block font-medium" htmlFor="heating-mode">Nový režim</label>
          <select
            className="mt-2 h-12 w-full rounded-lg border border-line bg-background px-3 text-foreground"
            disabled={pending || !data}
            id="heating-mode"
            onChange={(event) => { if (isHeatingMode(event.target.value)) setSelected(event.target.value); }}
            value={selected}
          >
            <option value="AUTO">AUTO – automatické řízení</option>
            <option value="ALL ON">ALL ON – tepelné čerpadlo a obě čerpadla zapnuta</option>
            <option value="ALL OFF">ALL OFF – všechny výstupy vypnuté</option>
            <option value="KAMNA">KAMNA – automaticky pouze systémové čerpadlo</option>
          </select>
          <p className="mt-2 text-sm text-muted">
            {selected === "ALL OFF" ? "Všechny výstupy zůstanou vypnuté i při výpadku Netatma." :
              selected === "KAMNA" ? "Systémové čerpadlo se řídí jako v AUTO; při výpadku Netatma je zapnuté. Ostatní výstupy jsou vypnuté." :
                selected === "ALL ON" ? "Tepelné čerpadlo a obě čerpadla jsou zapnuté, pomocné topení vypnuté." :
                  "Výstupy se řídí automaticky podle požadavků a teplot."}
            {" "}Příkaz se uplatní až po přijetí Raspberry.
          </p>
          <p className="mt-2 text-sm text-muted">Po restartu Raspberry se do načtení režimu zapne tepelné čerpadlo i obě čerpadla.</p>
          {loadError && <p className="mt-4 text-sm text-danger" role="alert">{loadError}</p>}
          {saveError && <p className="mt-4 text-sm text-danger" role="alert">{saveError}</p>}
          <div className="mt-6 flex justify-end gap-3">
            <button className="min-h-11 rounded-lg border border-line px-5 disabled:opacity-50" disabled={pending} onClick={() => dialog.current?.close()} type="button">Zrušit</button>
            <button className="min-h-11 rounded-lg bg-brand px-6 font-semibold text-background disabled:opacity-50" disabled={pending || !data} type="submit">{pending ? "Ukládání…" : "OK"}</button>
          </div>
        </form>
      </dialog>
    </>
  );
}
