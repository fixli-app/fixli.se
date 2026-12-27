import type { Metadata } from "next";
import Link from "next/link";
import { PersonLine } from "@/components/person";
import { InterestActions } from "@/components/social";
import { getCategories } from "@/lib/listings";
import { ageLabel, listingHref, priceLabel } from "@/lib/shared";
import { getMyInterests, requireUser } from "@/lib/social";

export const metadata: Metadata = { title: "Mina svar", robots: { index: false } };

const labels = { sent: "Väntar på besked", accepted: "Du blev vald", declined: "Någon annan blev vald", withdrawn: "Tillbakadraget" };

export default async function MyInterestsPage() {
  await requireUser("/mina-intressen");
  const [interests, categories] = await Promise.all([getMyInterests(), getCategories()]);
  return (
    <div className="wrap max-w-4xl pt-8 lg:pt-12">
      <h1 className="text-3xl font-extrabold sm:text-4xl">Mina svar</h1>
      <p className="mt-2 text-muted">Annonser du har svarat på.</p>
      {interests.length ? (
        <ul className="mt-8 space-y-4">
          {interests.map((i) => (
            <li key={i.id} className="panel">
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <span className={`rounded-full px-3 py-1 font-bold ${i.status === "accepted" ? "bg-tint text-primary" : "bg-page text-muted"}`}>{i.review_state === "pending" ? "Granskas" : i.status === "sent" && i.listing.taken ? "Någon annan är vald just nu" : i.status === "accepted" && i.listing.status === "published" && i.listing.taken ? "Pågående, du är vald" : labels[i.status]}</span>
                <span className="text-muted" suppressHydrationWarning>{ageLabel(i.created_at)}</span>
              </div>
              <h2 className="mt-3 text-xl font-bold">
                {i.listing.status === "published" && (!i.listing.taken || i.status === "accepted") ? <Link href={listingHref(i.listing, categories)} className="hover:text-primary hover:underline">{i.listing.title}</Link> : i.listing.title}
              </h2>
              <p className="text-muted">{priceLabel(i.listing)}, {i.listing.city}{i.price_amount !== null && `. Ditt förslag: ${i.price_amount.toLocaleString("sv-SE")} kr`}</p>
              <p className="my-4 whitespace-pre-line break-words border-l-3 border-line pl-4">{i.message}</p>
              <div className="flex flex-wrap items-center justify-between gap-4"><PersonLine person={i.other} size={42} /><InterestActions interest={i} /></div>
            </li>
          ))}
        </ul>
      ) : (
        <div className="mt-8 rounded-3xl bg-tint p-6 sm:p-10">
          <h2 className="text-2xl font-bold">Du har inte svarat på något än</h2>
          <p className="mb-5 mt-2 text-muted">Titta på kartan och se om någon i närheten behöver en hand.</p>
          <Link href="/sok?typ=soker" className="btn">Visa uppdrag</Link>
        </div>
      )}
    </div>
  );
}