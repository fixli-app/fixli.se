import type { Metadata } from "next";
import { PasswordForm } from "@/components/security-forms";
import { requireUser } from "@/lib/social";

export const metadata: Metadata = { title: "Nytt lösenord", robots: { index: false } };

export default async function Page() {
  await requireUser("/nytt-losenord");
  return <div className="mx-auto w-full max-w-md px-4 pt-12"><h1 className="mb-8 text-3xl font-extrabold">Välj ett nytt lösenord</h1><PasswordForm withCurrent={false} /></div>;
}