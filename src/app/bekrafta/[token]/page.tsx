import type { Metadata } from "next";
import { ConfirmButton } from "./confirm-button";

export const metadata: Metadata = { title: "Bekräfta annons", robots: { index: false }, referrer: "no-referrer" };

// Bekräftas med en knapp, eftersom vissa mejlprogram öppnar länkar i förväg.
export default async function ConfirmPage({ params }: { params: Promise<{ token: string }> }) {
  return (
    <div className="mx-auto max-w-lg px-4 pt-14 text-center">
      <h1 className="text-3xl font-extrabold">Ett klick kvar</h1>
      <p className="mb-7 mt-3 text-lg text-muted">Bekräfta att det är din e-post, så publiceras annonsen direkt.</p>
      <ConfirmButton token={(await params).token} />
    </div>
  );
}