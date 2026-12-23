import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { signOut } from "@/app/auth/actions";
import { safePath } from "@/lib/paths";
import { isComplete } from "@/lib/social";
import { getUser } from "@/lib/supabase";
import { FinishForm } from "./finish-form";

export const metadata: Metadata = { title: "Nästan klart", robots: { index: false } };

export default async function FinishPage({ searchParams }: PageProps<"/slutfor">) {
  const { till } = await searchParams;
  const target = safePath(typeof till === "string" ? till : null, "/valkommen");
  const user = await getUser();
  if (!user) redirect("/logga-in");
  if (await isComplete()) redirect(target);
  const known = user.user_metadata as Record<string, unknown>;
  const name = [known.given_name, known.full_name, known.name].find((value): value is string => typeof value === "string" && value.trim() !== "");
  return (
    <div className="mx-auto w-full max-w-md px-4 pt-12">
      <h1 className="text-3xl font-extrabold">Nästan klart</h1>
      <p className="mb-8 mt-2 text-muted">Du är inloggad som <span className="break-all font-semibold text-ink">{user.email}</span>. Två saker till, sedan är kontot redo.</p>
      <FinishForm name={name?.trim().split(/\s+/)[0]?.slice(0, 40) ?? ""} till={target} />
      <p className="mt-6 text-sm text-muted">När du skapar ett konto godkänner du våra <Link href="/villkor" className="underline">villkor</Link>. Så hanterar vi dina uppgifter står i <Link href="/integritet" className="underline">integritetspolicyn</Link>.</p>
      <form action={signOut} className="mt-6 border-t border-line pt-5 text-sm text-muted">Fel konto? <button className="link min-h-11">Logga ut och välj ett annat</button></form>
    </div>
  );
}
