"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import { BellRing } from "lucide-react";
import { savePush, setChannel } from "@/app/bevakningar/actions";

const none = () => () => {};
type Support = "yes" | "ios" | "no" | "denied" | "unknown";

function support(): Support {
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (ios && !matchMedia("(display-mode: standalone)").matches) return "ios";
  if (!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || !("serviceWorker" in navigator) || !("PushManager" in window)) return "no";
  return Notification.permission === "denied" ? "denied" : "yes";
}

export function PushToggle({ initial }: { initial: boolean }) {
  const state = useSyncExternalStore(none, support, () => "unknown" as Support);
  const [on, setOn] = useState(initial);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  if (state === "ios") return <p className="rounded-2xl bg-tint p-4 text-sm">På iPhone och iPad fungerar notiser först när Fixli ligger på hemskärmen. Tryck på delaknappen i Safari, välj Lägg till på hemskärmen och öppna Fixli därifrån.</p>;
  if (state === "denied") return <p className="rounded-2xl bg-seek-tint p-4 text-sm">Notiser är blockerade för Fixli i din webbläsare. Du kan tillåta dem i webbläsarens inställningar för sidan.</p>;
  if (state === "no") return <p className="rounded-2xl bg-tint p-4 text-sm">Den här webbläsaren kan inte ta emot notiser.</p>;

  const enable = () => startTransition(async () => {
    setError("");
    if ((await Notification.requestPermission()) !== "granted") return setError("Du behöver tillåta notiser i rutan som visas.");
    try {
      const registration = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY });
      const result = await savePush(subscription.toJSON() as Parameters<typeof savePush>[0]);
      if (!result.ok) return setError(result.error);
      setOn(true);
    } catch {
      setError("Det gick inte att slå på notiser på den här enheten.");
    }
  });

  return (
    <div>
      {on ? (
        <p className="flex flex-wrap items-center gap-3 rounded-2xl bg-tint p-4 text-sm"><BellRing size={18} aria-hidden className="text-primary" /> Notiser är på.
          <button type="button" className="link" disabled={pending} onClick={() => startTransition(async () => { await setChannel("push_enabled", false); setOn(false); })}>Stäng av</button>
        </p>
      ) : <button type="button" className="btn-quiet" disabled={pending} onClick={enable}><BellRing size={19} aria-hidden /> Slå på notiser här</button>}
      <p role="alert" className="mt-2 font-semibold text-danger empty:hidden">{error}</p>
    </div>
  );
}
