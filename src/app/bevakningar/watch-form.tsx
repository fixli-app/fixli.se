"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { LoaderCircle } from "lucide-react";
import { CategoryIcon } from "@/components/category-icon";
import type { Ring } from "@/components/karta/draw-map";
import { PlaceInput } from "@/components/place-input";
import { PushToggle } from "@/components/push-toggle";
import { RADII, type Category, type Kind, type Watch } from "@/lib/shared";
import { saveWatch } from "./actions";

const DrawMap = dynamic(() => import("@/components/karta/draw-map"), { ssr: false, loading: () => <div className="h-88 rounded-2xl bg-tint sm:h-112" /> });

export function WatchForm({ initial, categories, pushOn }: { initial: Partial<Watch> & { place?: string }; categories: Category[]; pushOn: boolean }) {
  const router = useRouter();
  const [w, setW] = useState({
    name: initial.name ?? "", kind: initial.kind ?? (null as Kind | null), category_ids: initial.category_ids ?? [], keywords: (initial.keywords ?? []).join(", "),
    max_price: initial.max_price ?? null, lat: initial.lat ?? null, lng: initial.lng ?? null, radius_m: initial.radius_m ?? 10_000,
    cadence: initial.cadence ?? ("instant" as Watch["cadence"]), via_email: initial.via_email ?? true, via_push: initial.via_push ?? false, urgent_only: initial.urgent_only ?? false,
  });
  const [mode, setMode] = useState<"everywhere" | "radius" | "area">(initial.area ? "area" : initial.lat != null ? "radius" : "everywhere");
  const [place, setPlace] = useState(initial.place ?? (initial.lat != null ? "Vald plats" : ""));
  const [ring, setRing] = useState<Ring>((initial.area?.coordinates[0]?.slice(0, -1) as Ring | undefined) ?? []);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const set = (next: Partial<typeof w>) => { setW((c) => ({ ...c, ...next })); setError(""); };
  const chip = "chip has-checked:border-primary has-checked:bg-tint has-checked:text-primary";

  return (
    <form className="space-y-9" onSubmit={(event) => {
      event.preventDefault();
      if (!w.name.trim()) return setError("Ge bevakningen ett namn.");
      if (mode === "radius" && w.lat === null) return setError("Välj en plats i listan.");
      if (mode === "area" && ring.length < 3) return setError("Rita minst tre hörn på kartan.");
      startTransition(async () => {
        const result = await saveWatch({
          ...w, keywords: w.keywords.split(",").map((k) => k.trim()).filter(Boolean),
          lat: mode === "radius" ? w.lat : null, lng: mode === "radius" ? w.lng : null, radius_m: mode === "radius" ? w.radius_m : null,
          area: mode === "area" ? { type: "Polygon", coordinates: [[...ring, ring[0]!]] } : null,
        }, initial.id ?? null);
        if (result.ok) router.push("/bevakningar");
        else setError(result.error);
      });
    }}>
      <label className="block max-w-md"><span className="mb-1.5 block text-lg font-bold">Namn</span>
        <input value={w.name} maxLength={60} onChange={(e) => set({ name: e.target.value })} placeholder="Min runda till jobbet" className="field" />
      </label>
      <fieldset><legend className="mb-3 text-lg font-bold">Vad vill du veta om?</legend>
        <div className="flex flex-wrap gap-2">
          {([[null, "Alla annonser"], ["seek", "Någon söker hjälp"], ["offer", "Någon erbjuder hjälp"]] as const).map(([value, label]) => (
            <label key={label} className={chip}><input type="radio" name="kind" checked={w.kind === value} onChange={() => set({ kind: value })} className="sr-only" />{label}</label>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {categories.filter((c) => !c.parent_id).map((c) => (
            <label key={c.id} className={chip}>
              <input type="checkbox" checked={w.category_ids.includes(c.id)} onChange={() => set({ category_ids: w.category_ids.includes(c.id) ? w.category_ids.filter((x) => x !== c.id) : [...w.category_ids, c.id] })} className="sr-only" />
              <CategoryIcon slug={c.slug} size={17} /> {c.name}
            </label>
          ))}
        </div>
        <p className="mt-2 text-sm text-muted">Väljer du ingen kategori gäller det alla.</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="block"><span className="mb-1.5 block font-semibold">Sökord, med komma mellan</span><input value={w.keywords} onChange={(e) => set({ keywords: e.target.value })} placeholder="soffa, piano" className="field" /></label>
          <label className="block"><span className="mb-1.5 block font-semibold">Högsta pris i kronor</span><input inputMode="numeric" value={w.max_price ?? ""} onChange={(e) => set({ max_price: Number(e.target.value.replace(/\D/g, "").slice(0, 6)) || null })} className="field" /></label>
        </div>
      </fieldset>
      <fieldset><legend className="mb-3 text-lg font-bold">Var?</legend>
        <div className="mb-4 flex flex-wrap gap-2">
          {([["everywhere", "Hela Sverige"], ["radius", "Runt en plats"], ["area", "Rita på kartan"]] as const).map(([value, label]) => (
            <label key={value} className={chip}><input type="radio" name="mode" checked={mode === value} onChange={() => { setMode(value); setError(""); }} className="sr-only" />{label}</label>
          ))}
        </div>
        {mode === "radius" && (
          <div className="max-w-md">
            <PlaceInput label="Plats" value={place} onChange={(p, text) => { setPlace(text); set({ lat: p?.lat ?? null, lng: p?.lng ?? null }); }} />
            <div className="mt-3 flex flex-wrap gap-2">{RADII.map((km) => <label key={km} className={chip}><input type="radio" name="radius" checked={w.radius_m === km * 1000} onChange={() => set({ radius_m: km * 1000 })} className="sr-only" />{km} km</label>)}</div>
          </div>
        )}
        {mode === "area" && <DrawMap ring={ring} onChange={(r) => { setRing(r); setError(""); }} />}
      </fieldset>
      <fieldset><legend className="mb-3 text-lg font-bold">Hur vill du få veta?</legend>
        <div className="flex flex-wrap gap-2">{([["instant", "Direkt"], ["daily", "En gång om dagen"], ["weekly", "En gång i veckan"]] as const).map(([value, label]) => <label key={value} className={chip}><input type="radio" name="cadence" checked={w.cadence === value} onChange={() => set({ cadence: value })} className="sr-only" />{label}</label>)}</div>
        <div className="mt-3 space-y-1">
          <p className="py-2 text-muted">Du ser alltid nya träffar under Aviseringar här i Fixli.</p>
          <label className="flex min-h-11 items-center gap-3"><input type="checkbox" checked={w.via_email} onChange={(e) => set({ via_email: e.target.checked })} className="size-6 accent-primary" /> Skicka även mejl</label>
          <label className="flex min-h-11 items-center gap-3"><input type="checkbox" checked={w.via_push} onChange={(e) => set({ via_push: e.target.checked })} className="size-6 accent-primary" /> Skicka även notiser till min enhet</label>
          {w.via_push && <PushToggle initial={pushOn} />}
          <label className="flex min-h-11 items-center gap-3"><input type="checkbox" checked={w.urgent_only} onChange={(e) => set({ urgent_only: e.target.checked })} className="size-6 accent-primary" /> Bara brådskande annonser</label>
        </div>
      </fieldset>
      <p role="alert" className="font-semibold text-danger empty:hidden">{error}</p>
      <button className="btn px-8" disabled={pending}>{pending && <LoaderCircle size={19} aria-hidden className="animate-spin" />} Spara bevakning</button>
    </form>
  );
}
