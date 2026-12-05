"use client";

import { useTransition } from "react";
import { signOut } from "@/app/actions/auth";
import { UserStatusIcon } from "@/app/user-status-icon";

export function SignOutButton() {
  const [isPending, startTransition] = useTransition();

  function handleSignOut() {
    if (window.confirm("Opravdu se chcete odhlásit?")) {
      startTransition(async () => {
        await signOut();
      });
    }
  }

  return (
    <button
      aria-label="Přihlášen – odhlásit se"
      className="grid h-11 w-11 place-items-center rounded-full border border-line bg-surface text-brand transition hover:bg-surface-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
      disabled={isPending}
      onClick={handleSignOut}
      title="Přihlášen – odhlásit se"
      type="button"
    >
      <UserStatusIcon signedIn />
    </button>
  );
}
