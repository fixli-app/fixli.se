"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { mediaUrl, type ListingImage } from "@/lib/shared";

export function Gallery({ images, title, captions }: { images: ListingImage[]; title: string; captions?: boolean }) {
  const [open, setOpen] = useState<number | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const shown = images.slice(0, 5);
  const label = (i: number) => images[i]!.alt || `${title}, bild ${i + 1} av ${images.length}`;
  const step = (by: number) => setOpen((i) => (i === null ? i : (i + by + images.length) % images.length));
  useEffect(() => {
    if (open !== null && !dialog.current?.open) dialog.current?.showModal();
    if (open === null) dialog.current?.close();
  }, [open]);
  return (
    <>
      {captions ? (
        <ul className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 sm:gap-x-4">
          {images.map((image, i) => (
            <li key={image.id} className="min-w-0">
              <button type="button" onClick={() => setOpen(i)} aria-label={`Visa ${label(i)}`} className="relative block aspect-4/3 w-full cursor-zoom-in overflow-hidden rounded-2xl bg-tint">
                <Image src={mediaUrl(image.path!)} alt="" fill unoptimized className="object-cover transition-transform hover:scale-103" />
              </button>
              {image.alt && <p className="mt-2 break-words font-semibold">{image.alt}</p>}
            </li>
          ))}
        </ul>
      ) : (
      <div className={`grid gap-2 overflow-hidden rounded-3xl ${shown.length > 1 ? "grid-cols-4 grid-rows-2" : ""}`}>
        {shown.map((image, i) => (
          <button key={image.id} type="button" onClick={() => setOpen(i)} aria-label={`Visa ${label(i)}`}
            className={`relative cursor-zoom-in overflow-hidden bg-tint ${shown.length === 1 ? "aspect-16/9" : i === 0 ? (shown.length === 2 ? "col-span-2 row-span-2 aspect-4/3" : "col-span-3 row-span-2 aspect-4/3") : shown.length === 2 ? "col-span-2 row-span-2" : shown.length === 3 ? "" : i > 2 ? "hidden" : ""}`}>
            <Image src={mediaUrl(image.path!, i === 0 ? undefined : "s")} alt="" fill unoptimized priority={i === 0} className="object-cover transition-transform hover:scale-103" />
            {((i === 2 && images.length > 3)) && <span className="absolute inset-0 grid place-items-center bg-black/55 text-xl font-bold text-white">+{images.length - 3}</span>}
          </button>
        ))}
      </div>
      )}
      <dialog ref={dialog} aria-label={`Bilder, ${title}`} onClose={() => setOpen(null)} className="m-0 h-dvh max-h-none w-screen max-w-none bg-black/95 p-0 text-white"
        onKeyDown={(event) => { if (event.key === "ArrowRight") step(1); if (event.key === "ArrowLeft") step(-1); }}>
        {open !== null && (
          <div className="relative grid h-full place-items-center">
            {/* eslint-disable-next-line @next/next/no-img-element -- visas i sin egen storlek */}
            <img src={mediaUrl(images[open]!.path!)} alt={label(open)} className="max-h-[88dvh] max-w-full object-contain" />
            <button type="button" autoFocus aria-label="Stäng" onClick={() => setOpen(null)} className="absolute right-3 top-3 grid size-12 cursor-pointer place-items-center rounded-full bg-white/15 hover:bg-white/30"><X aria-hidden /></button>
            {images.length > 1 && (
              <>
                <button type="button" aria-label="Föregående bild" onClick={() => step(-1)} className="absolute left-3 grid size-12 cursor-pointer place-items-center rounded-full bg-white/15 hover:bg-white/30"><ChevronLeft aria-hidden /></button>
                <button type="button" aria-label="Nästa bild" onClick={() => step(1)} className="absolute right-3 grid size-12 cursor-pointer place-items-center rounded-full bg-white/15 hover:bg-white/30"><ChevronRight aria-hidden /></button>
                <p aria-live="polite" className="absolute bottom-4 rounded-full bg-black/60 px-4 py-1.5 font-semibold">{images[open]!.alt && `${images[open]!.alt}, `}{open + 1} av {images.length}</p>
              </>
            )}
          </div>
        )}
      </dialog>
    </>
  );
}