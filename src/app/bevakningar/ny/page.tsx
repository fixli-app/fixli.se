import type { Metadata } from "next";
import { getCategories } from "@/lib/listings";
import { requireUser } from "@/lib/social";
import { createClient } from "@/lib/supabase";
import { parseFilters } from "@/lib/shared";
import { WatchForm } from "../watch-form";

export const metadata: Metadata = { title: "Ny bevakning", robots: { index: false } };

export default async function NewWatch({ searchParams }: PageProps<"/bevakningar/ny">) {
  const params = await searchParams;
  const user = await requireUser(`/bevakningar/ny?${new URLSearchParams(params as Record<string, string>)}`);
  const f = parseFilters(params);
  const supabase = await createClient();
  const [categories, { data }] = await Promise.all([getCategories(), supabase.from("notification_settings").select("push_enabled").eq("user_id", user.id).single()]);
  const chosen = categories.filter((c) => f.kategori.includes(c.slug));
  const box = f.omrade;
  return (
    <div className="wrap max-w-4xl pt-8 lg:pt-12">
      <h1 className="mb-8 text-3xl font-extrabold sm:text-4xl">Ny bevakning</h1>
      <WatchForm categories={categories} pushOn={Boolean(data?.push_enabled)} initial={{
        name: [chosen[0]?.name ?? f.q, f.plats].filter(Boolean).join(", "), kind: f.typ ? (f.typ === "soker" ? "seek" : "offer") : null,
        category_ids: chosen.map((c) => c.id), keywords: f.q ? [f.q] : [], max_price: f.maxpris, place: f.plats,
        ...(box ? { area: { type: "Polygon", coordinates: [[[box[0], box[1]], [box[2], box[1]], [box[2], box[3]], [box[0], box[3]], [box[0], box[1]]]] } } : { lat: f.lat, lng: f.lng, radius_m: f.radie * 1000 }),
      }} />
    </div>
  );
}