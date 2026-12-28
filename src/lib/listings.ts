import "server-only";
import { cache } from "react";
import type { Category, Filters, Interest, Kind, ListingImage, ListingSummary, Ongoing, Person, PriceType, Timing } from "./shared";
import { createClient } from "./supabase";

export type ListingDetail = Omit<ListingSummary, "excerpt" | "distance_m" | "image"> & {
  images: ListingImage[];
  status: string;
  review_state: string;
  description: string;
  swap_offer: string | null;
  recurrence: string | null;
  expires_at: string | null;
  updated_at: string;
  is_owner: boolean;
  taken: boolean;
  // Saknas för den som är utloggad. Då finns bara poster, utan namn.
  owner: Person | null;
  poster: { rating: number | null; reviews: number; reply_minutes: number | null } | null;
  indexable: boolean;
  my_interest: Interest["status"] | null;
  channels: ("phone" | "email" | "other" | "address")[];
};

// Ett avslutat uppdrag, rensat från allt som pekar ut någon.
export type Example = Pick<ListingSummary, "short_id" | "slug" | "kind" | "title" | "category_id" | "price_type" | "price_amount" | "city" | "city_slug"> & {
  description: string; ended_month: string; indexable: boolean;
};

export type OwnListing = {
  // Saknas när en tidigare annons används som mall.
  id: string | null;
  kind: Kind;
  title: string;
  description: string;
  category_id: number | null;
  price_type: PriceType;
  price_amount: number | null;
  swap_offer: string | null;
  timing: Timing;
  starts_on: string | null;
  recurrence: string | null;
  urgent: boolean;
  city: string | null;
  status: string;
  address: string | null;
  share_address: boolean;
  lat: number | null;
  lng: number | null;
  contact: Record<"phone" | "email" | "other", string | null> & Record<"show_phone" | "show_email" | "show_other", boolean>;
};

export const getCategories = cache(async (): Promise<Category[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("categories")
    .select("id,parent_id,slug,name,description,keywords,image,requires_license")
    .eq("active", true)
    .order("sort")
    .order("id");
  if (error) throw new Error(`Kategorier: ${error.message}`);
  return data;
});

export async function searchListings(filters: Partial<Filters>, categories: Category[], limit = 300, citySlug?: string) {
  const supabase = await createClient();
  const ids = categories.filter((c) => filters.kategori?.includes(c.slug)).map((c) => c.id);
  const near = filters.lat != null && filters.lng != null;
  const { data, error } = await supabase.rpc("search_listings", {
    p_q: filters.q || null,
    p_kind: filters.typ ? (filters.typ === "soker" ? "seek" : "offer") : null,
    p_categories: ids.length ? ids : null,
    p_city: citySlug ?? null,
    p_lat: near ? filters.lat : null,
    p_lng: near ? filters.lng : null,
    // En vald kartruta ersätter radien.
    p_radius_m: near && !filters.omrade ? (filters.radie ?? 10) * 1000 : null,
    p_bbox: filters.omrade ?? null,
    p_price_types: filters.ersattning?.length ? filters.ersattning : null,
    p_max_price: filters.maxpris ?? null,
    p_timing: filters.nar?.length ? filters.nar : null,
    p_with_image: filters.bild ?? false,
    p_verified: filters.konto ?? false,
    p_sort: filters.sort === "narmast" && near ? "nearest" : "newest",
    p_limit: limit,
  });
  if (error) throw new Error(`Sökning: ${error.message}`);
  const rows = data as (ListingSummary & { total: number })[];
  return { listings: rows as ListingSummary[], total: rows[0]?.total ?? 0 };
}

// Filter som handlar om innehållet ger inga pågående, eftersom träffen annars skulle avslöja vad som är dolt.
export async function getOngoing(filters: Filters, categories: Category[]): Promise<Ongoing[]> {
  if (filters.typ === "erbjuder" || filters.q || filters.maxpris || filters.bild || filters.konto || filters.ersattning.length || filters.nar.length) return [];
  const supabase = await createClient();
  const ids = categories.filter((c) => filters.kategori.includes(c.slug)).map((c) => c.id);
  const near = filters.lat !== null && filters.lng !== null && !filters.omrade;
  const { data, error } = await supabase.rpc("ongoing_listings", {
    p_categories: ids.length ? ids : null, p_lat: near ? filters.lat : null, p_lng: near ? filters.lng : null,
    p_radius_m: near ? filters.radie * 1000 : null, p_bbox: filters.omrade,
  });
  if (error) throw new Error(`Pågående: ${error.message}`);
  return data;
}

// Skiljer ett pågående uppdrag från en adress som inte finns.
export async function getTaken(shortId: string): Promise<{ category: string; city: string } | null> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("listing_state", { p_short_id: shortId });
  return data?.state === "taken" ? data : null;
}

export const getExample = cache(async (shortId: string): Promise<Example | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_example", { p_short_id: shortId });
  if (error) throw new Error(`Exempel: ${error.message}`);
  return data;
});

export const getListing = cache(async (shortId: string): Promise<ListingDetail | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_listing", { p_short_id: shortId });
  if (error) throw new Error(`Annons: ${error.message}`);
  return data;
});
