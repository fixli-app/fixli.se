"use client";

import { useState, useTransition } from "react";
import { updateProfile } from "@/app/meddelanden/actions";
import { AvailabilityGrid } from "@/components/availability";
import type { Availability } from "@/lib/shared";

export function ProfileForm({ initial }: {
  initial: { display_name: string; city: string; bio: string; skills: string; availability: Availability };
}) {
  const [values, setValues] = useState(initial);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const set = (next: Partial<typeof initial>) => {
    setValues((current) => ({ ...current, ...next }));
    setMessage(null);
  };
  const field = (key: "display_name" | "city" | "bio" | "skills") => ({
    value: values[key],
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set({ [key]: event.target.value }),
  });
  return (
    <form className="space-y-6" onSubmit={(event) => {
      event.preventDefault();
      startTransition(async () => {
        const skills = values.skills.split(",").map((s) => s.trim()).filter(Boolean);
        const result = await updateProfile({ ...values, skills });
        setMessage(result.ok ? { ok: true, text: "Profilen är sparad." } : { ok: false, text: result.error });
      });
    }}>
      <div className="grid gap-5 sm:grid-cols-2">
        <label className="block"><span className="mb-1.5 block font-semibold">Namn</span><input {...field("display_name")} maxLength={40} required className="field" /></label>
        <label className="block"><span className="mb-1.5 block font-semibold">Ort</span><input {...field("city")} maxLength={80} autoComplete="address-level2" className="field" /></label>
      </div>
      <label className="block"><span className="mb-1.5 block font-semibold">Om mig</span>
        <textarea {...field("bio")} rows={4} maxLength={1000} className="field py-3" placeholder="Berätta vad du är bra på och när du brukar kunna." />
      </label>
      <label className="block"><span className="mb-1.5 block font-semibold">Det här kan jag, med komma mellan</span><input {...field("skills")} maxLength={600} placeholder="måla, snickra, passa hund" className="field" /></label>
      <fieldset>
        <legend className="font-semibold">När brukar du kunna?</legend>
        <p className="mb-3 text-sm text-muted">Visas på din profil och på annonser där du erbjuder hjälp. Lämna tomt om det varierar.</p>
        <AvailabilityGrid value={values.availability} onChange={(availability) => set({ availability })} />
      </fieldset>
      <div className="flex flex-wrap items-center gap-4">
        <button className="btn" disabled={pending}>{pending ? "Sparar" : "Spara profil"}</button>
        <p role="status" className={`font-semibold ${message?.ok ? "text-primary" : "text-danger"}`}>{message?.text}</p>
      </div>
    </form>
  );
}
