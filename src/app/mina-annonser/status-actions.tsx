"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { CircleCheckBig, Pause, Pencil, Play, RefreshCw, Trash2 } from "lucide-react";
import { changeStatus } from "@/app/skapa/actions";
import { guestStatus } from "@/app/skapa/guest-actions";

const actions = {
  published: [["complete", "Klart", CircleCheckBig], ["pause", "Pausa", Pause], ["extend", "Förläng", RefreshCw]],
  paused: [["publish", "Visa igen", Play], ["complete", "Klart", CircleCheckBig]],
  expired: [["extend", "Lägg upp igen", RefreshCw]],
  draft: [["publish", "Publicera", Play]],
} as const;

export function StatusActions({ id, status, guestToken }: { id: string; status: string; guestToken?: string }) {
  const [pending, startTransition] = useTransition();
  const [confirming, setConfirming] = useState<"complete" | "remove" | null>(null);
  const [error, setError] = useState("");
  const run = (action: Parameters<typeof changeStatus>[1]) =>
    startTransition(async () => {
      const result = await (guestToken ? guestStatus(guestToken, action) : changeStatus(id, action));
      setConfirming(null);
      setError(result.ok ? "" : result.error);
    });
  const small = "chip disabled:opacity-60";
  if (status === "hidden") return null;

  return (
    <div>
      {confirming ? (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Bekräfta">
          <p className="mr-1 font-semibold">{confirming === "remove" ? "Ta bort annonsen för gott?" : "Är det klart? Annonsen försvinner från kartan. Ett uppdrag visas sedan som anonymt exempel i sex månader."}</p>
          <button type="button" autoFocus disabled={pending} onClick={() => run(confirming)} className={`${small} !border-primary text-primary`}>{confirming === "remove" ? "Ja, ta bort" : "Ja, det är klart"}</button>
          <button type="button" onClick={() => setConfirming(null)} className={small}>Avbryt</button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {(actions[status as keyof typeof actions] ?? []).map(([action, label, Icon]) => (
            <button key={action} type="button" disabled={pending} onClick={() => (action === "complete" ? setConfirming("complete") : run(action))} className={small}>
              <Icon size={17} aria-hidden /> {label}
            </button>
          ))}
          {status !== "completed" && <Link href={guestToken ? `/hantera/${guestToken}?andra=1` : `/skapa?id=${id}`} className={small}><Pencil size={17} aria-hidden /> Redigera</Link>}
          <button type="button" disabled={pending} onClick={() => setConfirming("remove")} className={small}><Trash2 size={17} aria-hidden /> Ta bort</button>
        </div>
      )}
      <p role="alert" className="mt-2 font-semibold text-danger empty:hidden">{error}</p>
    </div>
  );
}