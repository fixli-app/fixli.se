import type { MetadataRoute } from "next";
import { film } from "@/lib/film";
import { getIndexLimit, getLandingCounts, sumBy } from "@/lib/landing";
import { getCategories } from "@/lib/listings";
import { infoPages } from "@/lib/pages";
import { listingHref, type ListingRef } from "@/lib/shared";
import { createServiceClient } from "@/lib/supabase";
import { site } from "@/lib/site";

// Supabase lämnar högst 1000 rader per fråga. Med fler per del skulle resten saknas utan att det märks.
const SIZE = 1000;
export const dynamic = "force-dynamic";

const active = (columns: string, options = {}) =>
  createServiceClient().from("listings").select(columns, options).eq("status", "published").eq("review_state", "clear").eq("indexable", true).is("taken_at", null);

// Del 0 är fasta sidor, landningssidor och avslutade uppdrag. Resten är annonser, uppdelade i lagom stora filer.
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
  const examples = await createServiceClient().rpc("sitemap_examples");
  if (examples.error) throw new Error(examples.error.message);
  const pages = (key: Parameters<typeof sumBy>[1], url: (c: { category: string; city_slug: string }) => string) =>
    [...sumBy(counts, key).values()].filter((c) => c.n >= limit).map((c) => ({ url: site + url(c), lastModified: c.latest }));
  return [
    { url: site }, { url: `${site}/hjalp` }, { url: `${site}/kontakt` }, { url: `${site}/installera` },
    {
      url: `${site}/smajobb`,
      images: ["smajobb-nara-dig", "smajobb-steg-1", "smajobb-steg-2"].map((name) => `${site}/bilder/${name}.webp`),
      videos: [{ title: film.title, description: film.description, thumbnail_loc: site + film.poster, content_loc: site + film.src, duration: film.seconds, publication_date: film.published }],
    },
    { url: `${site}/tjana-extra-pengar`, images: [`${site}/bilder/hjalp.webp`, `${site}/bilder/tjana-extra-tradgard.webp`] },
    ...infoPages.map((p) => ({ url: `${site}/${p.slug}` })),
    ...pages((c) => c.category, (c) => `/${c.category}`),
    ...pages((c) => c.city_slug, (c) => `/orter/${c.city_slug}`),
    ...pages((c) => `${c.category}/${c.city_slug}`, (c) => `/${c.category}/${c.city_slug}`),
    ...(examples.data as (ListingRef & { ended_at: string })[]).map((e) => ({ url: site + listingHref(e, categories), lastModified: e.ended_at })),
  ];
}