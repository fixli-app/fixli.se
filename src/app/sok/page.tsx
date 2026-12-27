import type { Metadata } from "next";
import { Explore } from "@/components/karta/explore";
import { findPlaces } from "@/lib/geo";
import { getCategories, getOngoing, searchListings } from "@/lib/listings";
import { parseFilters } from "@/lib/shared";

export const metadata: Metadata = {
  title: "Karta och annonser",
  description: "Se vem som behöver hjälp och vem som kan hjälpa till nära dig, på karta och i lista.",
  robots: { index: false },
};

export default async function SearchPage({ searchParams }: PageProps<"/sok">) {
  const filters = parseFilters(await searchParams);
  let placeMissing = false;
  if (filters.plats && filters.lat === null) {
    const [place] = await findPlaces(filters.plats).catch(() => []);
    if (place) Object.assign(filters, { lat: place.lat, lng: place.lng });
    else placeMissing = true;
  }
  const categories = await getCategories();
  const [{ listings, total }, ongoing] = await Promise.all([searchListings(filters, categories), getOngoing(filters, categories)]);
  return <Explore filters={filters} categories={categories} listings={listings} total={total} ongoing={ongoing} placeMissing={placeMissing} />;
}
