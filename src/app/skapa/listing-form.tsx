"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { ArrowLeft, ArrowRight, ChartNoAxesColumn, Check, HandHelping, LoaderCircle, LogIn, Repeat, Search, Sparkles, TriangleAlert } from "lucide-react";
import { CategoryIcon } from "@/components/category-icon";
import { KindBadge } from "@/components/listing-card";
import { PlaceInput } from "@/components/place-input";
import {
  mainCategory, PRICE_TYPES, priceLabel, slugify, suggestCategories, TIMINGS, timingLabel, todayInSweden,
  type Category, type Kind, type OwnImage, type Place, type PriceType, type Timing,
} from "@/lib/shared";
import { contactInText, hasContact } from "@/lib/contact-text";
import { understand } from "@/lib/understand";
import type { OwnListing } from "@/lib/listings";
import { ImagePicker, type Picked } from "@/components/image-picker";
import { inviteHelper } from "@/app/meddelanden/actions";
import { RobotBox, useRobotCheck } from "@/components/robot-check";
import { guestPublish, guestSave } from "./guest-actions";
import { arrangeImages, publishListing, uploadImage } from "./actions";

const PointMap = dynamic(() => import("@/components/karta/point-map"), { ssr: false });

const KEY = "fixli-utkast";
const empty = {
  id: null as string | null, step: 0, quick: false, kind: null as Kind | null, title: "", description: "", category_id: null as number | null,
  price_type: "fixed" as PriceType, price_amount: null as number | null, swap_offer: "", timing: "flexible" as Timing,
  starts_on: "", recurrence: "", urgent: false, city: "", place: "", lat: null as number | null, lng: null as number | null,
  address: "", share_address: false, phone: "", email: "", other: "", show_phone: false, show_email: false, show_other: false,
};
type Draft = typeof empty;

const steps = ["Vad", "Kategori", "Beskrivning", "Bilder", "Ersättning", "När", "Plats", "Kontakt", "Granska"];
const stepOf: Record<string, number> = {
  kind: 0, title: 0, category_id: 1, description: 2, price_amount: 4, swap_offer: 4, starts_on: 5, recurrence: 5, location: 6, city: 6, lat: 6, contact: 7,
};

// Snabbspåret hoppar direkt till det första som saknas. Bilder går att lägga till från granskningen.
const firstMissing = (d: Draft) => {
  const missing = steps.findIndex((_, i) => problem(d, i));
  return missing < 0 ? 8 : missing;
};

function fromText(text: string, categories: Category[], email: string): Draft {
  const { price_type, timing, ...found } = understand(text, categories, todayInSweden());
  const draft: Draft = { ...empty, ...found, price_type: price_type ?? "fixed", timing: timing ?? "flexible", email, quick: true };
  return { ...draft, step: firstMissing(draft) };
}

function readDraft(initial: OwnListing | null, email: string, text: string, categories: Category[]): Draft {
  if (text && !initial) return fromText(text, categories, email);
  if (initial) {
    const { contact, ...rest } = initial;
    return {
      ...empty, ...rest, step: 8, swap_offer: rest.swap_offer ?? "", starts_on: rest.starts_on ?? "", recurrence: rest.recurrence ?? "",
      city: rest.city ?? "", place: rest.address ?? rest.city ?? "", address: rest.address ?? "",
      phone: contact.phone ?? "", email: contact.email ?? "", other: contact.other ?? "",
      show_phone: contact.show_phone, show_email: contact.show_email, show_other: contact.show_other,
    };
  }
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Draft> | null;
    if (saved) return { ...empty, ...saved, email: saved.email || email };
  } catch {
    // Trasigt eller blockerat utkast. Börja om.
  }
  return { ...empty, email };
}

