import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { HandHelping, Plus, Printer, Repeat } from "lucide-react";
import { KindBadge } from "@/components/listing-card";
import { InterestActions } from "@/components/social";
import { getCategories } from "@/lib/listings";
import { formatDate, listingHref, mainCategory, personName, priceLabel, type ListingSummary } from "@/lib/shared";
import { getDecisions, getInterestCounts, getMyOngoing } from "@/lib/social";
import { createClient, getUser } from "@/lib/supabase";
import { StatusActions } from "./status-actions";

export const metadata: Metadata = { title: "Mina annonser", robots: { index: false } };

type Row = Pick<ListingSummary, "id" | "short_id" | "slug" | "kind" | "title" | "category_id" | "price_type" | "price_amount" | "city" | "city_slug"> & {
  status: string; review_state: string; expires_at: string | null; created_at: string; taken_at: string | null;
};

function statusText(row: Row) {
  if (row.review_state === "pending") return "Granskas";
  if (row.status === "published" && row.taken_at) return "Pågående";
  if (row.status === "published") return row.expires_at ? `Syns till ${formatDate(row.expires_at)}` : "Syns för alla";
  return { draft: "Utkast", paused: "Pausad", completed: "Klar", expired: "Har gått ut", hidden: "Borttagen av Fixli" }[row.status] ?? row.status;
}

export default async function MyListings() {
  const user = await getUser();
  if (!user) redirect("/logga-in?till=/mina-annonser");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("listings")
    .select("id,short_id,slug,kind,title,category_id,price_type,price_amount,city,city_slug,status,review_state,expires_at,created_at,taken_at")
    .eq("owner_id", user.id)
    .neq("status", "removed")
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Mina annonser: ${error.message}`);
  const rows = data as Row[];
  const [categories, counts, chosen] = await Promise.all([getCategories(), getInterestCounts(), getMyOngoing()]);

  const decisions = rows.some((r) => r.status === "hidden") ? await getDecisions() : [];
  // Annonsens eget beslut, eller avstängningen av kontot.
  const decisionFor = (row: Row) => decisions.find((d) => (row.review_state === "rejected" ? d.target_id === row.id && d.action === "reject" : d.action === "suspend"));

  return (
    <div className="wrap max-w-4xl pt-8 lg:pt-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-extrabold sm:text-4xl">Mina annonser</h1>
        <Link href="/skapa" className="btn"><Plus size={20} aria-hidden /> Skapa annons</Link>
      </div>
      {rows.length ? (
        <ul className="mt-8 space-y-4">
          {rows.map((row) => {
            const live = row.status === "published" && row.review_state === "clear";
            const decision = row.status === "hidden" ? decisionFor(row) : undefined;
            const ongoing = row.status === "published" ? chosen.filter((i) => i.listing.id === row.id) : [];
            const ended = row.status === "completed" || row.status === "hidden";
            return (
              <li key={row.id} className={`rounded-3xl border border-line bg-surface p-4 sm:p-5 ${row.status === "completed" ? "opacity-75" : ""}`}>
                <div className="flex gap-4">
                  <Image src={mainCategory(categories, row.category_id)?.image ?? "/kategorier/ovrigt.webp"} alt="" width={160} height={160} sizes="96px" className="size-20 shrink-0 rounded-xl object-cover sm:size-24" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <KindBadge kind={row.kind} />
                      <span className="flex items-center gap-1.5 text-sm font-semibold"><span aria-hidden className={`size-2 rounded-full ${live ? "bg-primary" : "bg-muted"}`} />{statusText(row)}</span>
                    </div>
                    <h2 className="mt-1.5 text-lg font-bold leading-snug">
                      {ended || !row.city_slug ? row.title || "Utan rubrik" : <Link href={listingHref(row, categories)} className="hover:text-primary hover:underline">{row.title}</Link>}
                    </h2>
                    <p className="text-muted">{priceLabel(row)}{row.city && `, ${row.city}`}</p>
                    {(counts[row.id] ?? 0) > 0 && (
                      <Link href={`/mina-annonser/${row.id}`} className="link mt-1 inline-flex min-h-11 items-center gap-2"><HandHelping size={19} aria-hidden /> {counts[row.id]} har svarat</Link>
                    )}
                  </div>
                </div>
                {decision && (
                  <p className="mt-3 rounded-2xl bg-seek-tint p-4">{decision.reason} <Link href={`/beslut/${decision.id}`} className="link">{decision.appeal ? "Se din överklagan" : "Läs mer och överklaga"}</Link></p>
                )}
                {row.status !== "draft" && row.status !== "hidden" && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {live && !row.taken_at && <Link href={`/affisch/${row.id}`} className="chip"><Printer size={17} aria-hidden /> Skriv ut affisch</Link>}
                    {ended && <Link href={`/skapa?kopia=${row.id}`} className="chip"><Repeat size={17} aria-hidden /> Gör om</Link>}
                  </div>
                )}
                {ongoing.map((i) => (
                  <div key={i.id} className="mt-4 space-y-3 border-t border-line pt-4"><p className="font-semibold">{personName(i.other)} är vald. Andra ser bara att uppdraget pågår.</p><InterestActions interest={i} /></div>
                ))}
                {row.status === "completed" && row.kind === "seek" && row.review_state === "clear" && <p className="mt-3 text-sm text-muted">Visas som anonymt exempel i sex månader, utan ditt namn, dina bilder och kontaktuppgifter. Ta bort annonsen om du inte vill det.</p>}
                {row.status !== "hidden" && !ongoing.length && <div className="mt-4 border-t border-line pt-4"><StatusActions id={row.id} status={row.status} /></div>}
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="mt-8 grid items-center gap-6 rounded-3xl bg-tint p-6 sm:grid-cols-[1fr_14rem] sm:p-10">
          <div>
            <h2 className="text-2xl font-bold">Du har inga annonser än</h2>
            <p className="mt-2 text-muted">Behöver du en hand med något, eller har du en timme över? Det tar ett par minuter att lägga upp en annons.</p>
          </div>
          <Image src="/bilder/hjalp.webp" alt="" width={1000} height={1000} sizes="224px" className="mx-auto h-auto w-44 rounded-2xl bg-white p-3 sm:w-full" />
        </div>
      )}
    </div>
  );
}