import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SignInForm } from "@/components/auth-forms";
import { SocialSignIn } from "@/components/social-sign-in";
import { getUser } from "@/lib/supabase";

export const metadata: Metadata = { title: "Logga in" };

const problems: Record<string, string> = {
  lank: "Länken fungerar inte längre. Den kan vara för gammal eller redan använd. Prova att logga in.",
  avbrutet: "Inloggningen avbröts. Försök igen, eller logga in med e-post.",
  tjanst: "Det gick inte att logga in den vägen just nu. Försök igen, eller logga in med e-post.",
  epost: "Vi fick ingen e-postadress därifrån, och den behövs för ett konto på Fixli. Försök igen och godkänn att e-posten delas, eller välj ett annat sätt.",
  bekrafta: "Din e-postadress är inte bekräftad hos tjänsten du valde. Vi har mejlat dig en länk. Tryck på den och logga in igen.",
};

export default async function Page({ searchParams }: PageProps<"/logga-in">) {
  if (await getUser()) redirect("/konto");
  const { fel, till } = await searchParams;
  return (
    <div className="mx-auto w-full max-w-md px-4 pt-12">
      <h1 className="text-3xl font-extrabold">Logga in</h1>
      <p className="mb-8 mt-2 text-muted">Ny här? <Link href="/skapa-konto" className="link">Skapa konto</Link></p>
      {typeof fel === "string" && Object.hasOwn(problems, fel) && <p role="alert" className="mb-6 rounded-xl bg-seek-tint p-4">{problems[fel]}</p>}
      <SocialSignIn till={typeof till === "string" ? till : undefined} />
      <SignInForm till={typeof till === "string" ? till : undefined} />
      <p className="mt-5 text-center"><Link href="/glomt-losenord" className="link">Glömt lösenordet?</Link></p>
    </div>
  );
}
