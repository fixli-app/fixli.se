import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SignUpForm } from "@/components/auth-forms";
import { SocialSignIn } from "@/components/social-sign-in";
import { getUser } from "@/lib/supabase";

export const metadata: Metadata = { title: "Skapa konto" };

export default async function Page({ searchParams }: PageProps<"/skapa-konto">) {
  const { till } = await searchParams;
  if (await getUser()) redirect("/konto");
  return (
    <div className="mx-auto w-full max-w-md px-4 pt-12">
      <h1 className="text-3xl font-extrabold">Skapa konto</h1>
      <p className="mb-8 mt-2 text-muted">Har du redan ett? <Link href="/logga-in" className="link">Logga in</Link></p>
      <SocialSignIn till={typeof till === "string" ? till : undefined} />
      <SignUpForm till={typeof till === "string" ? till : undefined} />
      <p className="mt-6 text-sm text-muted">När du skapar ett konto godkänner du våra <Link href="/villkor" className="underline">villkor</Link>. Så hanterar vi dina uppgifter står i <Link href="/integritet" className="underline">integritetspolicyn</Link>.</p>
    </div>
  );
}
