import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CircleCheckBig, Clock3, MapPin, Pencil } from "lucide-react";
import { AvailabilityGrid } from "@/components/availability";
import { Gallery } from "@/components/gallery";
import { ListingCard } from "@/components/listing-card";
import { Avatar, Rating, Stars } from "@/components/person";
import { ReportButton } from "@/components/social";
import { StaffTools } from "@/components/staff-tools";
import { getCategories } from "@/lib/listings";
import { formatDate, hasAvailability, replyLabel } from "@/lib/shared";
import { getProfile, getProfileListings, requireUser } from "@/lib/social";
import { getUser } from "@/lib/supabase";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  if (!(await getUser())) return { title: "Profil", robots: { index: false } };
  const profile = await getProfile((await params).id);
  return { title: profile ? `${profile.display_name} på Fixli` : "Profilen finns inte", robots: { index: false } };
}

export default async function ProfilePage({ params }: Props) {
  const { id } = await params;
  const user = await requireUser(`/profil/${id}`, { complete: false });
  const profile = await getProfile(id);
  if (!profile) notFound();
  const [listings, categories] = await Promise.all([getProfileListings(id), getCategories()]);
  const since = new Date(profile.created_at).toLocaleDateString("sv-SE", { month: "long", year: "numeric" });
  const reply = replyLabel(profile.reply_minutes);
  return (
    <div className="wrap max-w-5xl pt-8 lg:pt-12">
      <header className="panel flex flex-col gap-5 sm:flex-row sm:items-center">
        <Avatar name={profile.display_name} path={profile.avatar} size={104} />
        <div className="min-w-0 flex-1">
          <h1 className="break-words text-3xl font-extrabold">{profile.display_name}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-muted">
            {profile.city && <span className="flex items-center gap-1"><MapPin size={16} aria-hidden /> {profile.city}</span>}
            <span>Medlem sedan {since}</span><Rating person={profile} />
          </p>
          {(profile.jobs > 0 || reply) && (
            <p className="mt-2 flex flex-wrap gap-x-5 gap-y-1 font-semibold">
              {profile.jobs > 0 && <span className="flex items-center gap-1.5"><CircleCheckBig size={17} aria-hidden className="text-primary" /> {profile.jobs} {profile.jobs === 1 ? "klart uppdrag" : "klara uppdrag"}</span>}
              {reply && <span className="flex items-center gap-1.5"><Clock3 size={17} aria-hidden className="text-primary" /> {reply}</span>}
            </p>
          )}
        </div>
        {user.id === id ? <Link href="/konto" className="btn-quiet"><Pencil size={18} aria-hidden /> Redigera</Link> : <ReportButton type="profile" target={id} />}
      </header>
      {user.id !== id && <StaffTools choices={[{ type: "profile", id, action: "suspend" }]} />}

      {(profile.bio || profile.skills.length > 0 || hasAvailability(profile.availability)) && (
        <div className="mt-8 grid items-start gap-8 md:grid-cols-[1fr_24rem]">
          <div>
            {profile.bio && <p className="max-w-prose whitespace-pre-line break-words text-lg leading-relaxed">{profile.bio}</p>}
            {profile.skills.length > 0 && <ul aria-label="Det här kan jag" className="mt-5 flex flex-wrap gap-2">{profile.skills.map((skill) => <li key={skill} className="rounded-full bg-tint px-3.5 py-1.5 font-semibold text-primary">{skill}</li>)}</ul>}
          </div>
          {hasAvailability(profile.availability) && <section className="panel"><h2 className="mb-3 text-lg font-bold">Brukar kunna</h2><AvailabilityGrid value={profile.availability} /></section>}
        </div>
      )}

      {profile.portfolio.length > 0 && <section className="mt-10"><h2 className="mb-4 text-2xl font-bold">Tidigare jobb</h2><Gallery images={profile.portfolio} title={`Jobb av ${profile.display_name}`} captions /></section>}

      {listings.length > 0 && (
        <section className="mt-10"><h2 className="mb-4 text-2xl font-bold">Annonser</h2>
          <ul className="grid gap-4 md:grid-cols-2">{listings.map((l) => <li key={l.id}><ListingCard listing={l} categories={categories} /></li>)}</ul>
        </section>
      )}

      <section className="mt-10"><h2 className="mb-4 text-2xl font-bold">Omdömen</h2>
        {profile.latest.length ? (
          <ul className="grid gap-4 md:grid-cols-2">
            {profile.latest.map((r) => (
              <li key={r.id} className="rounded-2xl border border-line bg-surface p-5">
                <Stars value={r.rating} />
                {r.body && <p className="mt-2 whitespace-pre-line break-words">{r.body}</p>}
                <p className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-muted"><span>{r.author ?? "Borttaget konto"}, {formatDate(r.published_at)}</span><ReportButton type="review" target={r.id} small className="inline-flex min-h-6 cursor-pointer items-center gap-1 text-xs hover:text-ink hover:underline" /></p>
              </li>
            ))}
          </ul>
        ) : <p className="text-muted">Inga omdömen än.</p>}
      </section>
    </div>
  );
}
