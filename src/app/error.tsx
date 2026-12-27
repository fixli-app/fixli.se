"use client";

import { useCrashReport } from "@/components/report-crash";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useCrashReport(error);
  return (
    <div className="mx-auto max-w-xl px-4 pt-20">
      <h1 className="text-3xl font-extrabold">Något gick fel</h1>
      <p className="mb-8 mt-3 text-muted">Sidan kunde inte hämtas. Vi har fått besked om felet. Prova igen om en liten stund.</p>
      <button onClick={() => retry()} className="btn">Försök igen</button>
    </div>
  );
}
