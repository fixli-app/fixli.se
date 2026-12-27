import type { MetadataRoute } from "next";
import { getIndexLimit, getLandingCounts, sumBy } from "@/lib/landing";
import { getCategories } from "@/lib/listings";
import { infoPages } from "@/lib/pages";
import { listingHref, type ListingRef } from "@/lib/shared";
import { createServiceClient } from "@/lib/supabase";

const site = process.env.NEXT_PUBLIC_SITE_URL ?? "https://fixli.se";
const SIZE = 5000;
export const dynamic = "force-dynamic";

const active = (columns: string, options = {}) =>
  createServiceClient().from("listings").select(columns, options).eq("status", "published").eq("review_state", "clear").is("taken_at", null);

// Del 0 är fasta sidor och landningssidor. Resten är annonser, uppdelade i lagom stora filer.
export async function generateSitemaps() {
  // Körs även när appen byggs, då nyckeln och databasen kan saknas. Antalet räknas om vid varje besök.
  if (!process.env.SUPABASE_SECRET_KEY) return [{ id: 0 }];
  const { count } = await active("id", { count: "exact", head: true });
  return Array.from({ length: 1 + Math.ceil((count ?? 0) / SIZE) }, (_, id) => ({ id }));
}

export default async function sitemap(props: { id: Promise<string> }): Promise<MetadataRoute.Sitemap> {
  const id = Number(await props.id);
  const [categories, counts, limit] = await Promise.all([getCategories(), getLandingCounts(), getIndexLimit()]);
  if (id > 0) {
    const { data, error } = await active("id,short_id,slug,kind,category_id,city_slug,updated_at").order("published_at").range((id - 1) * SIZE, id * SIZE - 1);
    if (error) throw new Error(error.message);
    return (data as unknown as (ListingRef & { updated_at: string })[]).map((l) => ({ url: site + listingHref(l, categories), lastModified: l.updated_at }));
  }
  const pages = (key: Parameters<typeof sumBy>[1], url: (c: { category: string; city_slug: string }) => string) =>
    [...sumBy(counts, key).values()].filter((c) => c.n >= limit).map((c) => ({ url: site + url(c), lastModified: c.latest }));
  return [
    { url: site }, { url: `${site}/hjalp` }, { url: `${site}/kontakt` },
    ...infoPages.map((p) => ({ url: `${site}/${p.slug}` })),
    ...pages((c) => c.category, (c) => `/${c.category}`),
    ...pages((c) => c.city_slug, (c) => `/orter/${c.city_slug}`),
    ...pages((c) => `${c.category}/${c.city_slug}`, (c) => `/${c.category}/${c.city_slug}`),
  ];
}