"use client";

import { useState, useTransition } from "react";
import { RobotBox, useRobotCheck } from "@/components/robot-check";
import { sendTicket } from "./actions";

const reasons = ["Bedrägeri eller förskott", "Hot eller trakasserier", "Sexuellt innehåll", "Droger", "Våld", "Saknar behörighet", "Annat olagligt", "Reklam eller spam", "Något annat"];

export function ContactForm({ email, report }: { email: string; report?: { title: string; url: string } }) {
  const [done, setDone] = useState<{ number: number; mailed: boolean } | null>(null);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const { check, getToken } = useRobotCheck();
  if (done) return <div role="status" className="rounded-3xl bg-tint p-7"><h2 className="text-2xl font-bold">Tack, vi har fått ditt ärende</h2><p className="mt-2 text-lg">Ditt ärendenummer är <strong>{done.number}</strong>. {done.mailed ? "Vi har skickat en kopia till din e-post." : "Skriv gärna upp det."}</p></div>;
  return (
    <form className="space-y-5" onSubmit={(event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      startTransition(async () => {
        form.set("robot", await getToken());
        const result = await sendTicket(form);
        if (result.ok) setDone(result);
        else setError(result.error);
      });
    }}>
      <label className="block"><span className="mb-1.5 block font-semibold">Din e-post</span><input type="email" name="email" defaultValue={email} required autoComplete="email" className="field" /></label>
      {report ? (
        <>
          <input type="hidden" name="listing" value={report.url} />
          <label className="block"><span className="mb-1.5 block font-semibold">Vad är fel?</span>
            <select name="subject" required defaultValue="" className="field"><option value="" disabled>Välj en orsak</option>{reasons.map((text) => <option key={text} value={`Rapport: ${text}`}>{text}</option>)}</select>
          </label>
        </>
      ) : <label className="block"><span className="mb-1.5 block font-semibold">Vad gäller det?</span><input name="subject" required maxLength={120} className="field" /></label>}
      <label className="block"><span className="mb-1.5 block font-semibold">{report ? "Berätta mer" : "Meddelande"}</span><textarea name="body" required rows={7} maxLength={4000} className="field py-3" /></label>
      <input name="webbplats" tabIndex={-1} autoComplete="off" aria-hidden className="absolute -left-[9999px]" />
      <p role="alert" className="font-semibold text-danger empty:hidden">{error}</p>
      <RobotBox check={check} />
      <button className="btn px-8" disabled={pending}>{pending ? "Skickar" : "Skicka"}</button>
    </form>
  );
}