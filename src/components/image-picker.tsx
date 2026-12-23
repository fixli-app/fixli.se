"use client";

import { useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ImagePlus, X } from "lucide-react";
import { shrink } from "@/lib/shrink";

export type Picked = { key: string; url: string; id?: string; file?: Blob; pending?: boolean };
export const MAX_IMAGES = 8;

export function ImagePicker({ images, onChange }: { images: Picked[]; onChange: (images: Picked[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const [over, setOver] = useState(false);
  const [dragged, setDragged] = useState<number | null>(null);

  async function add(files: FileList | File[]) {
    setError("");
    const added: Picked[] = [];
    let failed = 0;
    for (const file of [...files].slice(0, MAX_IMAGES - images.length)) {
      try {
        const blob = await shrink(file);
        added.push({ key: crypto.randomUUID(), url: URL.createObjectURL(blob), file: blob });
      } catch {
        failed++;
      }
    }
    if (failed) setError(failed === 1 ? "En fil gick inte att läsa som bild." : `${failed} filer gick inte att läsa som bilder.`);
    else if (files.length > MAX_IMAGES - images.length) setError(`En annons kan ha högst ${MAX_IMAGES} bilder.`);
    onChange([...images, ...added]);
  }
  function move(from: number, to: number) {
    const next = [...images];
    next.splice(to, 0, ...next.splice(from, 1));
    onChange(next);
  }

  return (
    <div
      onDragOver={(event) => { event.preventDefault(); if (dragged === null) setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => { event.preventDefault(); setOver(false); if (event.dataTransfer.files.length) void add(event.dataTransfer.files); }}
    >
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {images.map((image, i) => (
          <li key={image.key} draggable onDragStart={() => setDragged(i)} onDragEnd={() => setDragged(null)}
            onDrop={(event) => { if (dragged === null) return; event.preventDefault(); event.stopPropagation(); move(dragged, i); setDragged(null); }}
            className="relative aspect-4/3 overflow-hidden rounded-2xl border border-line bg-tint">
            {/* eslint-disable-next-line @next/next/no-img-element -- lokala förhandsvisningar */}
            <img src={image.url} alt={`Bild ${i + 1}`} className="h-full w-full object-cover" />
            {i === 0 && <span className="absolute left-2 top-2 rounded-full bg-black/70 px-2.5 py-1 text-xs font-bold text-white">Visas först</span>}
            <button type="button" aria-label={`Ta bort bild ${i + 1}`} onClick={() => onChange(images.filter((x) => x !== image))} className="absolute right-1.5 top-1.5 grid size-10 cursor-pointer place-items-center rounded-full bg-black/70 text-white hover:bg-black"><X size={18} aria-hidden /></button>
            <span className="absolute bottom-1.5 right-1.5 flex gap-1">
              {i > 0 && <button type="button" aria-label={`Flytta bild ${i + 1} framåt`} onClick={() => move(i, i - 1)} className="grid size-10 cursor-pointer place-items-center rounded-full bg-black/70 text-white hover:bg-black"><ArrowLeft size={17} aria-hidden /></button>}
              {i < images.length - 1 && <button type="button" aria-label={`Flytta bild ${i + 1} bakåt`} onClick={() => move(i, i + 1)} className="grid size-10 cursor-pointer place-items-center rounded-full bg-black/70 text-white hover:bg-black"><ArrowRight size={17} aria-hidden /></button>}
            </span>
          </li>
        ))}
        {images.length < MAX_IMAGES && (
          <li>
            <button type="button" onClick={() => input.current?.click()} className={`grid aspect-4/3 w-full cursor-pointer place-items-center rounded-2xl border-2 border-dashed p-3 text-center font-semibold transition-colors hover:border-primary hover:bg-tint ${over ? "border-primary bg-tint" : "border-line bg-surface"}`}>
              <span><ImagePlus size={30} aria-hidden className="mx-auto mb-2 text-primary" />Lägg till bilder</span>
            </button>
          </li>
        )}
      </ul>
      <input ref={input} type="file" accept="image/*" multiple aria-label="Välj bilder" className="sr-only" tabIndex={-1} onChange={(event) => { if (event.target.files) void add(event.target.files); event.target.value = ""; }} />
      <p role="alert" className="mt-3 font-semibold text-danger empty:hidden">{error}</p>
      <p className="mt-3 text-sm text-muted">Upp till {MAX_IMAGES} bilder. Platsinformation i bilderna tas bort automatiskt. De första bilderna från ett nytt konto granskas innan de visas.</p>
    </div>
  );
}