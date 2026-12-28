"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { BellPlus, ChevronDown, LayoutList, LoaderCircle, Map as MapIcon, Plus, RotateCw, Search, SlidersHorizontal, X } from "lucide-react";
import { InviteButton } from "@/components/invite-button";
import { ListingCard } from "@/components/listing-card";
import { OngoingList } from "@/components/ongoing";
import { PlaceInput } from "@/components/place-input";
import { PRICE_TYPES, searchHref, TIMINGS, type Category, type Filters, type ListingSummary, type Ongoing, type Place } from "@/lib/shared";
import { FilterDialog } from "./filter-dialog";

const ResultsMap = dynamic(() => import("./results-map"), {
  ssr: false,
  loading: () => <div className="grid h-full place-items-center bg-tint text-muted"><LoaderCircle aria-label="Kartan laddas" className="animate-spin" /></div>,
});

type Snap = "peek" | "half";
const SHEET: Record<Snap, string> = { peek: "calc(100% - 5.25rem)", half: "52%" };
const PAGE = 30;
// Hur långt ner i varje sökning man har bläddrat, så att man hamnar rätt när man går tillbaka från en annons.
const opened = new Map<string, number>();

const desktop = "(min-width: 1024px)";
const subscribe = (listener: () => void) => {
  const query = window.matchMedia(desktop);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
};
const useDesktop = () => useSyncExternalStore(subscribe, () => window.matchMedia(desktop).matches, () => false);

