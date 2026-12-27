"use client";

import { useCrashReport } from "@/components/report-crash";

// Visas när till och med sidhuvudet kraschar. Då finns varken stilmallen eller typsnittet.
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useCrashReport(error);
  return (
    <html lang="sv">
      <body style={{ margin: 0, colorScheme: "light dark", font: "17px/1.5 system-ui, sans-serif" }}>
        <title>Något gick fel | Fixli</title>
        <main style={{ maxWidth: "34rem", margin: "20vh auto 0", padding: "0 1rem" }}>
          <h1>Något gick fel</h1>
          <p>Fixli kunde inte visas. Vi har fått besked om felet. Prova igen om en liten stund.</p>
          <button onClick={() => retry()} style={{ padding: ".8rem 1.4rem", border: 0, borderRadius: 12, background: "#00786d", color: "#fff", font: "inherit", fontWeight: 700, cursor: "pointer" }}>Försök igen</button>
        </main>
      </body>
    </html>
  );
}
