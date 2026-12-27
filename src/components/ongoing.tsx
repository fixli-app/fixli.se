"use client";

import Image from "next/image";
import { useState } from "react";
import { MapPin } from "lucide-react";
import { ListingCard, OngoingBadge } from "@/components/listing-card";
import type { Category, Ongoing } from "@/lib/shared";

function HiddenCard({ item, categories }: { item: Ongoing; categories: Category[] }) {
  const category = categories.find((c) => c.id === item.category_id);
  return (
    <article className="flex h-full gap-4 overflow-hidden rounded-2xl border border-line bg-surface p-3">
      <div className="h-auto min-h-24 w-28 shrink-0 overflow-hidden rounded-xl sm:w-32">
        <Image src={category?.image ?? "/kategorier/ovrigt.webp"} alt="" width={240} height={240} className="h-full w-full scale-110 object-cover opacity-60 blur-[6px]" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col py-0.5">
        <div><OngoingBadge /></div>
        {/* Påhittad text. Det riktiga innehållet skickas aldrig hit. */}
        <p aria-hidden className="mt-2 select-none text-lg font-bold leading-snug text-muted blur-[6px]">Uppdraget är taget</p>
        <p aria-hidden className="select-none font-extrabold text-muted blur-[6px]">000 kr</p>
        <p className="mt-auto flex flex-wrap items-center gap-x-3 pt-1 text-sm text-muted">
          <span className="inline-flex items-center gap-1"><MapPin size={14} aria-hidden /> {item.city}</span><span>{category?.name}</span>
        </p>
      </div>
    </article>
  );
}

export function OngoingList({ items, categories, wide = false }: { items: Ongoing[]; categories: Category[]; wide?: boolean }) {
  const [all, setAll] = useState(false);
  if (!items.length) return null;
  const shown = all ? items : items.slice(0, 3);
  return (
    <section aria-labelledby="pagaende" className="mt-8">
      <h2 id="pagaende" className="text-lg font-bold">Pågående ({items.length})</h2>
      <p className="mb-3 mt-0.5 text-sm text-muted">Här är någon redan vald. De försvinner när de är klara.</p>
      <ul className={`grid gap-3 ${wide ? "md:grid-cols-2 lg:grid-cols-3" : ""}`}>
        {shown.map((item) => <li key={item.key}>{item.listing ? <ListingCard listing={item.listing} categories={categories} ongoing /> : <HiddenCard item={item} categories={categories} />}</li>)}
      </ul>
      {items.length > shown.length && <button type="button" className="btn-quiet mt-4 w-full" onClick={() => setAll(true)}>Visa alla pågående</button>}
    </section>
  );
}