export function Explore({ filters, categories, listings, total, ongoing, placeMissing }: {
  filters: Filters;
  categories: Category[];
  listings: ListingSummary[];
  total: number;
  ongoing: Ongoing[];
  placeMissing: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [selected, setSelected] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [area, setArea] = useState<Filters["omrade"]>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [snap, setSnap] = useState<Snap>("half");
  const key = searchHref(filters);
  const [shown, setShown] = useState(() => opened.get(key) ?? PAGE);
  // På datorn syns kartan och listan bredvid varandra. På mindre skärmar väljer man, och valet ligger i adressen.
  const list = useSearchParams().get("vy") === "lista";
  const wide = useDesktop();
  const form = useRef<HTMLFormElement>(null);
  const [formGone, setFormGone] = useState(false);
  const sheet = useRef<HTMLElement>(null);
  const drag = useRef<{ start: number; top: number; moved: boolean } | null>(null);
  const typedPlace = useRef<{ place: Place | null; text: string } | null>(null);

  const [previous, setPrevious] = useState(listings);
  if (previous !== listings) {
    setPrevious(listings);
    setSelected(null);
    setArea(null);
    setShown(opened.get(key) ?? PAGE);
  }

  const hrefFor = useCallback((next: Partial<Filters>, asList: boolean) => {
    const href = searchHref(next);
    return asList ? `${href}${href.includes("?") ? "&" : "?"}vy=lista` : href;
  }, []);
  const go = useCallback((next: Partial<Filters>) => {
    if (list) window.scrollTo({ top: 0 });
    startTransition(() => router.push(hrefFor({ ...filters, ...next }, list), { scroll: false }));
  }, [filters, router, list, hrefFor]);
  const show = useCallback((asList: boolean) => {
    window.history.replaceState(null, "", hrefFor(filters, asList));
    window.scrollTo({ top: 0 });
    setSelected(null);
    setSnap("half");
  }, [filters, hrefFor]);

  // När sökrutan har rullat ur bild följer knapparna med längst ner i stället.
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setFormGone(!entry!.isIntersecting), { rootMargin: "-72px 0px 0px" });
    observer.observe(form.current!);
    return () => observer.disconnect();
  }, []);

  const select = useCallback((id: string | null) => {
    setSelected(id);
    if (!id) return;
    setSnap("peek");
    if (window.matchMedia(desktop).matches) {
      document.getElementById(`annons-${id}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }, []);

  const current = listings.find((l) => l.id === selected);
  const extra = filters.kategori.length + filters.ersattning.length + filters.nar.length + [filters.maxpris, filters.bild, filters.konto].filter(Boolean).length;
  const chips: [string, Partial<Filters>][] = [
    ...(filters.omrade ? [["Valt område på kartan", { omrade: null }] as [string, Partial<Filters>]] : []),
    ...filters.kategori.map((slug): [string, Partial<Filters>] => [
      categories.find((c) => c.slug === slug)?.name ?? slug, { kategori: filters.kategori.filter((s) => s !== slug) },
    ]),
    ...filters.ersattning.map((t): [string, Partial<Filters>] => [PRICE_TYPES[t], { ersattning: filters.ersattning.filter((v) => v !== t) }]),
    ...(filters.maxpris ? [[`Högst ${filters.maxpris.toLocaleString("sv-SE")} kr`, { maxpris: null }] as [string, Partial<Filters>]] : []),
    ...(filters.bild ? [["Med egna bilder", { bild: false }] as [string, Partial<Filters>]] : []),
    ...(filters.konto ? [["Verifierade konton", { konto: false }] as [string, Partial<Filters>]] : []),
    ...filters.nar.map((t): [string, Partial<Filters>] => [TIMINGS[t], { nar: filters.nar.filter((v) => v !== t) }]),
  ];

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const q = String(new FormData(event.currentTarget).get("q") ?? "").trim();
    const typed = typedPlace.current;
    typedPlace.current = null;
    go({ q, ...(typed ? { plats: typed.text.trim(), lat: typed.place?.lat ?? null, lng: typed.place?.lng ?? null, omrade: null } : {}) });
  }

  function onPointerMove(event: React.PointerEvent) {
    if (!drag.current || !sheet.current) return;
    const delta = event.clientY - drag.current.start;
    if (Math.abs(delta) > 6) drag.current.moved = true;
    if (!drag.current.moved) return;
    const height = sheet.current.parentElement!.clientHeight;
    sheet.current.style.transition = "none";
    sheet.current.style.setProperty("--sheet", `${Math.min(Math.max(drag.current.top + delta, 0), height - 84)}px`);
  }

  function onPointerUp() {
    if (!drag.current || !sheet.current) return;
    const { moved } = drag.current;
    drag.current = null;
    sheet.current.style.transition = "";
    if (!moved) return;
    const position = sheet.current.offsetTop / sheet.current.parentElement!.clientHeight;
    // Drar man upp listan helt byter sidan till listvyn.
    if (position < 0.26) return show(true);
    const next: Snap = position < 0.7 ? "half" : "peek";
    sheet.current.style.setProperty("--sheet", SHEET[next]);
    setSnap(next);
  }

  return (
    <div className={`flex flex-col lg:h-[calc(100dvh-4.5rem)] ${list ? "" : "h-[calc(100dvh-4.5rem-4rem-env(safe-area-inset-bottom))] md:h-[calc(100dvh-4.5rem)]"}`}>
      <div className="relative z-20 border-b border-line bg-surface px-3 py-3 sm:px-5">
        <form ref={form} onSubmit={submit} role="search" className="grid grid-cols-[1fr_auto] gap-2 lg:flex">
          <div className="flex gap-2 max-lg:col-span-2 lg:w-72">
          <div className="relative min-w-0 flex-1">
            <Search size={20} aria-hidden className="absolute left-4 top-3.5 text-muted" />
            <input key={filters.q} name="q" type="search" defaultValue={filters.q} maxLength={80} aria-label="Sökord" placeholder="Vad gäller det?" className="field pl-11" />
          </div>
          <div role="group" aria-label="Visa som" className="flex shrink-0 rounded-xl bg-page p-1 lg:hidden">
            {([[false, "Karta", MapIcon], [true, "Lista", LayoutList]] as const).map(([value, label, Icon]) => (
              <button key={label} type="button" aria-pressed={list === value} onClick={() => show(value)} className="flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold text-muted transition-colors aria-pressed:bg-surface aria-pressed:text-ink aria-pressed:shadow-sm">
                <Icon size={17} aria-hidden /> {label}
              </button>
            ))}
          </div>
          </div>
          <PlaceInput
            label="Plats"
            value={filters.plats}
            className="lg:w-72"
            onChange={(place, text) => {
              typedPlace.current = { place, text };
              if (place || !text) {
                typedPlace.current = null;
                go({ plats: text, lat: place?.lat ?? null, lng: place?.lng ?? null, omrade: null });
              }
            }}
          />
          <button type="button" onClick={() => setFilterOpen(true)} className="btn-quiet px-4">
            <SlidersHorizontal size={20} aria-hidden />
            Filter
            {extra > 0 && <span className="grid size-6 place-items-center rounded-full bg-primary text-xs text-on-primary">{extra}</span>}
          </button>
          <button className="sr-only">Sök</button>
          <div role="group" aria-label="Typ av annons" className="flex rounded-xl bg-page p-1 max-lg:col-span-2 lg:ml-auto">
            {([["", "Alla"], ["soker", "Söker hjälp"], ["erbjuder", "Erbjuder hjälp"]] as const).map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={filters.typ === value}
                onClick={() => go({ typ: value })}
                className="min-h-10 flex-1 cursor-pointer whitespace-nowrap rounded-lg px-4 text-sm font-semibold text-muted transition-colors hover:text-ink aria-pressed:bg-surface aria-pressed:text-ink aria-pressed:shadow-sm"
              >
                {label}
              </button>
            ))}
          </div>
        </form>
      </div>

      <div className={`relative flex-1 lg:grid lg:min-h-0 lg:grid-cols-[minmax(25rem,36rem)_1fr] lg:overflow-hidden ${list ? "" : "min-h-0 overflow-hidden"}`}>
        <section
          ref={sheet}
          aria-label="Annonser"
          aria-busy={pending}
          style={{ "--sheet": SHEET[snap] } as React.CSSProperties}
          className={`flex flex-col bg-page lg:z-10 lg:min-h-0 lg:border-r lg:border-line ${list ? "" : "z-10 min-h-0 max-lg:absolute max-lg:inset-x-0 max-lg:bottom-0 max-lg:top-(--sheet) max-lg:rounded-t-3xl max-lg:shadow-[0_-8px_30px_rgb(0_0_0/0.16)] max-lg:transition-[top] max-lg:duration-300"}`}
        >
          <div
            className={`shrink-0 px-4 pb-2 sm:px-5 lg:pt-4 ${list ? "pt-3" : "max-lg:cursor-grab max-lg:touch-none"}`}
            onPointerDown={(event) => {
              if (list || window.matchMedia(desktop).matches || (event.target as Element).closest("select, [data-fast]")) return;
              drag.current = { start: event.clientY, top: sheet.current!.offsetTop, moved: false };
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
          >
            {!list && (
              <button type="button" data-fast className="mx-auto grid h-6 w-24 cursor-pointer place-items-center lg:hidden" aria-label="Visa hela listan" onClick={() => show(true)}>
                <span className="h-1.5 w-11 rounded-full bg-line" />
              </button>
            )}
            <div className="flex min-h-11 items-center justify-between gap-3 max-[340px]:flex-wrap max-[340px]:gap-y-0">
              <h1 className="flex flex-wrap items-center gap-x-2 whitespace-nowrap text-lg font-bold leading-tight" aria-live="polite">
                {total === 1 ? "1 annons" : `${total.toLocaleString("sv-SE")} annonser`}{ongoing.length > 0 && <span className="text-sm font-semibold text-muted">+ {ongoing.length} pågående</span>}
                {pending && <LoaderCircle size={18} aria-label="Söker" className="animate-spin text-primary" />}
              </h1>
              <Link href={searchHref(filters).replace("/sok", "/bevakningar/ny")} data-fast className="ml-auto flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-primary hover:underline"><BellPlus size={18} aria-hidden /> <span className="max-[389px]:sr-only">Bevaka</span></Link>
              {/* Utan egen pil ritar Safari en grå systemruta, och iPhone zoomar in på text under 16 punkter. */}
              <span className="relative shrink-0">
                <select
                  aria-label="Sortera"
                  value={filters.sort}
                  onChange={(event) => go({ sort: event.target.value as Filters["sort"] })}
                  className="min-h-11 appearance-none rounded-lg bg-transparent pl-2 pr-7 text-base font-semibold sm:text-sm"
                >
                  <option value="nyast">Nyast först</option>
                  <option value="narmast" disabled={filters.lat === null}>Närmast först</option>
                </select>
                <ChevronDown size={16} aria-hidden className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2" />
              </span>
            </div>
          </div>

          <div className={`flex-1 px-4 pb-6 transition-opacity sm:px-5 lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain ${list ? "max-lg:pb-24" : "min-h-0 overflow-y-auto overscroll-contain"} ${pending ? "opacity-55" : ""}`}>
            {chips.length > 0 && (
              <ul className="mb-4 flex flex-wrap gap-2" aria-label="Valda filter">
                {chips.map(([label, next]) => (
                  <li key={label}>
                    <button type="button" onClick={() => go(next)} aria-label={`Ta bort ${label}`} className="flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full bg-tint pl-3.5 pr-2.5 text-sm font-semibold text-primary hover:bg-line">
                      {label} <X size={15} aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {placeMissing && (
              <p role="status" className="mb-4 rounded-xl bg-seek-tint p-4">
                Vi hittade inte platsen &quot;{filters.plats}&quot;. Här visas annonser från hela Sverige.
              </p>
            )}
            {total > listings.length && (
              <p className="mb-4 text-sm text-muted">{list && !wide ? `Här visas de ${listings.length} första. Välj en ort eller filtrera för att se fler.` : `Kartan visar de ${listings.length} första. Zooma in eller filtrera för att se fler.`}</p>
            )}
            {listings.length ? (
              <>
                <ul className={`grid gap-3 ${list ? "md:max-lg:grid-cols-2" : ""}`}>
                  {listings.slice(0, shown).map((listing, i) => (
                    <li
                      key={listing.id}
                      id={`annons-${listing.id}`}
                      className="scroll-my-4"
                      onPointerEnter={(event) => event.pointerType === "mouse" && setHovered(listing.id)}
                      onPointerLeave={() => setHovered(null)}
                    >
                      <ListingCard listing={listing} categories={categories} active={listing.id === selected || listing.id === hovered} priority={i < 3} />
                    </li>
                  ))}
                </ul>
                {shown < listings.length && (
                  <button type="button" className="btn-quiet mt-5 w-full" onClick={() => { opened.set(key, shown + PAGE); setShown(shown + PAGE); }}>Visa fler</button>
                )}
              </>
            ) : (
              <div className="rounded-3xl bg-tint p-6 sm:p-8">
                <h2 className="text-xl font-bold">Inga annonser här just nu</h2>
                <p className="mt-2 text-muted">Prova ett större område eller färre filter. Du kan också bli först med att lägga upp något här.</p>
                <div className="mt-5 flex flex-wrap gap-3">
                  <Link href="/skapa" className="btn"><Plus size={20} aria-hidden /> Skapa annons</Link>
                  <Link href={hrefFor({}, list)} className="btn-quiet"><RotateCw size={18} aria-hidden /> Visa hela Sverige</Link>
                  <InviteButton />
                </div>
              </div>
            )}
            <OngoingList items={ongoing} categories={categories} />
          </div>
        </section>

        {(!list || wide) && <div className="max-lg:absolute max-lg:inset-0 lg:relative">
          <ResultsMap
            listings={listings}
            ongoing={ongoing}
            categories={categories}
            filters={filters}
            activeId={hovered ?? selected}
            onSelect={select}
            onHover={setHovered}
            onArea={setArea}
            bottomPadding={typeof window !== "undefined" && window.innerWidth < 1024 ? 260 : 0}
          />
          {area && (
            <button type="button" onClick={() => go({ omrade: area })} className="btn absolute left-1/2 top-4 z-5 -translate-x-1/2 whitespace-nowrap rounded-full shadow-xl">
              <Search size={18} aria-hidden /> Sök i det här området
            </button>
          )}
          {current && (
            <div className="absolute inset-x-3 bottom-24 z-5 mx-auto max-w-md lg:bottom-8">
              <ListingCard listing={current} categories={categories} compact active />
              <button type="button" aria-label="Stäng" onClick={() => setSelected(null)} className="icon-btn absolute -right-2 -top-4 size-10 border border-line bg-surface shadow-md">
                <X size={18} aria-hidden />
              </button>
            </div>
          )}
        </div>}
      </div>

      {list && formGone && (
        <div className="pop fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom)+0.75rem)] z-20 mx-auto flex w-fit divide-x divide-on-primary/25 overflow-hidden rounded-full bg-primary font-semibold text-on-primary shadow-xl shadow-black/25 md:bottom-6 lg:hidden">
          <button type="button" onClick={() => show(false)} className="flex min-h-12 cursor-pointer items-center gap-2 pl-5 pr-4 hover:bg-primary-strong"><MapIcon size={19} aria-hidden /> Visa karta</button>
          <button type="button" onClick={() => setFilterOpen(true)} className="flex min-h-12 cursor-pointer items-center gap-2 pl-4 pr-5 hover:bg-primary-strong">
            <SlidersHorizontal size={19} aria-hidden /> Filter
            {extra > 0 && <span className="grid size-6 place-items-center rounded-full bg-on-primary text-xs text-primary">{extra}</span>}
          </button>
        </div>
      )}

      {filterOpen && (
        <FilterDialog
          filters={filters}
          categories={categories}
          onClose={() => setFilterOpen(false)}
          onApply={(next) => {
            setFilterOpen(false);
            go(next);
          }}
        />
      )}
    </div>
  );
}
