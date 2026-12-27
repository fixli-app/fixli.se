import type { Metadata } from "next";
import Link from "next/link";
import { clearEndedFavorites } from "@/app/konto/actions";
import { ListingCard } from "@/components/listing-card";
import { OngoingList } from "@/components/ongoing";
import { getCategories } from "@/lib/listings";
import { getFavorites, requireUser } from "@/lib/social";

export const metadata: Metadata = { title: "Sparade annonser", robots: { index: false } };

export default async function SavedPage() {
  await requireUser("/sparade");
  const [{ listings, ongoing, ended }, categories] = await Promise.all([getFavorites(), getCategories()]);
  return (
    <div className="wrap pt-8 lg:pt-12">
      <h1 className="text-3xl font-extrabold sm:text-4xl">Sparade annonser</h1>
      {ended.length > 0 && (
        <form action={clearEndedFavorites} className="mt-5 flex flex-wrap items-center gap-4 rounded-2xl bg-tint p-4">
          <p className="flex-1">{ended.length === 1 ? "En annons du sparat är avslutad." : `${ended.length} annonser du sparat är avslutade.`}</p>
          <button className="chip">Rensa bort</button>
        </form>
      )}
      {listings.length ? (
        <ul className="mt-7 grid gap-4 md:grid-cols-2 lg:grid-cols-3">{listings.map((l) => <li key={l.id}><ListingCard listing={l} categories={categories} /></li>)}</ul>
      ) : ongoing.length === 0 && (
        <div className="mt-7 rounded-3xl bg-tint p-6 sm:p-10">
          <h2 className="text-2xl font-bold">Inget sparat just nu</h2>
          <p className="mb-5 mt-2 text-muted">Tryck på hjärtat på en annons så hittar du tillbaka till den här.</p>
          <Link href="/sok" className="btn">Visa kartan</Link>
        </div>
      )}
      <OngoingList items={ongoing} categories={categories} wide />
    </div>
  );
}