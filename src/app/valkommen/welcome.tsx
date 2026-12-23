"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { BellRing, HandHelping, MapPinned, MessageCircle, Search, ShieldCheck } from "lucide-react";
import { updateProfile } from "@/app/meddelanden/actions";
import { InviteButton } from "@/components/invite-button";
import { PlaceInput } from "@/components/place-input";
import { AvatarUpload } from "@/components/profile-images";
import { searchHref, type Place, type ProfileImage } from "@/lib/shared";

const facts = [
  [MapPinned, "Allt finns på kartan", "Se vem som behöver hjälp och vem som kan hjälpa till nära dig."],
  [MessageCircle, "Ni kommer överens själva", "Svara, chatta och bestäm tid och pris. Ditt telefonnummer behövs inte."],
  [ShieldCheck, "Din adress är skyddad", "Andra ser bara ett ungefärligt område. Betala aldrig i förskott."],
] as const;

export function Welcome({ name, city, images }: { name: string; city: string; images: ProfileImage[] }) {
  const [step, setStep] = useState(0);
  const [place, setPlace] = useState<{ text: string; place: Place | null }>({ text: city, place: null });
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (step > 0) heading.current?.focus();
  }, [step]);
  const near = { plats: place.text, lat: place.place?.lat ?? null, lng: place.place?.lng ?? null };
  const choices = [
    [Search, "Jag behöver hjälp", "Lägg upp det du behöver hjälp med.", "/skapa"],
    [HandHelping, "Jag vill hjälpa till", "Se uppdrag nära dig på kartan.", searchHref({ ...near, typ: "soker" })],
    [BellRing, "Jag vill bara hålla koll", "Få veta när något dyker upp i närheten.", searchHref(near).replace("/sok", "/bevakningar/ny")],
  ] as const;

  return (
    <div className="mx-auto max-w-xl px-4 pt-8 lg:pt-14">
      <div className="mb-7 flex items-center gap-4">
        <div className="flex flex-1 gap-1.5" aria-hidden>{[0, 1, 2].map((i) => <span key={i} className={`h-1.5 flex-1 rounded-full ${i <= step ? "bg-primary" : "bg-line"}`} />)}</div>
        {step < 2 && <button type="button" className="link min-h-11" onClick={() => setStep(2)}>Hoppa över</button>}
      </div>
      <h1 ref={heading} tabIndex={-1} className="text-3xl font-extrabold outline-none sm:text-4xl">{[`Välkommen, ${name}`, "Visa vem du är", "Vad vill du göra först?"][step]}</h1>
      {step === 0 && (
        <ul className="mt-7 space-y-6">
          {facts.map(([Icon, title, text]) => <li key={title} className="flex gap-4"><span className="grid size-12 shrink-0 place-items-center rounded-full bg-tint text-primary"><Icon aria-hidden /></span><div><h2 className="text-lg font-bold">{title}</h2><p className="text-muted">{text}</p></div></li>)}
        </ul>
      )}
      {step === 1 && (
        <div className="mt-7 space-y-8">
          <AvatarUpload name={name} images={images} />
          <div><h2 className="mb-2 font-semibold">Var bor du?</h2><PlaceInput label="Din ort" placeholder="Ort eller stadsdel" value={place.text} onChange={(found, text) => { setPlace({ place: found, text }); setError(""); }} /><p className="mt-2 text-sm text-muted">Bara orten visas på din profil.</p></div>
        </div>
      )}
      {step === 2 && (
        <>
          <ul className="mt-7 space-y-3">
            {choices.map(([Icon, title, text, href]) => <li key={title}><Link href={href} className="flex items-center gap-4 rounded-2xl border-2 border-line bg-surface p-4 hover:border-primary hover:bg-tint"><span className="grid size-12 shrink-0 place-items-center rounded-full bg-primary text-on-primary"><Icon aria-hidden /></span><span><span className="block text-lg font-bold">{title}</span><span className="text-muted">{text}</span></span></Link></li>)}
          </ul>
          <div className="mt-9 rounded-3xl bg-tint p-5 sm:p-6"><h2 className="text-lg font-bold">Fixli blir bättre med fler i närheten</h2><p className="mb-4 mt-1 text-muted">Tipsa någon i trapphuset eller på gatan.</p><InviteButton /></div>
        </>
      )}
      <p role="alert" className="mt-5 font-semibold text-danger empty:hidden">{error}</p>
      {step < 2 && (
        <button type="button" className="btn mt-9 w-full" disabled={pending} onClick={() => {
          const town = place.place?.city ?? place.text.trim();
          if (step === 0 || !town || town === city) return setStep(step + 1);
          startTransition(async () => {
            const result = await updateProfile({ city: town });
            if (result.ok) setStep(2);
            else setError(result.error);
          });
        }}>Fortsätt</button>
      )}
    </div>
  );
}
