import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { getCategories } from "@/lib/listings";
import { listingHref, mainCategory, priceLabel, timingLabel, type ListingSummary } from "@/lib/shared";
import { requireUser } from "@/lib/social";
import { createClient } from "@/lib/supabase";
import { PrintButton } from "./print-button";

export const metadata: Metadata = { title: "Affisch", robots: { index: false } };

export default async function PosterPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireUser(`/affisch/${id}`);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_my_listing", { p_id: id });
  if (error || data.status !== "published") notFound();
  const listing = data as ListingSummary & { description: string };
  const categories = await getCategories();
  const url = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://fixli.se") + listingHref(listing, categories);
  const qr = await QRCode.toString(url, { type: "svg", margin: 0, errorCorrectionLevel: "M" });
  return (
    <div className="px-4 pt-8">
      <div className="mx-auto mb-6 flex max-w-[50rem] flex-wrap items-center justify-between gap-3 print:hidden"><p className="text-muted">Skriv ut och sätt upp i trapphuset eller i mataffären. Den som skannar koden kommer direkt till annonsen.</p><PrintButton /></div>
      <article className="poster mx-auto flex aspect-[210/297] max-w-[50rem] flex-col rounded-3xl border border-[#cfdedc] bg-white p-[7%] text-[#263238] print:max-w-none print:rounded-none print:border-0">
        <p className="self-start rounded-full bg-[#00786d] px-6 py-2 text-2xl font-bold text-white">{listing.kind === "seek" ? "Hjälp sökes" : "Hjälp erbjudes"}</p>
        <h1 className="mt-8 break-words text-5xl font-extrabold leading-tight sm:text-6xl">{listing.title}</h1>
        <p className="mt-6 text-4xl font-bold text-[#00786d]">{priceLabel(listing)}</p>
        <p className="mt-2 text-2xl">{[listing.city, timingLabel(listing), mainCategory(categories, listing.category_id)?.name].filter(Boolean).join(", ")}</p>
        <p className="mt-6 line-clamp-6 whitespace-pre-line text-2xl leading-relaxed">{listing.description}</p>
        <div className="mt-auto flex items-end justify-between gap-8 pt-8">
          <div><Image src="/bilder/symbol.webp" alt="" width={64} height={64} className="inline" /> <Image src="/bilder/ordbild.webp" alt="Fixli" width={122} height={48} className="inline" /><p className="mt-3 text-2xl font-semibold">Skanna koden och svara</p></div>
          <div role="img" aria-label="QR-kod till annonsen" className="size-48 shrink-0" dangerouslySetInnerHTML={{ __html: qr }} />
        </div>
      </article>
    </div>
  );
}