"use client";

import { useEffect, useRef, useState } from "react";
import { Check, X } from "lucide-react";
import { CategoryIcon } from "@/components/category-icon";
import { PlaceInput } from "@/components/place-input";
import { PRICE_TYPES, RADII, TIMINGS, type Category, type Filters, type PriceType, type Timing } from "@/lib/shared";

const toggle = <T,>(list: T[], value: T) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);

function Choice({ checked, onChange, children }: { checked: boolean; onChange: () => void; children: React.ReactNode }) {
  return (
    <label className="chip has-checked:border-primary has-checked:bg-tint has-checked:text-primary">
      <input type="checkbox" checked={checked} onChange={onChange} className="sr-only" />
      {children}
      {checked && <Check size={16} aria-hidden />}
    </label>
  );
}

export function FilterDialog({ filters, categories, onApply, onClose }: {
  filters: Filters;
  categories: Category[];
  onApply: (next: Partial<Filters>) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(filters);
  const patch = (next: Partial<Filters>) => setDraft((current) => ({ ...current, ...next }));

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="filter-rubrik"
      onCancel={onClose}
      onClick={(event) => event.target === dialog.current && onClose()}
      className="sheet-dialog m-auto max-h-dvh w-full max-w-2xl overflow-hidden bg-surface p-0 text-ink backdrop:bg-black/50 max-sm:mb-0 max-sm:max-h-[92dvh] max-sm:rounded-t-3xl sm:max-h-[88dvh] sm:rounded-3xl"
    >
      <form
        className="flex max-h-[inherit] flex-col"
        onSubmit={(event) => {
          event.preventDefault();
          onApply(draft);
        }}
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-3 sm:px-7">
          <h2 id="filter-rubrik" className="text-xl font-bold">Filter</h2>
          <button type="button" className="icon-btn" aria-label="Stäng filter" onClick={onClose}><X aria-hidden /></button>
        </div>
        <div className="flex-1 space-y-8 overflow-y-auto overscroll-contain px-5 py-6 sm:px-7">
          <fieldset>
            <legend className="mb-3 font-bold">Var</legend>
            <PlaceInput
              label="Plats"
              value={draft.plats}
              onChange={(place, text) => patch({ plats: text, lat: place?.lat ?? null, lng: place?.lng ?? null, omrade: null })}
            />
            <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label="Avstånd">
              {RADII.map((km) => (
                <label key={km} className="chip has-checked:border-primary has-checked:bg-tint has-checked:text-primary">
                  <input type="radio" name="radie" checked={draft.radie === km} onChange={() => patch({ radie: km, omrade: null })} className="sr-only" />
                  {km} km
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className="mb-3 font-bold">Kategori</legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {categories.filter((c) => !c.parent_id).map((category) => (
                <label
                  key={category.id}
                  className="flex min-h-13 cursor-pointer items-center gap-2 rounded-xl border border-line px-3 py-2 text-[0.8125rem] font-semibold leading-tight sm:gap-2.5 sm:text-sm transition-colors hover:border-primary has-checked:border-primary has-checked:bg-tint has-checked:text-primary has-focus-visible:outline-3 has-focus-visible:outline-primary"
                >
                  <input
                    type="checkbox"
                    checked={draft.kategori.includes(category.slug)}
                    onChange={() => patch({ kategori: toggle(draft.kategori, category.slug) })}
                    className="sr-only"
                  />
                  <CategoryIcon slug={category.slug} size={20} className="shrink-0" />
                  <span className="min-w-0 hyphens-auto break-words">{category.name}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className="mb-3 font-bold">Ersättning</legend>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(PRICE_TYPES) as PriceType[]).map((type) => (
                <Choice key={type} checked={draft.ersattning.includes(type)} onChange={() => patch({ ersattning: toggle(draft.ersattning, type) })}>
                  {PRICE_TYPES[type]}
                </Choice>
              ))}
            </div>
            <label className="mt-4 block max-w-56">
              <span className="mb-1.5 block text-sm font-semibold">Högst, i kronor</span>
              <input
                inputMode="numeric"
                value={draft.maxpris ?? ""}
                onChange={(event) => patch({ maxpris: Number(event.target.value.replace(/\D/g, "").slice(0, 6)) || null })}
                className="field"
              />
            </label>
          </fieldset>

          <fieldset>
            <legend className="mb-3 font-bold">När</legend>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(TIMINGS) as Timing[]).map((timing) => (
                <Choice key={timing} checked={draft.nar.includes(timing)} onChange={() => patch({ nar: toggle(draft.nar, timing) })}>
                  {TIMINGS[timing]}
                </Choice>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className="mb-3 font-bold">Visa bara</legend>
            <div className="flex flex-wrap gap-2">
              <Choice checked={draft.bild} onChange={() => patch({ bild: !draft.bild })}>Annonser med egna bilder</Choice>
              <Choice checked={draft.konto} onChange={() => patch({ konto: !draft.konto })}>Verifierade konton</Choice>
            </div>
          </fieldset>
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-line px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-7">
          <button
            type="button"
            className="link min-h-12 px-1"
            onClick={() => patch({ plats: "", lat: null, lng: null, omrade: null, radie: 10, kategori: [], ersattning: [], maxpris: null, nar: [], bild: false, konto: false })}
          >
            Rensa allt
          </button>
          <button className="btn px-8">Visa annonser</button>
        </div>
      </form>
    </dialog>
  );
}