function problem(d: Draft, step: number): string {
  switch (step) {
    case 0: return !d.kind ? "Välj om du söker eller erbjuder hjälp." : d.title.trim().length < 5 ? "Skriv en rubrik med minst fem tecken." : hasContact(d.title) ? contactInText : "";
    case 1: return d.category_id ? "" : "Välj en kategori.";
    case 2: return d.description.trim().length < 20 ? "Berätta lite mer, minst 20 tecken." : hasContact(d.description) ? contactInText : "";
    case 4:
      if ((d.price_type === "fixed" || d.price_type === "hourly") && !d.price_amount) return "Skriv ett belopp i kronor.";
      if (d.price_type !== "swap") return "";
      return !d.swap_offer.trim() ? "Berätta vad du vill byta med." : hasContact(d.swap_offer) ? contactInText : "";
    case 5: return d.timing === "date" && !d.starts_on ? "Välj ett datum." : d.timing === "recurring" && hasContact(d.recurrence) ? contactInText : "";
    case 6: return d.lat === null || !d.city ? "Välj en plats i listan eller på kartan." : "";
    case 7:
      if (d.show_phone && d.phone.replace(/\D/g, "").length < 7) return "Kontrollera telefonnumret.";
      if (d.show_email && !/^\S+@\S+\.\S+$/.test(d.email.trim())) return "Kontrollera e-postadressen.";
      if (d.show_other && !d.other.trim()) return "Skriv hur man når dig.";
      return d.show_phone || d.show_email || d.show_other ? "" : "Välj minst ett sätt att nå dig.";
    default: return "";
  }
}

const card = "relative flex cursor-pointer gap-4 rounded-2xl border-2 border-line bg-surface p-4 transition-colors hover:border-primary has-checked:border-primary has-checked:bg-tint has-focus-visible:outline-3 has-focus-visible:outline-primary";

