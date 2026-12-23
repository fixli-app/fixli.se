import type { Metadata } from "next";
import Link from "next/link";
import { ResetForm } from "@/components/security-forms";

export const metadata: Metadata = { title: "Glömt lösenord" };

export default function Page() {
  return (
    <div className="mx-auto w-full max-w-md px-4 pt-12">
      <h1 className="text-3xl font-extrabold">Glömt lösenordet?</h1>
      <p className="mb-8 mt-2 text-muted">Skriv din e-post så skickar vi en länk. <Link href="/logga-in" className="link">Tillbaka till inloggningen</Link></p>
      <ResetForm />
    </div>
  );
}