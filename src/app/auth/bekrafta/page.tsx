import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { confirmLink } from "../actions";

export const metadata: Metadata = { title: "Bekräfta", robots: { index: false }, referrer: "no-referrer" };

// Länken används först när man trycker på knappen, eftersom vissa mejlprogram öppnar länkar i förväg.
export default async function ConfirmLinkPage({ searchParams }: PageProps<"/auth/bekrafta">) {
  const { kod, typ, next } = await searchParams;
  if (typeof kod !== "string" || (typ !== "email" && typ !== "recovery")) redirect("/logga-in?fel=lank");
  const reset = typ === "recovery";
  return (
    <div className="mx-auto max-w-lg px-4 pt-14 text-center">
      <h1 className="text-3xl font-extrabold">{reset ? "Välj ett nytt lösenord" : "Ett klick kvar"}</h1>
      <p className="mb-7 mt-3 text-lg text-muted">{reset ? "Tryck på knappen för att komma vidare och välja ett nytt lösenord." : "Tryck på knappen för att bekräfta att det är din e-post."}</p>
      <form action={confirmLink}>
        <input type="hidden" name="kod" value={kod} /><input type="hidden" name="typ" value={typ} /><input type="hidden" name="next" value={typeof next === "string" ? next : ""} />
        <button className="btn px-8">{reset ? "Fortsätt" : "Bekräfta och logga in"}</button>
      </form>
    </div>
  );
}