export default function ListingForm({ categories, initial, initialImages, userEmail, guests = false, guestToken, asked = null, text = "" }: {
  categories: Category[]; initial: OwnListing | null; initialImages: OwnImage[]; userEmail: string | null; guests?: boolean; guestToken?: string; asked?: { id: string; name: string } | null; text?: string;
}) {
  const [guestEmail, setGuestEmail] = useState("");
  const [trap, setTrap] = useState("");
  const robot = useRobotCheck();
  const [sent, setSent] = useState<{ to: string; demoLink?: string } | null>(null);
  const [images, setImages] = useState<Picked[]>(() =>
    initialImages.map((i) => ({ key: i.id, id: i.id, url: `/api/bild/${i.upload_path}-s.webp`, pending: i.review_state === "pending" })));
  const [progress, setProgress] = useState("");
  const [d, setDraft] = useState(() => readDraft(initial, userEmail ?? "", text, categories));
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ href: string; review: boolean; images: boolean; asked?: boolean } | null>(null);
  const [pending, startTransition] = useTransition();
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  const set = (next: Partial<Draft>) => {
    setDraft((current) => ({ ...current, ...next }));
    setError("");
  };

  useEffect(() => {
    if (initial || done) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(d));
    } catch {
      // Lagringen är full eller avstängd. Formuläret fungerar ändå.
    }
  }, [d, initial, done]);
  // Texten ska inte skriva över ändringar när sidan laddas om.
  useEffect(() => {
    if (text) window.history.replaceState(null, "", "/skapa");
  }, [text]);
  // Slår upp orten från meningen. Bara en exakt träff används, annars får man välja själv.
  const lookup = useRef(d.quick && d.lat === null ? d.place : "");
  useEffect(() => {
    if (!lookup.current) return;
    const wanted = lookup.current;
    const abort = new AbortController();
    void (async () => {
      try {
        const response = await fetch(`/api/platser?q=${encodeURIComponent(wanted.replace(",", ""))}`, { signal: abort.signal });
        const places: Place[] = response.ok ? await response.json() : [];
        const [first = "", town = first] = wanted.toLowerCase().split(", ");
        const place = places.find((p) => p.label.toLowerCase() === first && (town === first || p.city.toLowerCase() === town));
        if (!place) return;
        setDraft((current) => (current.lat !== null || current.place !== wanted ? current : {
          ...current, city: place.city, lat: place.lat, lng: place.lng, address: place.label === place.city ? "" : place.label,
          place: place.label === place.city ? place.label : `${place.label}, ${place.city}`,
        }));
      } catch {
        // Går det inte att slå upp orten frågar formuläret i stället.
      }
    })();
    return () => abort.abort();
  }, []);
  const [prices, setPrices] = useState<Record<"fixed" | "hourly", { low: number; high: number; count: number } | null> | null>(null);
  useEffect(() => {
    if (d.step !== 4 || !d.category_id) return;
    const abort = new AbortController();
    fetch(`/api/prislage?kategori=${d.category_id}&typ=${d.kind}`, { signal: abort.signal }).then((r) => (r.ok ? r.json() : null)).then(setPrices).catch(() => {});
    return () => abort.abort();
  }, [d.step, d.category_id, d.kind]);
  useEffect(() => {
    if (!moved.current) return;
    heading.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [d.step, done]);

  function goTo(step: number) {
    moved.current = true;
    set({ step });
  }
  function next(event: React.FormEvent) {
    event.preventDefault();
    const text = problem(d, d.step);
    if (text) return setError(text);
    goTo(d.quick ? firstMissing(d) : d.step + 1);
  }

  function publish() {
    const bad = steps.findIndex((_, i) => problem(d, i));
    if (bad >= 0) {
      goTo(bad);
      return setError(problem(d, bad));
    }
    const fail = (result: { error: string; field?: string; savedId?: string }) => {
      const step = result.field === "images" ? 3 : stepOf[result.field ?? ""];
      if (step !== undefined) moved.current = true;
      setProgress("");
      setDraft((current) => ({ ...current, id: result.savedId ?? current.id, step: step ?? current.step }));
      setError(result.error);
    };
    startTransition(async () => {
      const priced = d.price_type === "fixed" || d.price_type === "hourly";
      const payload = {
        kind: d.kind!, title: d.title, description: d.description, category_id: d.category_id!, price_type: d.price_type,
        price_amount: priced ? d.price_amount : null, swap_offer: d.price_type === "swap" ? d.swap_offer : null, timing: d.timing,
        starts_on: d.timing === "date" ? d.starts_on : null, recurrence: d.timing === "recurring" ? d.recurrence : null,
        urgent: d.timing === "asap" && d.urgent, city: d.city, address: d.address, share_address: d.share_address && Boolean(d.address),
        lat: d.lat!, lng: d.lng!,
        contact: { phone: d.phone, email: d.email.trim(), other: d.other, show_phone: d.show_phone, show_email: d.show_email, show_other: d.show_other },
      };
      if (guestToken) {
        const saved = await guestSave(guestToken, payload);
        if (!saved.ok) return fail(saved);
        moved.current = true;
        const at = categories.find((c) => c.id === d.category_id)!;
        return setDone({ review: saved.review, images: false, href: `/${d.kind === "seek" ? "uppdrag" : "erbjuds"}/${at.slug}/${slugify(d.city)}/${saved.slug}-${saved.short_id}` });
      }
      if (!userEmail) {
        const result = await guestPublish(payload, guestEmail, trap, await robot.getToken());
        if (!result.ok) return fail(result);
        localStorage.removeItem(KEY);
        moved.current = true;
        return setSent({ to: guestEmail, demoLink: result.demoLink });
      }
      // Bilderna laddas upp innan annonsen publiceras, så att den aldrig syns halvfärdig.
      const fresh = images.filter((i) => i.file);
      const removed = initialImages.filter((i) => !images.some((x) => x.id === i.id)).map((i) => i.id);
      let listingId = d.id;
      let waiting = images.some((i) => i.pending);
      if (fresh.length || removed.length || initialImages.length) {
        const saved = await publishListing(payload, listingId, false);
        if (!saved.ok) return fail(saved);
        listingId = saved.id;
        setDraft((current) => ({ ...current, id: saved.id }));
        if (removed.length || initialImages.length) {
          const arranged = await arrangeImages(images.flatMap((i) => i.id ?? []), removed);
          if (!arranged.ok) return fail(arranged);
        }
        for (const [n, image] of fresh.entries()) {
          setProgress(`Laddar upp bild ${n + 1} av ${fresh.length}`);
          const form = new FormData();
          form.set("bild", image.file!, "bild.jpg");
          const uploaded = await uploadImage(saved.id, images.indexOf(image), form);
          if (!uploaded.ok) return fail({ ...uploaded, field: "images" });
          waiting ||= uploaded.review;
          setImages((all) => all.map((x) => (x.key === image.key ? { ...x, file: undefined } : x)));
        }
        setProgress("");
      }
      const result = await publishListing(payload, listingId, true);
      if (!result.ok) return fail(result);
      localStorage.removeItem(KEY);
      moved.current = true;
      const category = categories.find((c) => c.id === d.category_id)!;
      const invited = asked && !result.review && (await inviteHelper(result.id, asked.id)).ok;
      setDone({ review: result.review, images: waiting, asked: Boolean(invited), href: `/${d.kind === "seek" ? "uppdrag" : "erbjuds"}/${category.slug}/${slugify(d.city)}/${result.slug}-${result.short_id}` });
    });
  }

  function pickPlace(place: Place | null, text: string) {
    if (!place) return set({ place: text, lat: null, lng: null, city: "", address: "" });
    set({ place: text, city: place.city, lat: place.lat, lng: place.lng, address: place.label === place.city ? "" : place.label });
  }
  async function pickPoint(lat: number, lng: number) {
    set({ lat, lng });
    try {
      const response = await fetch(`/api/platser?lat=${lat}&lng=${lng}`);
      const [place]: Place[] = response.ok ? await response.json() : [];
      if (place) set({ city: place.city, address: place.label === place.city ? "" : place.label, place: place.label === place.city ? place.city : `${place.label}, ${place.city}` });
    } catch {
      setError("Vi kunde inte läsa av orten. Skriv den i fältet ovanför kartan.");
    }
  }

  if (sent) {
    return (
      <div className="panel mx-auto max-w-xl text-center">
        <h1 ref={heading} tabIndex={-1} className="text-3xl font-extrabold outline-none">Kolla din e-post</h1>
        <p className="mx-auto mt-3 max-w-sm text-muted">Vi har skickat en länk till {sent.to}. Klicka på den så publiceras annonsen. Länken gäller i två dygn.</p>
        {sent.demoLink && <Link href={sent.demoLink} className="btn mt-6">Öppna länken (bara i demot)</Link>}
      </div>
    );
  }
  if (done) {
    return (
      <div className="panel mx-auto max-w-xl text-center">
        <span className="mx-auto grid size-16 place-items-center rounded-full bg-primary text-on-primary"><Check size={34} aria-hidden /></span>
        <h1 ref={heading} tabIndex={-1} className="mt-5 text-3xl font-extrabold outline-none">{done.review ? "Annonsen granskas" : initial?.id || guestToken ? "Ändringarna är sparade" : "Annonsen är publicerad"}</h1>
        <p className="mx-auto mt-3 max-w-sm text-muted">
          {done.review ? "En av oss tittar igenom texten innan den syns för andra. Du hittar den bland dina annonser." : "Den syns nu på kartan och i listan i 60 dagar. Du kan ändra eller avsluta den när du vill."}{!done.review && done.images && " Bilderna granskas först och dyker upp när de är godkända."}
          {asked && (done.asked ? ` Vi har frågat ${asked.name} direkt.` : ` Vi kunde inte fråga ${asked.name} automatiskt. Skicka gärna ett meddelande i er chatt.`)}
        </p>
        <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:justify-center">
          <Link href={done.href} className="btn">Visa annonsen</Link>
          <Link href={guestToken ? `/hantera/${guestToken}` : "/mina-annonser"} className="btn-quiet">{guestToken ? "Tillbaka" : "Mina annonser"}</Link>
        </div>
      </div>
    );
  }

  const left = steps.filter((_, i) => problem(d, i)).length;
  const range = d.price_type === "fixed" || d.price_type === "hourly" ? prices?.[d.price_type] : null;
  const tips = [
    !images.length && userEmail && !guestToken && { step: 3, label: "Lägg till en bild", text: "Den som ska hjälpa till ser direkt vad det gäller." },
    d.description.length < 80 && { step: 2, label: "Berätta lite mer", text: d.kind === "offer" ? "Vad har du för vana, och vad har du med dig?" : "Hur lång tid tar det, och vad behöver man ha med sig?" },
    d.quick && d.timing === "flexible" && { step: 5, label: "Välj när det passar", text: "Just nu står det Flexibelt." },
  ].filter((tip) => !!tip);
  const main = mainCategory(categories, d.category_id);
  const suggestions = suggestCategories(d.title, categories);
  const titles = [
    d.kind ? "Vad gäller det?" : "Vad vill du göra?", "Vilken kategori passar bäst?", "Berätta mer", "Har du bilder?", d.kind === "offer" ? "Vad vill du ha för hjälpen?" : "Vad får den som hjälper dig?",
    "När passar det?", "Var är det?", "Hur når man dig?", "Så här ser den ut",
  ];

  return (
    <form onSubmit={next} noValidate className="mx-auto max-w-2xl">
      {asked && <p className="mb-6 flex items-center gap-3 rounded-2xl bg-tint p-4"><Repeat size={20} aria-hidden className="shrink-0 text-primary" /> Uppdraget är ifyllt som sist. När du publicerar frågar vi {asked.name} direkt.</p>}
      <div className="mb-8">
        <p className="mb-2 flex justify-between text-sm font-semibold text-muted">
          <span>{!d.quick ? `Steg ${d.step + 1} av ${steps.length}` : left ? `Vi har fyllt i det du skrev. ${left} ${left === 1 ? "sak" : "saker"} kvar` : "Allt är ifyllt"}</span><span>{steps[d.step]}</span>
        </p>
        <div className="flex gap-1.5" aria-hidden>
          {steps.map((name, i) => <span key={name} className={`h-1.5 flex-1 rounded-full transition-colors ${(d.quick ? !problem(d, i) : i <= d.step) ? "bg-primary" : "bg-line"}`} />)}
        </div>
      </div>
      <h1 ref={heading} tabIndex={-1} className="mb-6 text-3xl font-extrabold outline-none sm:text-4xl">{titles[d.step]}</h1>

      {d.step === 0 && (
        <div className="space-y-6">
          <div role="radiogroup" aria-label="Typ av annons" className="grid gap-3 sm:grid-cols-2">
            {([["seek", "Jag söker hjälp", "Du har något som behöver göras.", Search], ["offer", "Jag erbjuder hjälp", "Du vill hjälpa andra i närheten.", HandHelping]] as const).map(([value, label, text, Icon]) => (
              <label key={value} className={card}>
                <input type="radio" name="kind" checked={d.kind === value} onChange={() => set({ kind: value })} className="sr-only" />
                <span className={`grid size-12 shrink-0 place-items-center rounded-full ${value === "seek" ? "bg-seek text-on-seek" : "bg-primary text-on-primary"}`}><Icon aria-hidden /></span>
                <span><span className="block text-lg font-bold">{label}</span><span className="text-muted">{text}</span></span>
              </label>
            ))}
          </div>
          {d.kind && (
            <label className="block">
              <span className="mb-1.5 block font-semibold">Rubrik</span>
              <input value={d.title} onChange={(e) => set({ title: e.target.value })} maxLength={80} autoComplete="off" className="field" placeholder={d.kind === "seek" ? "Bära en soffa från tredje våningen" : "Rastar din hund på vardagar"} />
              <span className="mt-1.5 flex justify-between text-sm text-muted"><span>Skriv det viktigaste kort och tydligt.</span><span>{d.title.length}/80</span></span>
            </label>
          )}
        </div>
      )}

      {d.step === 1 && (
        <div className="space-y-6">
          {suggestions.length > 0 && (
            <div>
              <p className="mb-2 font-semibold">Förslag utifrån din rubrik</p>
              <div className="flex flex-wrap gap-2">
                {suggestions.map((c) => (
                  <button key={c.id} type="button" aria-pressed={d.category_id === c.id} onClick={() => set({ category_id: c.id })} className="chip aria-pressed:border-primary aria-pressed:bg-tint aria-pressed:text-primary">
                    <CategoryIcon slug={mainCategory(categories, c.id)?.slug} size={18} /> {c.name}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div role="radiogroup" aria-label="Kategori" className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {categories.filter((c) => !c.parent_id).map((c) => (
              <label key={c.id} className={`${card} min-h-16 items-center !gap-2 !p-3 text-[0.8125rem] font-semibold leading-tight sm:!gap-3 sm:text-sm`}>
                <input type="radio" name="category" checked={main?.id === c.id} onChange={() => set({ category_id: c.id })} className="sr-only" />
                <CategoryIcon slug={c.slug} size={22} className="shrink-0 text-primary" /><span className="min-w-0 hyphens-auto break-words">{c.name}</span>
              </label>
            ))}
          </div>
          {main && (
            <div>
              <p className="mb-2 font-semibold">Mer exakt, om du vill</p>
              <div className="flex flex-wrap gap-2">
                {categories.filter((c) => c.parent_id === main.id).map((c) => (
                  <button key={c.id} type="button" aria-pressed={d.category_id === c.id} onClick={() => set({ category_id: d.category_id === c.id ? main.id : c.id })} className="chip aria-pressed:border-primary aria-pressed:bg-tint aria-pressed:text-primary">{c.name}</button>
                ))}
              </div>
            </div>
          )}
          {main?.requires_license && <p className="flex gap-3 rounded-2xl bg-seek-tint p-4"><TriangleAlert aria-hidden className="shrink-0 text-seek" /> Arbete som kräver behörighet får bara göras av den som har den. Det gäller till exempel fasta elinstallationer.</p>}
        </div>
      )}

      {d.step === 2 && (
        <label className="block">
          <span className="mb-1.5 block text-muted">{d.kind === "seek" ? "Vad ska göras, hur lång tid tar det ungefär och vad behöver man ha med sig?" : "Vad kan du hjälpa till med, vad har du för vana och vad har du med dig?"}</span>
          <textarea value={d.description} onChange={(e) => set({ description: e.target.value })} aria-label="Beskrivning" rows={9} maxLength={4000} className="field py-3 leading-relaxed" />
          <span className="mt-1.5 flex justify-between gap-4 text-sm text-muted"><span>Skriv inte adress eller telefonnummer här. De lägger du till senare.</span><span>{d.description.length}/4000</span></span>
        </label>
      )}

      {d.step === 3 && (guestToken ? <p className="rounded-3xl bg-tint p-6">Bilder kräver ett konto. Skapa ett med samma e-postadress, så följer annonsen med dit.</p> : userEmail ? <ImagePicker images={images} onChange={(next) => { setImages(next); setError(""); }} /> : (
        <div className="rounded-3xl bg-tint p-6">
          <p className="text-lg font-bold">Du kan lägga till bilder när du är inloggad</p>
          <p className="mb-4 mt-1 text-muted">Det du skrivit är sparat. Du kan också hoppa över det här och lägga till bilder senare.</p>
          <Link href="/logga-in?till=/skapa" className="btn-quiet"><LogIn size={19} aria-hidden /> Logga in</Link>
        </div>
      ))}

      {d.step === 4 && (
        <div className="space-y-6">
          <div role="radiogroup" aria-label="Ersättning" className="grid grid-cols-2 gap-3">
            {(Object.keys(PRICE_TYPES) as PriceType[]).map((type) => (
              <label key={type} className={`${card} min-h-16 items-center font-bold`}>
                <input type="radio" name="price" checked={d.price_type === type} onChange={() => set({ price_type: type })} className="sr-only" />{PRICE_TYPES[type]}
              </label>
            ))}
          </div>
          {(d.price_type === "fixed" || d.price_type === "hourly") && (
            <label className="block max-w-64">
              <span className="mb-1.5 block font-semibold">{d.price_type === "fixed" ? "Belopp" : "Belopp per timme"}</span>
              <span className="relative block">
                <input inputMode="numeric" value={d.price_amount ?? ""} onChange={(e) => set({ price_amount: Number(e.target.value.replace(/\D/g, "").slice(0, 6)) || null })} className="field pr-12 text-xl font-bold" />
                <span aria-hidden className="absolute right-4 top-3 text-muted">kr</span>
              </span>
            </label>
          )}
          {range && (
            <p className="flex items-start gap-3 rounded-2xl bg-tint p-4"><ChartNoAxesColumn size={20} aria-hidden className="mt-0.5 shrink-0 text-primary" />
              <span>De flesta liknande annonser ligger mellan <strong>{range.low.toLocaleString("sv-SE")}</strong> och <strong>{priceLabel({ price_type: d.price_type, price_amount: range.high })}</strong> just nu.</span>
            </p>
          )}
          {d.price_type === "offers" && <p className="text-muted">Den som hör av sig får föreslå ett pris.</p>}
          {d.price_type === "swap" && (
            <label className="block"><span className="mb-1.5 block font-semibold">Vad vill du byta med?</span>
              <input value={d.swap_offer} onChange={(e) => set({ swap_offer: e.target.value })} maxLength={300} className="field" placeholder="Middag och en burk hemkokt sylt" />
            </label>
          )}
        </div>
      )}

      {d.step === 5 && (
        <div className="space-y-6">
          <div role="radiogroup" aria-label="När" className="grid gap-3 sm:grid-cols-2">
            {(Object.keys(TIMINGS) as Timing[]).map((timing) => (
              <label key={timing} className={`${card} min-h-16 items-center font-bold`}>
                <input type="radio" name="timing" checked={d.timing === timing} onChange={() => set({ timing })} className="sr-only" />{TIMINGS[timing]}
              </label>
            ))}
          </div>
          {d.timing === "date" && <label className="block max-w-64"><span className="mb-1.5 block font-semibold">Datum</span><input type="date" value={d.starts_on} min={new Date().toLocaleDateString("sv-SE")} onChange={(e) => set({ starts_on: e.target.value })} className="field" /></label>}
          {d.timing === "recurring" && <label className="block"><span className="mb-1.5 block font-semibold">Hur ofta?</span><input value={d.recurrence} onChange={(e) => set({ recurrence: e.target.value })} maxLength={120} className="field" placeholder="Vardagar mellan 11 och 14" /></label>}
          {d.timing === "asap" && <label className="flex min-h-12 items-center gap-3"><input type="checkbox" checked={d.urgent} onChange={(e) => set({ urgent: e.target.checked })} className="size-6 accent-primary" /> Markera som brådskande</label>}
        </div>
      )}

      {d.step === 6 && (
        <div>
          <PlaceInput label="Adress, postnummer eller ort" placeholder="Adress, postnummer eller ort" value={d.place} onChange={pickPlace} />
          <div className="mt-4 h-80 overflow-hidden rounded-2xl border border-line bg-tint sm:h-96"><PointMap point={d.lat === null || d.lng === null ? null : { lat: d.lat, lng: d.lng }} onPick={pickPoint} /></div>
          <p className="mt-3 text-sm text-muted">Klicka på kartan eller dra nålen för att justera. Andra ser bara ett ungefärligt område, 300 till 500 meter från den riktiga platsen.</p>
          {d.address && <label className="mt-4 flex min-h-12 items-center gap-3"><input type="checkbox" checked={d.share_address} onChange={(e) => set({ share_address: e.target.checked })} className="size-6 shrink-0 accent-primary" /><span>Visa adressen <strong>{d.address}</strong> för inloggade som öppnar mina kontaktuppgifter</span></label>}
        </div>
      )}

      {d.step === 7 && (
        <div className="space-y-4">
          <p className="text-muted">Bara den som har ett konto med bekräftad e-post kan se det du väljer här.</p>
          {([["phone", "Telefon", "tel", "tel"], ["email", "E-post", "email", "email"], ["other", "Annat sätt", "text", "off"]] as const).map(([key, label, type, complete]) => {
            const show = `show_${key}` as const;
            return (
              <div key={key} className={`rounded-2xl border-2 bg-surface p-4 transition-colors ${d[show] ? "border-primary" : "border-line"}`}>
                <label className="flex min-h-10 cursor-pointer items-center gap-3 font-bold"><input type="checkbox" checked={d[show]} onChange={(e) => set({ [show]: e.target.checked })} className="size-6 accent-primary" /> {label}</label>
                {d[show] && <input type={type} autoComplete={complete} aria-label={label} value={d[key]} onChange={(e) => set({ [key]: e.target.value })} maxLength={key === "phone" ? 30 : key === "email" ? 254 : 120} placeholder={key === "other" ? "Till exempel användarnamn i en app" : undefined} className="field mt-3" />}
              </div>
            );
          })}
        </div>
      )}

      {d.step === 8 && d.kind && (
        <div className="space-y-5">
          <div className="overflow-hidden rounded-3xl border border-line bg-surface">
            <Image src={images[0]?.url ?? main?.image ?? "/kategorier/ovrigt.webp"} alt="" width={800} height={600} unoptimized={images.length > 0} className={`${images.length ? "aspect-16/9" : "aspect-21/9"} w-full object-cover`} />
            <div className="p-5 sm:p-7">
              <KindBadge kind={d.kind} />
              <h2 className="mt-3 break-words text-2xl font-extrabold">{d.title}</h2>
              <p className="mt-1 text-xl font-bold">{priceLabel(d)}</p>
              <p className="mt-1 text-muted">{[d.city, timingLabel(d), categories.find((c) => c.id === d.category_id)?.name].filter(Boolean).join(" · ")}</p>
              <p className="mt-4 whitespace-pre-line break-words leading-relaxed">{d.description}</p>
              {d.price_type === "swap" && <p className="mt-4"><strong>Byter mot:</strong> {d.swap_offer}</p>}
            </div>
          </div>
          {tips.length > 0 && (
            <section aria-label="Gör annonsen bättre" className="rounded-3xl bg-tint p-5 sm:p-6">
              <h2 className="flex items-center gap-2 text-lg font-bold"><Sparkles size={20} aria-hidden className="text-primary" /> Få fler svar</h2>
              <ul className="mt-2 divide-y divide-line">
                {tips.map((tip) => (
                  <li key={tip.step}><button type="button" onClick={() => { set({ quick: true }); goTo(tip.step); }} className="group flex w-full items-center justify-between gap-4 py-3 text-left">
                    <span><span className="block font-semibold group-hover:text-primary">{tip.label}</span><span className="text-sm text-muted">{tip.text}</span></span><ArrowRight size={19} aria-hidden className="shrink-0 text-primary" />
                  </button></li>
                ))}
              </ul>
            </section>
          )}
          <div className="flex flex-wrap gap-2" aria-label="Ändra en del">
            {steps.slice(0, 8).map((name, i) => <button key={name} type="button" onClick={() => goTo(i)} className="chip">Ändra {name.toLowerCase()}</button>)}
          </div>
          {!userEmail && !guestToken && (
            <div className="rounded-3xl bg-tint p-5 sm:p-6">
              <h2 className="text-lg font-bold">Logga in för att publicera</h2>
              <p className="mt-1 text-muted">Annonsen är sparad i den här webbläsaren och väntar när du kommer tillbaka.</p>
              <div className="mt-4 flex flex-wrap gap-3">
                <Link href="/logga-in?till=/skapa" className="btn"><LogIn size={19} aria-hidden /> Logga in</Link>
                <Link href="/skapa-konto?till=/skapa" className="btn-quiet">Skapa konto</Link>
              </div>
              {guests && (
                <div className="mt-6 border-t border-line pt-5">
                  <h3 className="font-bold">Eller publicera utan konto</h3>
                  <p className="mb-3 mt-1 text-sm text-muted">Du får en länk i mejlen för att bekräfta, och en för att ändra annonsen senare. Chatt och svar i appen kräver konto.</p>
                  <div className="flex flex-col gap-3 sm:flex-row">
                    <input type="email" autoComplete="email" aria-label="Din e-post" placeholder="Din e-post" value={guestEmail} onChange={(e) => { setGuestEmail(e.target.value); setError(""); }} className="field" />
                    <input tabIndex={-1} autoComplete="off" aria-hidden value={trap} onChange={(e) => setTrap(e.target.value)} name="webbplats" className="absolute -left-[9999px]" />
                    <button type="button" className="btn shrink-0" disabled={pending} onClick={publish}>{pending && <LoaderCircle size={19} aria-hidden className="animate-spin" />} Skicka länk</button>
                  </div>
                  <RobotBox check={robot.check} />
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <p role="alert" className="mt-6 rounded-xl bg-seek-tint p-4 font-semibold empty:hidden">{error}</p>
      <div className="mt-8 flex items-center justify-between gap-3 border-t border-line pt-6">
        {d.step > 0 ? <button type="button" onClick={() => goTo(d.step - 1)} className="btn-quiet"><ArrowLeft size={19} aria-hidden /> Tillbaka</button> : <span />}
        {d.step < 8 ? (
          <button className="btn px-7">Fortsätt <ArrowRight size={19} aria-hidden /></button>
        ) : (userEmail || guestToken) && (
          <button type="button" onClick={publish} disabled={pending} className="btn px-7">
            {pending && <LoaderCircle size={19} aria-hidden className="animate-spin" />}{progress || (initial?.id || guestToken ? "Spara ändringar" : "Publicera")}
          </button>
        )}
      </div>
    </form>
  );
}
