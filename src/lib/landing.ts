import "server-only";
import { cache } from "react";
import { createClient } from "./supabase";

export type LandingCount = { category: string; city: string; city_slug: string; n: number; latest: string };

export const getLandingCounts = cache(async (): Promise<LandingCount[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("landing_counts");
  if (error) throw new Error(`Landningssidor: ${error.message}`);
  return data;
});

export const getIndexLimit = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.from("app_settings").select("value").eq("key", "min_listings_for_index").single();
  return Number(data?.value ?? 3);
});

// Slår ihop raderna till antal per kategori, per ort eller per par.
export function sumBy(counts: LandingCount[], key: (c: LandingCount) => string) {
  const sums = new Map<string, { n: number; latest: string; city: string; city_slug: string; category: string }>();
  for (const c of counts) {
    const old = sums.get(key(c));
    sums.set(key(c), { ...c, n: (old?.n ?? 0) + Number(c.n), latest: old && old.latest > c.latest ? old.latest : c.latest });
  }
  return sums;
}