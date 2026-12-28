"use client";

import { useEffect, useRef, useState } from "react";
import { Download, X } from "lucide-react";
import { InstallGuide } from "@/components/install-guide";
import { canPrompt, useBrowser } from "@/lib/browser";

function GuideDialog({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  return (
    <dialog ref={dialog} aria-labelledby="installera-rubrik" onCancel={onClose} onClick={(event) => event.target === dialog.current && onClose()}
      className="sheet-dialog m-auto w-full max-w-lg bg-surface p-0 text-left text-ink backdrop:bg-black/50 max-sm:mb-0 max-sm:rounded-t-3xl sm:rounded-3xl">
      <div className="p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:p-7">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 id="installera-rubrik" className="text-2xl font-bold">Lägg till Fixli som app</h2>
          <button type="button" className="icon-btn -mr-2" aria-label="Stäng" onClick={onClose}><X aria-hidden /></button>
        </div>
        <InstallGuide />
      </div>
    </dialog>
  );
}

// Installerar direkt där webbläsaren klarar det, annars visas guiden.
// Med directOnly syns knappen bara när det går att installera direkt, till exempel bredvid guiden.
export function InstallButton({ className = "btn", children = "Lägg till som app", directOnly = false, onDone }: { className?: string; children?: React.ReactNode; directOnly?: boolean; onDone?: () => void }) {
  const [open, setOpen] = useState(false);
  const ready = useBrowser(canPrompt, false);
  if (directOnly && !ready) return null;
  return (
    <>
      <button type="button" className={`${className} browser-only`} onClick={async () => {
        const event = window.__install;
        if (!event) return setOpen(true);
        // Frågan går bara att ställa en gång per sidladdning.
        window.__install = undefined;
        await event.prompt();
        if ((await event.userChoice).outcome === "accepted") onDone?.();
      }}><Download size={19} aria-hidden /> {children}</button>
      {open && <GuideDialog onClose={() => { setOpen(false); onDone?.(); }} />}
    </>
  );
}
