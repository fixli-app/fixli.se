import type { Metadata } from "next";
import Link from "next/link";
import { BellPlus, MapPinned, Pencil, Trash2 } from "lucide-react";
import { PushToggle } from "@/components/push-toggle";
import { getCategories } from "@/lib/listings";
import { mailReady } from "@/lib/email";
import { KINDS, type Watch } from "@/lib/shared";
import { requireUser } from "@/lib/social";
import { createClient } from "@/lib/supabase";
import { deleteWatch, setChannel, setQuiet } from "./actions";

export const metadata: Metadata = { title: "Bevakningar", robots: { index: false } };
const cadence = { instant: "Direkt", daily: "Varje dag", weekly: "Varje vecka" };

export default async function WatchesPage() {
  const user = await requireUser("/bevakningar");
  const supabase = await createClient();
  const [{ data, error }, { data: settings }, categories] = await Promise.all([
    supabase.rpc("my_watches"),
    supabase.from("notification_settings").select("email_enabled,push_enabled,quiet_from,quiet_to").eq("user_id", user.id).single(),
    getCategories(),
  ]);
  if (error || !settings) throw new Error(`Bevakningar: ${error?.message}`);
  const watches = data as Watch[];
  const where = (w: Watch) => (w.area ? "Ritat område" : w.radius_m ? `${w.radius_m / 1000} km runt en plats` : "Hela Sverige");
  return (
    <div className="wrap max-w-4xl pt-8 lg:pt-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-extrabold sm:text-4xl">Bevakningar</h1>
        <Link href="/bevakningar/ny" className="btn"><BellPlus size={20} aria-hidden /> Ny bevakning</Link>
      </div>
      <p className="mt-2 max-w-xl text-muted">Få veta när en ny annons passar dig, till exempel längs vägen till jobbet.</p>
      {watches.length ? (
        <ul className="mt-8 grid gap-4 md:grid-cols-2">
          {watches.map((w) => (
            <li key={w.id} className="panel flex flex-col">
              <h2 className="text-lg font-bold">{w.name}</h2>
              <p className="mt-1 flex items-center gap-2 text-muted"><MapPinned size={17} aria-hidden /> {where(w)}</p>
              <p className="mb-4 mt-2 text-sm text-muted">
                {[w.kind ? KINDS[w.kind] : "Alla annonser", ...w.category_ids.map((id) => categories.find((c) => c.id === id)?.name), ...w.keywords, w.max_price && `högst ${w.max_price} kr`, w.urgent_only && "bara brådskande", cadence[w.cadence]].filter(Boolean).join(", ")}
              </p>
              <div className="mt-auto flex gap-2">
                <Link href={`/bevakningar/${w.id}`} className="chip"><Pencil size={16} aria-hidden /> Ändra</Link>
                <form action={deleteWatch.bind(null, w.id)}><button className="chip"><Trash2 size={16} aria-hidden /> Ta bort</button></form>
              </div>
            </li>
          ))}
        </ul>
      ) : <p className="mt-8 rounded-3xl bg-tint p-6 text-lg sm:p-8">Du har inga bevakningar än. Skapa en för din stadsdel, så slipper du leta.</p>}
      <section className="panel mt-10 space-y-6">
        <h2 className="text-xl font-bold">Så når vi dig</h2>
        <form action={async () => { "use server"; await setChannel("email_enabled", !settings.email_enabled); }} className="flex flex-wrap items-center gap-4">
          <p className="flex-1"><strong className="block">Mejl</strong><span className="text-sm text-muted">{settings.email_enabled ? "Du får mejl om svar, meddelanden och bevakningar." : "Du får inga mejl om aviseringar."}{!mailReady && " Mejlutskick är inte igång på den här servern än."}</span></p>
          <button className="chip">{settings.email_enabled ? "Stäng av mejl" : "Slå på mejl"}</button>
        </form>
        <div><strong className="mb-2 block">Notiser på den här enheten</strong><PushToggle initial={settings.push_enabled} /></div>
        <form action={setQuiet} className="flex flex-wrap items-end gap-3">
          <p className="w-full"><strong className="block">Tysta timmar</strong><span className="text-sm text-muted">Mejl och notiser väntar tills tiden är slut. Lämna tomt för att alltid få dem direkt.</span></p>
          <label className="block"><span className="mb-1 block text-sm font-semibold">Från</span><input type="time" name="from" defaultValue={settings.quiet_from?.slice(0, 5) ?? ""} className="field w-36" /></label>
          <label className="block"><span className="mb-1 block text-sm font-semibold">Till</span><input type="time" name="to" defaultValue={settings.quiet_to?.slice(0, 5) ?? ""} className="field w-36" /></label>
          <button className="chip mb-0.5">Spara tider</button>
        </form>
      </section>
    </div>
  );
}