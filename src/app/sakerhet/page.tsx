import type { Metadata } from "next";
import Link from "next/link";
import { CircleCheck, Download } from "lucide-react";
import { DeleteAccount, MfaCode, MfaRemove, MfaSetup, PasswordForm } from "@/components/security-forms";
import { safePath } from "@/lib/paths";
import { PROVIDERS, type ProviderId } from "@/lib/providers";
import { requireUser } from "@/lib/social";
import { getRoles } from "@/lib/staff";
import { createClient } from "@/lib/supabase";
import { signOutEverywhere } from "./actions";

export const metadata: Metadata = { title: "Säkerhet och konto", robots: { index: false } };

export default async function SecurityPage({ searchParams }: PageProps<"/sakerhet">) {
  // Ett halvfärdigt konto ska också gå att hämta uppgifter från och radera.
  const user = await requireUser("/sakerhet", { complete: false });
  const methods = (user.app_metadata.providers ?? []) as string[];
  const services = methods.flatMap((id) => (id in PROVIDERS ? PROVIDERS[id as ProviderId] : []));
  const { till } = await searchParams;
  const target = safePath(typeof till === "string" ? till : null, "/sakerhet");
  const supabase = await createClient();
  const [{ data: list }, { data: level }, roles] = await Promise.all([supabase.auth.mfa.listFactors(), supabase.auth.mfa.getAuthenticatorAssuranceLevel(), getRoles()]);
  const factor = list?.totp[0];
  const needsCode = factor && level?.currentLevel !== "aal2";
  if (target !== "/sakerhet" || needsCode) {
    return (
      <div className="mx-auto max-w-lg px-4 pt-10">
        <h1 className="text-3xl font-extrabold">{needsCode ? "Skriv in din kod" : "Tvåstegsinloggning"}</h1>
        <p className="mb-7 mt-2 text-muted">{needsCode ? "Öppna din autentiseringsapp och skriv in koden för Fixli." : "Adminpanelen kräver att du loggar in med både lösenord och en kod från din telefon."}</p>
        <div className="panel">{needsCode ? <MfaCode factor={factor.id} till={target} /> : <MfaSetup till={target} />}</div>
      </div>
    );
  }
  return (
    <div className="wrap max-w-3xl space-y-6 pt-8 lg:pt-12">
      <h1 className="text-3xl font-extrabold sm:text-4xl">Säkerhet och konto</h1>
      {services.length > 0 && <section className="panel"><h2 className="mb-2 text-xl font-bold">Så loggar du in</h2><p className="text-muted">Kontot är kopplat till {services.join(" och ")}.{!methods.includes("email") && <> Vill du kunna logga in med lösenord också? <Link href="/glomt-losenord" className="link">Få en länk för att välja ett</Link></>}</p></section>}
      {(methods.includes("email") || !services.length) && <section className="panel"><h2 className="mb-4 text-xl font-bold">Byt lösenord</h2><PasswordForm withCurrent /></section>}
      <section className="panel">
        <h2 className="mb-2 text-xl font-bold">Tvåstegsinloggning</h2>
        <p className="mb-5 text-muted">Du loggar in med lösenord och en kod från din telefon. Då räcker det inte att någon kommer över lösenordet.</p>
        {factor ? <div className="space-y-4"><p className="flex items-center gap-2 font-semibold"><CircleCheck aria-hidden className="text-primary" /> Påslagen</p>{roles.length ? <p className="text-sm text-muted">Ditt konto har en roll i adminpanelen, så den behöver vara på.</p> : <MfaRemove factor={factor.id} />}</div> : <MfaSetup till="/sakerhet" />}
      </section>
      <section className="panel"><h2 className="mb-2 text-xl font-bold">Inloggade enheter</h2><p className="mb-5 text-muted">Har du glömt att logga ut någonstans? Logga ut överallt, även här.</p><form action={signOutEverywhere}><button className="chip">Logga ut överallt</button></form></section>
      <section className="panel"><h2 className="mb-2 text-xl font-bold">Dina uppgifter</h2><p className="mb-5 text-muted">Hämta allt som Fixli har sparat om dig i en fil.</p><a href="/api/mina-data" download className="chip"><Download size={17} aria-hidden /> Hämta mina data</a></section>
      <section className="panel"><h2 className="mb-2 text-xl font-bold">Radera konto</h2><p className="mb-5 text-muted">Tar bort kontot och allt som hör till.</p><DeleteAccount /></section>
    </div>
  );
}