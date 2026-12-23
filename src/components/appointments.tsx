"use client";

import { useState, useTransition } from "react";
import { CalendarCheck, CalendarClock, CalendarPlus, CalendarX, Check, LoaderCircle } from "lucide-react";
import { answerTime, proposeTime } from "@/app/meddelanden/actions";
import { stockholmTime, type Appointment } from "@/lib/shared";

const full = (date: string) =>
  new Date(date).toLocaleString("sv-SE", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Stockholm" });

export function AppointmentCard({ appointment: a, mine, name, open }: { appointment: Appointment; mine: boolean; name: string; open: boolean }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [now] = useState(() => Date.now());
  const past = new Date(a.starts_at).getTime() < now;
  const act = (action: "accept" | "decline" | "cancel") => startTransition(async () => {
    const result = await answerTime(a.id, action);
    setError(result.ok ? "" : result.error);
  });
  const { title, Icon } = {
    proposed: { title: past ? "Förslaget hann gå ut" : mine ? `Du föreslog en tid. Väntar på ${name}` : `${name} föreslår en tid`, Icon: CalendarClock },
    accepted: { title: past ? "Ni sågs" : "Tiden är bestämd", Icon: CalendarCheck },
    declined: { title: mine ? `${name} kunde inte` : "Du tackade nej", Icon: CalendarX },
    cancelled: { title: "Tiden gäller inte längre", Icon: CalendarX },
  }[a.status];
  const active = !past && (a.status === "proposed" || a.status === "accepted");

  return (
    <div className={`my-4 w-full max-w-md self-center rounded-3xl border bg-surface p-4 sm:p-5 ${a.status === "accepted" && !past ? "border-primary ring-1 ring-primary" : "border-line"} ${active ? "" : "opacity-70"}`}>
      <div className="flex gap-3">
        <Icon size={24} aria-hidden className={active ? "shrink-0 text-primary" : "shrink-0 text-muted"} />
        <div className="min-w-0">
          <p className="text-sm text-muted">{title}</p>
          <p className={`text-lg font-bold first-letter:uppercase ${a.status === "declined" || a.status === "cancelled" ? "line-through" : ""}`}>{full(a.starts_at)}</p>
          {a.note && <p className="mt-1 break-words">{a.note}</p>}
        </div>
      </div>
      {active && open && (
        <div className="mt-4 flex flex-wrap gap-2">
          {a.status === "proposed" && !mine && (
            <>
              <button type="button" className="btn min-h-11" disabled={pending} onClick={() => act("accept")}>{pending ? <LoaderCircle size={18} aria-hidden className="animate-spin" /> : <Check size={18} aria-hidden />} Det passar</button>
              <button type="button" className="chip" disabled={pending} onClick={() => act("decline")}>Passar inte</button>
            </>
          )}
          {a.status === "accepted" && <a href={`/api/kalender/${a.id}`} download className="chip"><CalendarPlus size={16} aria-hidden /> Lägg i kalendern</a>}
          {(a.status === "accepted" || mine) && <button type="button" className="chip" disabled={pending} onClick={() => act("cancel")}>{a.status === "accepted" ? "Avboka" : "Dra tillbaka"}</button>}
        </div>
      )}
      <p role="alert" className="mt-2 font-semibold text-danger empty:hidden">{error}</p>
    </div>
  );
}

export function ProposeTime({ conversation, onDone }: { conversation: string; onDone: () => void }) {
  const [today] = useState(() => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Stockholm" }));
  const [date, setDate] = useState("");
  const [clock, setClock] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  return (
    <form aria-label="Föreslå tid" className="mb-3 space-y-3 rounded-3xl border border-line bg-page p-4" onSubmit={(event) => {
      event.preventDefault();
      const at = stockholmTime(date, clock);
      if (!at) return setError("Välj både dag och klockslag.");
      startTransition(async () => {
        const result = await proposeTime(conversation, at, note);
        if (result.ok) onDone();
        else setError(result.error);
      });
    }}>
      <div className="grid grid-cols-2 gap-3">
        <label className="block"><span className="mb-1 block text-sm font-semibold">Dag</span><input type="date" autoFocus min={today} value={date} onChange={(e) => { setDate(e.target.value); setError(""); }} className="field px-3" /></label>
        <label className="block"><span className="mb-1 block text-sm font-semibold">Klockan</span><input type="time" value={clock} onChange={(e) => { setClock(e.target.value); setError(""); }} className="field px-3" /></label>
      </div>
      <label className="block"><span className="mb-1 block text-sm font-semibold">Något att tänka på, om du vill</span><input value={note} maxLength={200} onChange={(e) => { setNote(e.target.value); setError(""); }} placeholder="Ring på dörren när du är här" className="field" /></label>
      <p role="alert" className="font-semibold text-danger empty:hidden">{error}</p>
      <div className="flex gap-2"><button className="btn min-h-11" disabled={pending}>Skicka förslag</button><button type="button" className="chip" onClick={onDone}>Avbryt</button></div>
    </form>
  );
}
