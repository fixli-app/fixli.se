"use client";

import { useRef, useState, useTransition } from "react";
import { Camera, ImagePlus, LoaderCircle, Trash2 } from "lucide-react";
import { deleteProfileImage, uploadProfileImage } from "@/app/konto/actions";
import type { ProfileImage } from "@/lib/shared";
import { imageForm } from "@/lib/shrink";

const preview = (image: ProfileImage) => `/api/bild/${image.upload_path}-s.webp`;
const states: Record<string, string> = { pending: "Granskas", rejected: "Nekad" };

function useUpload() {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const upload = (kind: "avatar" | "portfolio", file: File, caption = "", done?: () => void) =>
    startTransition(async () => {
      const form = await imageForm(file).catch(() => null);
      const result = form ? await uploadProfileImage(kind, caption, form) : ({ ok: false, error: "Filen gick inte att läsa som bild." } as const);
      setError(result.ok ? "" : result.error);
      if (result.ok) done?.();
    });
  const remove = (id: string) => startTransition(async () => {
    const result = await deleteProfileImage(id);
    setError(result.ok ? "" : result.error);
  });
  return { pending, error, setError, upload, remove };
}

export function AvatarUpload({ name, images }: { name: string; images: ProfileImage[] }) {
  const input = useRef<HTMLInputElement>(null);
  const { pending, error, upload, remove } = useUpload();
  // Den senaste visas för dig själv direkt, även medan den granskas.
  const current = images.filter((i) => i.kind === "avatar").at(-1);
  return (
    <div>
      <div className="flex flex-wrap items-center gap-5">
        <span className="relative grid size-24 shrink-0 place-items-center overflow-hidden rounded-full bg-primary text-4xl font-bold text-on-primary">
          {/* eslint-disable-next-line @next/next/no-img-element -- skyddad bild */}
          {current ? <img src={preview(current)} alt="Din profilbild" className="size-full object-cover" /> : <span aria-hidden>{name.charAt(0).toUpperCase()}</span>}
          {pending && <span className="absolute inset-0 grid place-items-center bg-black/50 text-white"><LoaderCircle aria-label="Laddar upp" className="animate-spin" /></span>}
        </span>
        <div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="chip" disabled={pending} onClick={() => input.current?.click()}><Camera size={17} aria-hidden /> {current ? "Byt bild" : "Lägg till bild"}</button>
            {current && <button type="button" className="chip" disabled={pending} onClick={() => remove(current.id)}><Trash2 size={16} aria-hidden /> Ta bort</button>}
          </div>
          <p role="status" className="mt-2 text-sm text-muted">
            {current?.review_state === "pending" ? "Bilden granskas. Bara du ser den tills den är godkänd." : current?.review_state === "rejected" ? "Bilden godkändes inte. Välj en annan." : "Fler svarar när de ser vem du är."}
          </p>
        </div>
      </div>
      <input ref={input} type="file" accept="image/*" aria-label="Välj profilbild" className="sr-only" tabIndex={-1} onChange={(event) => { const file = event.target.files?.[0]; if (file) upload("avatar", file); event.target.value = ""; }} />
      <p role="alert" className="mt-3 font-semibold text-danger empty:hidden">{error}</p>
    </div>
  );
}

export function PortfolioUpload({ images }: { images: ProfileImage[] }) {
  const input = useRef<HTMLInputElement>(null);
  const [chosen, setChosen] = useState<{ file: File; url: string } | null>(null);
  const [caption, setCaption] = useState("");
  const { pending, error, setError, upload, remove } = useUpload();
  const own = images.filter((i) => i.kind === "portfolio");
  const close = () => {
    if (chosen) URL.revokeObjectURL(chosen.url);
    setChosen(null);
    setCaption("");
    setError("");
  };
  return (
    <div>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {own.map((image) => (
          <li key={image.id}>
            <div className="relative aspect-4/3 overflow-hidden rounded-2xl border border-line bg-tint">
              {/* eslint-disable-next-line @next/next/no-img-element -- skyddad bild */}
              <img src={preview(image)} alt={image.caption || "Tidigare jobb"} className="size-full object-cover" />
              {states[image.review_state] && <span className="absolute left-2 top-2 rounded-full bg-black/70 px-2.5 py-1 text-xs font-bold text-white">{states[image.review_state]}</span>}
              <button type="button" disabled={pending} aria-label={`Ta bort ${image.caption || "bilden"}`} onClick={() => remove(image.id)} className="absolute right-1.5 top-1.5 grid size-10 cursor-pointer place-items-center rounded-full bg-black/70 text-white hover:bg-black"><Trash2 size={17} aria-hidden /></button>
            </div>
            {image.caption && <p className="mt-1.5 break-words text-sm">{image.caption}</p>}
          </li>
        ))}
        {own.length < 12 && !chosen && (
          <li><button type="button" onClick={() => input.current?.click()} className="grid aspect-4/3 w-full cursor-pointer place-items-center rounded-2xl border-2 border-dashed border-line p-3 text-center font-semibold hover:border-primary hover:bg-tint"><span><ImagePlus size={28} aria-hidden className="mx-auto mb-2 text-primary" />Lägg till jobb</span></button></li>
        )}
      </ul>
      {chosen && (
        <form className="mt-4 grid gap-4 rounded-2xl bg-page p-4 sm:grid-cols-[10rem_1fr]" onSubmit={(event) => { event.preventDefault(); upload("portfolio", chosen.file, caption, close); }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- lokal förhandsvisning */}
          <img src={chosen.url} alt="Vald bild" className="aspect-4/3 w-full rounded-xl object-cover" />
          <div>
            <label className="block"><span className="mb-1.5 block font-semibold">Vad visar bilden?</span><input autoFocus value={caption} maxLength={120} onChange={(e) => setCaption(e.target.value)} placeholder="Altan i Adolfsberg, sommaren 2026" className="field" /></label>
            <div className="mt-3 flex gap-2"><button className="chip !border-primary text-primary" disabled={pending}>{pending && <LoaderCircle size={16} aria-hidden className="animate-spin" />} Spara bilden</button><button type="button" className="chip" onClick={close}>Avbryt</button></div>
          </div>
        </form>
      )}
      <input ref={input} type="file" accept="image/*" aria-label="Välj bild på tidigare jobb" className="sr-only" tabIndex={-1} onChange={(event) => { const file = event.target.files?.[0]; if (file) setChosen({ file, url: URL.createObjectURL(file) }); event.target.value = ""; }} />
      <p role="alert" className="mt-3 font-semibold text-danger empty:hidden">{error}</p>
    </div>
  );
}
