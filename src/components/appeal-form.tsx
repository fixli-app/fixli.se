"use client";

import { useState, useTransition } from "react";
import type { ActionResult } from "@/lib/shared";

export function AppealForm({ send }: { send: (text: string) => Promise<ActionResult> }) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  return (
    <form className="panel" onSubmit={(event) => {
      event.preventDefault();
      startTransition(async () => {
        const result = await send(text);
        setError(result.ok ? "" : result.error);
      });
    }}>
      <h2 className="text-xl font-bold">Tycker du att det blev fel?</h2>
      <p className="mb-4 mt-1 text-muted">Du kan överklaga en gång, inom sex månader. Berätta varför, så tittar vi på det igen.</p>
      <textarea aria-label="Din överklagan" rows={5} maxLength={2000} value={text} onChange={(e) => { setText(e.target.value); setError(""); }} className="field py-3" />
      <p role="alert" className="mt-2 font-semibold text-danger empty:hidden">{error}</p>
      <button className="btn mt-4" disabled={pending}>{pending ? "Skickar" : "Skicka överklagan"}</button>
    </form>
  );
}

export function AppealStatus({ appeal, answer, granted }: { appeal: string; answer: string | null; granted: boolean | null }) {
  return (
    <div className="panel space-y-3">
      <h2 className="text-xl font-bold">{answer ? (granted ? "Du fick rätt" : "Beslutet står fast") : "Vi har fått din överklagan"}</h2>
      {answer ? <p className="whitespace-pre-line break-words"><strong>Svar från Fixli:</strong> {answer}</p> : <p>En person läser den och svarar här.</p>}
      <div className="border-t border-line pt-3"><p className="text-sm text-muted">Du skrev</p><p className="whitespace-pre-line break-words">{appeal}</p></div>
    </div>
  );
}
