import type { Metadata } from "next";
import Link from "next/link";
import { Bell, ChevronRight, CircleDashed, Gauge, HandHelping, Heart, LayoutList, LogOut, MapPinned, MessageCircle, ShieldCheck, UserRound } from "lucide-react";
import { signOut } from "@/app/auth/actions";
import { InviteButton } from "@/components/invite-button";
import { Avatar } from "@/components/person";
import { AvatarUpload, PortfolioUpload } from "@/components/profile-images";
import { getOwnImages, requireUser } from "@/lib/social";
import { createClient } from "@/lib/supabase";
import { ProfileForm } from "./profile-form";

export const metadata: Metadata = { title: "Mitt konto", robots: { index: false } };

type Account = { display_name: string; email_confirmed: boolean; age_confirmed: boolean; review_state: string; roles: string[] };

export default async function AccountPage() {
  const user = await requireUser("/konto");
  const supabase = await createClient();
  const [{ data, error }, { data: profile }, images] = await Promise.all([
    supabase.rpc("my_account"),
    supabase.from("profiles").select("city,bio,skills,availability,avatar_path").eq("id", user.id).single(),
    getOwnImages(user.id),
  ]);
  if (!profile) throw new Error("Konto: profilen gick inte att läsa");
  if (error || !data) throw new Error(`Konto: ${error?.message ?? "saknar profil"}`);
  const account = data as Account;
  const links = [
    ["/mina-annonser", "Mina annonser", LayoutList], ["/mina-intressen", "Mina svar", HandHelping], ["/sparade", "Sparade annonser", Heart],
    ["/meddelanden", "Meddelanden", MessageCircle], ["/aviseringar", "Aviseringar", Bell], ["/bevakningar", "Bevakningar", MapPinned], [`/profil/${user.id}`, "Så ser andra dig", UserRound], ["/sakerhet", "Säkerhet och konto", ShieldCheck],
    ...(account.roles.length ? [["/admin", "Adminpanel", Gauge] as const] : []),
  ] as const;
  const missing = [!account.email_confirmed && "Din e-post är inte bekräftad.", !account.age_confirmed && "Din ålder är inte bekräftad.", account.review_state === "pending" && "Din profil granskas och syns inte för andra just nu."].filter(Boolean);
  return (
    <div className="wrap max-w-5xl pt-8 lg:pt-12">
      <div className="flex items-center gap-4">
        <Avatar name={account.display_name} path={profile.avatar_path} size={68} />
        <div className="min-w-0"><h1 className="truncate text-3xl font-extrabold">Hej {account.display_name}</h1><p className="truncate text-muted">{user.email}</p></div>
      </div>
      {missing.map((text) => <p key={String(text)} className="mt-5 flex items-center gap-3 rounded-2xl bg-seek-tint p-4"><CircleDashed aria-hidden className="shrink-0 text-seek" /> {text}</p>)}
      <div className="mt-8 grid items-start gap-6 lg:grid-cols-[20rem_1fr]">
        <nav aria-label="Konto" className="overflow-hidden rounded-3xl border border-line bg-surface">
          <ul className="divide-y divide-line">
            {links.map(([href, label, Icon]) => (
              <li key={href}><Link href={href} className="flex min-h-14 items-center gap-3 px-5 font-semibold hover:bg-page"><Icon size={21} aria-hidden className="text-primary" /><span className="flex-1">{label}</span><ChevronRight size={18} aria-hidden className="text-muted" /></Link></li>
            ))}
            <li><form action={signOut}><button className="flex min-h-14 w-full cursor-pointer items-center gap-3 px-5 font-semibold hover:bg-page"><LogOut size={21} aria-hidden className="text-muted" /> Logga ut</button></form></li>
          </ul>
        </nav>
        <div className="space-y-6">
        <section className="panel"><h2 className="mb-5 text-xl font-bold">Din bild</h2><AvatarUpload name={account.display_name} images={images} /></section>
        <section className="panel"><h2 className="mb-5 text-xl font-bold">Din profil</h2>
          <ProfileForm initial={{ display_name: account.display_name, city: profile.city ?? "", bio: profile.bio ?? "", skills: (profile.skills as string[]).join(", "), availability: profile.availability }} />
        </section>
        <section className="panel"><h2 className="text-xl font-bold">Tidigare jobb</h2><p className="mb-5 mt-1 text-muted">Visa vad du har gjort. Bilder säger mer än omdömen när du är ny.</p><PortfolioUpload images={images} /></section>
        <section className="panel flex flex-wrap items-center justify-between gap-4"><div><h2 className="text-xl font-bold">Fler grannar, mer hjälp</h2><p className="text-muted">Tipsa någon som bor nära dig.</p></div><InviteButton /></section>
        </div>
      </div>
    </div>
  );
}