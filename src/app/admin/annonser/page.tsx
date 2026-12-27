import Link from "next/link";
import { getCategories } from "@/lib/listings";
import { ageLabel, KINDS, listingHref, type ListingRef } from "@/lib/shared";
import { requireStaff } from "@/lib/staff";
import { createClient } from "@/lib/supabase";
import { Decide } from "../controls";

const names: Record<string, string> = {
  draft: "Utkast", pending: "Väntar på bekräftelse", published: "Uppe", paused: "Pausad", completed: "Klar", expired: "Utgången", removed: "Borttagen av ägaren", hidden: "Borttagen av Fixli",
};

export default async function AdminListings({ searchParams }: PageProps<"/admin/annonser">) {
  await requireStaff("/admin/annonser");
  const { status } = await searchParams;
  const chosen = typeof status === "string" && names[status] ? status : "";
  const supabase = await createClient();
  let query = supabase.from("listings").select("id,short_id,slug,kind,title,category_id,city,city_slug,price_type,price_amount,status,review_state,created_at,owner_id,taken_at");
  if (chosen) query = query.eq("status", chosen);
  const { data, error } = await query.order("created_at", { ascending: false }).limit(100);
  if (error) throw new Error(error.message);
  const rows = data as (ListingRef & { review_state: string; created_at: string; owner_id: string | null; taken_at: string | null })[];
  const categories = await getCategories();
  return (
    <>
      <nav aria-label="Status" className="mb-5 flex flex-wrap gap-1">
        {[["", "Alla"], ...Object.entries(names)].map(([key, label]) => (
          <Link key={key} href={key ? `/admin/annonser?status=${key}` : "/admin/annonser"} aria-current={chosen === key ? "true" : undefined} className="rounded-full px-3.5 py-2 text-sm font-semibold text-muted hover:text-ink aria-[current]:bg-tint aria-[current]:text-primary">{label}</Link>
        ))}
      </nav>
      <ul className="divide-y divide-line overflow-hidden rounded-3xl border border-line bg-surface">
        {rows.map((l) => (
          <li key={l.id} className="grid gap-3 p-4 sm:p-5 lg:grid-cols-[1fr_minmax(auto,26rem)] lg:items-center">
            <div className="min-w-0">
              <p className="font-bold">
                {l.status === "published" && l.review_state === "clear" ? <Link href={listingHref(l, categories)} className="hover:text-primary hover:underline">{l.title}</Link> : l.title || "Utan rubrik"}
              </p>
              <p className="flex flex-wrap gap-x-3 text-sm text-muted">
                <span>{names[l.status]}{l.review_state === "pending" && ", granskas"}{l.status === "published" && l.taken_at && ", pågår"}</span><span>{KINDS[l.kind]}</span><span>{l.city ?? "Ingen ort"}</span><span>{ageLabel(l.created_at)}</span>
                {l.owner_id && <Link href={`/profil/${l.owner_id}`} className="underline">Profil</Link>}
              </p>
            </div>
            {l.status !== "removed" && <Decide choices={(l.status === "hidden" ? ["restore" as const] : l.review_state === "pending" ? ["approve" as const, "reject" as const] : ["reject" as const]).map((action) => ({ type: "listing", id: l.id, action }))} />}
          </li>
        ))}
        {!rows.length && <li className="p-6 text-muted">Inga annonser här.</li>}
      </ul>
    </>
  );
}
