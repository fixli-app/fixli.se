"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Search } from "lucide-react";
import { parseFilters, searchHref, type Category, type Filters, type ListingSummary } from "@/lib/shared";

const ResultsMap = dynamic(() => import("@/components/karta/results-map"), { ssr: false });

// Kartan laddas först när den närmar sig skärmen, så att startsidan öppnas snabbt.
export function Nearby({ title, listings, total, categories, cards, href }: {
  title: string; listings: ListingSummary[]; total: number; categories: Category[]; cards: { id: string; card: React.ReactNode }[]; href: string;
}) {
  const [near, setNear] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const [area, setArea] = useState<Filters["omrade"]>(null);
  const holder = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLUListElement>(null);
  const filters = useMemo(() => parseFilters({}), []);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      setNear(true);
      observer.disconnect();
    }, { rootMargin: "300px" });
    observer.observe(holder.current!);
    return () => observer.disconnect();
  }, []);
  function select(id: string | null) {
    setActive(id);
    const item = id && row.current?.querySelector<HTMLElement>(`[data-id="${id}"]`);
    if (item && row.current) row.current.scrollTo({ left: item.offsetLeft - row.current.offsetLeft - 16, top: item.offsetTop - row.current.offsetTop - 8, behavior: "smooth" });
  }
  return (
    <section className="wrap pt-14" aria-labelledby="nara">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
        <h2 id="nara" className="text-2xl font-bold sm:text-3xl">{title}</h2>
        <Link href={href} className="link flex min-h-11 items-center gap-2">{total > 3 ? `Se alla ${total.toLocaleString("sv-SE")} på kartan` : "Öppna kartan"} <ArrowRight size={18} aria-hidden /></Link>
      </div>
      <div className="mt-5 grid gap-4 lg:h-[34rem] lg:grid-cols-[1.35fr_1fr]">
        <div ref={holder} className="relative h-72 overflow-hidden rounded-3xl border border-line bg-tint sm:h-96 lg:h-full">
          {near && <ResultsMap embedded listings={listings} categories={categories} filters={filters} activeId={active} onSelect={select} onHover={setActive} onArea={setArea} />}
          {area && <Link href={searchHref({ omrade: area })} className="btn absolute bottom-4 left-1/2 -translate-x-1/2 whitespace-nowrap shadow-lg"><Search size={18} aria-hidden /> Visa alla här</Link>}
        </div>
        <ul ref={row} className="-mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-3 sm:-mx-6 sm:scroll-px-6 sm:px-6 lg:mx-0 lg:block lg:space-y-3 lg:overflow-y-auto lg:px-1 lg:py-1">
          {cards.map(({ id, card }) => (
            <li key={id} data-id={id} onMouseEnter={() => setActive(id)} onMouseLeave={() => setActive(null)} className={`w-[19.5rem] max-w-[85vw] shrink-0 snap-start rounded-2xl transition-shadow lg:w-auto lg:max-w-none ${active === id ? "ring-2 ring-primary" : ""}`}>{card}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}
