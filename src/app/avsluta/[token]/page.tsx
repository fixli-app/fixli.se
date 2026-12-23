import type { Metadata } from "next";
import { createClient } from "@/lib/supabase";

export const metadata: Metadata = { title: "Sluta få mejl", robots: { index: false } };

export default async function UnsubscribePage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ klar?: string }> }) {
  const { token } = await params;
  const { klar } = await searchParams;
  async function stop() {
    "use server";
    const { redirect } = await import("next/navigation");
    const supabase = await createClient();
    const { data } = /^[0-9a-f-]{36}$/.test(token) ? await supabase.rpc("unsubscribe", { p_token: token }) : { data: false };
    redirect(`/avsluta/${token}?klar=${data ? "ja" : "nej"}`);
  }
  return (
    <div className="mx-auto max-w-lg px-4 pt-14">
      <h1 className="text-3xl font-extrabold">{klar === "ja" ? "Du får inga fler mejl" : klar ? "Länken fungerar inte" : "Sluta få mejl från Fixli?"}</h1>
      <p className="mb-7 mt-3 text-lg text-muted">{klar === "ja" ? "Du ser fortfarande aviseringar när du är inloggad, och kan slå på mejl igen under Bevakningar." : klar ? "Logga in och ändra under Bevakningar i stället." : "Du får fortfarande mejl som rör ditt konto, till exempel när du byter lösenord."}</p>
      {!klar && <form action={stop}><button className="btn">Sluta skicka mejl</button></form>}
    </div>
  );
}