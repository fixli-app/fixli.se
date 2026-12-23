import type { Metadata } from "next";
import Link from "next/link";
import { CircleCheckBig } from "lucide-react";
import { ListingCard } from "@/components/listing-card";
import { getCategories, searchListings } from "@/lib/listings";
import { mainCategory, searchHref } from "@/lib/shared";

export const metadata: Metadata = { title: "Annonsen är avslutad", robots: { index: false } };

export default async function EndedPage({ searchParams }: PageProps<"/avslutad">) {
  const { kategori } = await searchParams;
  const categories = await getCategories();
  const main = mainCategory(categories, categories.find((c) => c.slug === kategori)?.id ?? null);
  const filters = { kategori: main ? [main.slug] : [] };
  const { listings } = await searchListings(filters, categories, 4);
  return (
    <div className="wrap max-w-4xl pt-14">
      <CircleCheckBig size={44} aria-hidden className="text-primary" />
      <h1 className="mt-4 text-3xl font-extrabold sm:text-4xl">Den här annonsen är avslutad</h1>
      <p className="mb-7 mt-3 max-w-lg text-lg text-muted">Uppdraget är klart eller så har annonsen tagits bort. Det finns fler att titta på.</p>
      <Link href={searchHref(filters)} className="btn">Visa {main ? main.name : "alla annonser"} på kartan</Link>
      {listings.length > 0 && (
        <ul className="mt-12 grid gap-4 md:grid-cols-2">{listings.map((l) => <li key={l.id}><ListingCard listing={l} categories={categories} /></li>)}</ul>
      )}
    </div>
  );
}