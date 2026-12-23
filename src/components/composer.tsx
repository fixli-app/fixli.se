"use client";

import { useRouter } from "next/navigation";
import { useDeferredValue, useMemo, useRef, useState } from "react";
import { ArrowRight, Banknote, CalendarDays, MapPin, MapPinned, Sparkles } from "lucide-react";
import Link from "next/link";
import { CategoryIcon } from "@/components/category-icon";
import { PlaceInput } from "@/components/place-input";
import { mainCategory, priceLabel, searchHref, timingLabel, todayInSweden, type Category, type Place } from "@/lib/shared";
import { understand } from "@/lib/understand";

const examples = ["Rasta hunden på vardagar", "Få igång wifi"];

export function Composer({ categories, city = "" }: { categories: Category[]; city?: string }) {
  const router = useRouter();
  const [mode, setMode] = useState<"seek" | "help">("seek");
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);
  const place = useRef<{ place: Place | null; text: string }>({ place: null, text: city });
  const deferred = useDeferredValue(text);
  const found = useMemo(() => (deferred.trim().length > 4 ? understand(deferred, categories, todayInSweden()) : null), [deferred, categories]);
  const category = found && categories.find((c) => c.id === found.category_id);
  const facts = found ? [
    category && { key: "kategori", icon: <CategoryIcon slug={mainCategory(categories, category.id)?.slug} size={16} />, label: category.name },
    found.price_type && { key: "pris", icon: <Banknote size={16} />, label: priceLabel({ price_type: found.price_type, price_amount: found.price_amount }) },
    found.timing && { key: "tid", icon: <CalendarDays size={16} />, label: timingLabel({ timing: found.timing, starts_on: found.starts_on, recurrence: found.recurrence }) },
    found.place && { key: "plats", icon: <MapPin size={16} />, label: found.place },
  ].filter((fact) => !!fact) : [];

  return (
    <div className="mt-6 rounded-3xl bg-surface p-4 shadow-xl shadow-primary/10 sm:p-5">
      <div role="radiogroup" aria-label="Vad vill du göra?" className="mb-4 grid grid-cols-2 gap-1 rounded-2xl bg-page p-1">
        {([["seek", "Jag behöver hjälp"], ["help", "Jag vill hjälpa till"]] as const).map(([value, label]) => (
          <label key={value} className="flex min-h-12 cursor-pointer items-center justify-center rounded-xl px-2 text-center font-semibold text-muted transition-colors has-checked:bg-surface has-checked:text-primary has-checked:shadow-sm has-focus-visible:outline-3 has-focus-visible:outline-primary">
            <input type="radio" name="lage" checked={mode === value} onChange={() => setMode(value)} className="sr-only" />
            {label}
          </label>
        ))}
      </div>
      {mode === "seek" ? (
        <form action="/skapa" onSubmit={(event) => {
          event.preventDefault();
          if (text.trim().length < 5) {
            setError("Berätta kort vad det gäller.");
            return field.current?.focus();
          }
          router.push(`/skapa?text=${encodeURIComponent(text.trim())}`);
        }}>
          <label htmlFor="beratta" className="mb-1.5 block font-semibold">Berätta med egna ord</label>
          <textarea ref={field} id="beratta" name="text" rows={2} maxLength={600} value={text} aria-describedby="forstatt"
            onChange={(event) => { setText(event.target.value); setError(""); }}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }}
            placeholder="Bära en soffa från tredje våningen i Örebro på lördag, 400 kr" className="field field-sizing-content max-h-60 min-h-20 resize-none py-3 text-lg leading-snug" />
          <div id="forstatt" className="mt-3 flex min-h-11 flex-wrap items-center gap-2">
            {facts.length ? (
              <>
                <Sparkles size={18} aria-hidden className="text-primary" />
                <span className="sr-only">Vi förstod: </span>
                {facts.map(({ key, icon, label }) => (
                  <span key={key} className="pop inline-flex items-center gap-1.5 rounded-full bg-tint px-3 py-1.5 text-sm font-semibold text-primary"><span aria-hidden>{icon}</span>{label}</span>
                ))}
              </>
            ) : !text && examples.map((example) => (
              <button key={example} type="button" className="chip px-3 font-medium text-muted" onClick={() => { setText(example); field.current?.focus(); }}>{example}</button>
            ))}
          </div>
          <p role="alert" className="mt-2 font-semibold text-danger empty:hidden">{error}</p>
          <button className="btn mt-3 w-full text-lg">Skapa annons gratis <ArrowRight size={20} aria-hidden /></button>
          <p className="mt-3 text-center text-sm text-muted">Eller <Link href="/sok?typ=erbjuder" className="link">se vilka som redan erbjuder hjälp</Link></p>
        </form>
      ) : (
        <form action="/sok" onSubmit={(event) => {
          event.preventDefault();
          const { place: chosen, text: typed } = place.current;
          router.push(searchHref({ typ: "soker", plats: typed.trim(), lat: chosen?.lat ?? null, lng: chosen?.lng ?? null }));
        }}>
          <input type="hidden" name="typ" value="soker" />
          <p className="mb-1.5 font-semibold">Var vill du hjälpa till?</p>
          <PlaceInput label="Plats" name="plats" value={city} onChange={(chosen, typed) => { place.current = { place: chosen, text: typed }; }} />
          <button className="btn mt-4 w-full text-lg"><MapPinned size={20} aria-hidden /> Visa uppdrag på kartan</button>
          <p className="mt-3 text-center text-sm text-muted">Eller <Link href="/skapa" className="link">berätta vad du är bra på</Link></p>
        </form>
      )}
    </div>
  );
}
