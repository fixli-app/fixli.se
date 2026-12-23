import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SignInForm } from "@/components/auth-forms";
import { SocialSignIn } from "@/components/social-sign-in";
import { getUser } from "@/lib/supabase";

export const metadata: Metadata = { title: "Logga in" };

export default async function Page({ searchParams }: PageProps<"/logga-in">) {
  if (await getUser()) redirect("/konto");
  const { fel, till } = await searchParams;
  return (
    <div className="mx-auto w-full max-w-md px-4 pt-12">
      <h1 className="text-3xl font-extrabold">Logga in</h1>
      <p className="mb-8 mt-2 text-muted">Ny här? <Link href="/skapa-konto" className="link">Skapa konto</Link></p>
      {fel === "lank" && (
        <p role="alert" className="mb-6 rounded-xl bg-seek-tint p-4">
          Länken gick inte att använda här. Den kan vara gammal eller öppnad i en annan webbläsare. Prova att logga in.
        </p>
      )}
      {(fel === "avbrutet" || fel === "tjanst") && (
        <p role="alert" className="mb-6 rounded-xl bg-seek-tint p-4">
          {fel === "avbrutet" ? "Inloggningen avbröts. Försök igen, eller logga in med e-post." : "Det gick inte att logga in den vägen just nu. Försök igen, eller logga in med e-post."}
        </p>
      )}
      <SocialSignIn till={typeof till === "string" ? till : undefined} />
      <SignInForm till={typeof till === "string" ? till : undefined} />
      <p className="mt-5 text-center"><Link href="/glomt-losenord" className="link">Glömt lösenordet?</Link></p>
    </div>
  );
}
