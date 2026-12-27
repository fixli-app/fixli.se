import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { OngoingBadge } from "@/components/listing-card";
import { PersonLine } from "@/components/person";
import { InterestActions } from "@/components/social";
import { ageLabel, priceLabel, type ListingRef } from "@/lib/shared";
import { getListingInterests, requireUser } from "@/lib/social";
import { createClient } from "@/lib/supabase";
import { StatusActions } from "../status-actions";

export const metadata: Metadata = { title: "Svar på annonsen", robots: { index: false } };

export default async function RepliesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireUser(`/mina-annonser/${id}`);
  const interests = await getListingInterests(id);
  if (!interests) notFound();
  const supabase = await createClient();
  const { data } = await supabase.from("listings").select("id,kind,title,city,price_type,price_amount,status,taken_at").eq("id", id).single();
  const listing = data as Pick<ListingRef, "id" | "kind" | "title" | "city" | "price_type" | "price_amount" | "status"> & { taken_at: string | null };
  const taken = listing.status === "published" && Boolean(listing.taken_at);
  const waiting = interests.filter((i) => i.status === "sent").length;
  return (
    <div className="wrap pt-6 lg:pt-10">
      <Link href="/mina-annonser" className="link inline-flex min-h-11 items-center gap-2"><ArrowLeft size={18} aria-hidden /> Mina annonser</Link>
      <h1 className="mt-3 text-3xl font-extrabold sm:text-4xl">{listing.title}</h1>
      <p className="mb-5 mt-2 text-lg text-muted">{priceLabel(listing)}, {listing.city}</p>
      {taken ? <p className="flex flex-wrap items-center gap-3"><OngoingBadge /> Andra ser bara att uppdraget pågår. Det försvinner när alla har markerat det som klart.</p> : <StatusActions id={listing.id} status={listing.status} />}
      <h2 className="mt-10 text-2xl font-bold">
        {interests.length ? `${interests.length} har svarat` : "Inga svar än"}{waiting > 0 && interests.length !== waiting && `, ${waiting} väntar på besked`}
      </h2>
      {!taken && waiting > 0 && listing.kind === "seek" && <p className="mt-1 text-muted">När du väljer någon döljs uppdraget för andra tills det är klart.</p>}
      {interests.length ? (
        <ul className="mt-5 grid items-stretch gap-4 md:grid-cols-2 lg:grid-cols-3">
          {interests.map((interest) => (
            <li key={interest.id} className={`flex flex-col rounded-3xl border bg-surface p-5 sm:p-6 ${interest.status === "accepted" ? "border-primary ring-1 ring-primary" : "border-line"} ${interest.status === "declined" ? "opacity-70" : ""}`}>
              <div className="flex items-start justify-between gap-3">
                <PersonLine person={interest.other} />
                {interest.status === "accepted" && <span className="rounded-full bg-tint px-3 py-1 text-xs font-bold text-primary">Vald</span>}
                {interest.status === "declined" && <span className="rounded-full bg-page px-3 py-1 text-xs font-bold text-muted">Avböjd</span>}
              </div>
              <p className="mt-4 text-2xl font-extrabold">{interest.price_amount !== null ? `${interest.price_amount.toLocaleString("sv-SE")} kr` : "Inget pris angivet"}</p>
              <p className="mb-5 mt-2 whitespace-pre-line break-words">{interest.message}</p>
              <p className="mb-4 mt-auto text-sm text-muted" suppressHydrationWarning>{ageLabel(interest.created_at)}{interest.other?.city && `, ${interest.other.city}`}</p>
              <InterestActions interest={interest} />
            </li>
          ))}
        </ul>
      ) : <p className="mt-3 max-w-lg text-muted">Du får en avisering när någon hör av sig. Dela gärna annonsen med grannar så går det snabbare.</p>}
    </div>
  );
}