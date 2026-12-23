"use client";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <div className="mx-auto max-w-xl px-4 pt-20">
      <h1 className="text-3xl font-extrabold">Något gick fel</h1>
      <p className="mb-8 mt-3 text-muted">Sidan kunde inte hämtas. Prova igen om en liten stund.</p>
      <button onClick={reset} className="btn">Försök igen</button>
    </div>
  );
}
