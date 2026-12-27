"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Check, CircleCheckBig, Flag, HandHelping, LoaderCircle, MessageCircle, Repeat, Star, X } from "lucide-react";
import {
  answerInterest, confirmDone, report, sendInterest, startConversation, releaseInterest, withdrawInterest, writeReview,
} from "@/app/meddelanden/actions";
import type { ActionResult, Interest, Kind, PriceType } from "@/lib/shared";

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = ref.current!;
    element.showModal();
    return () => element.close();
  }, []);
  return (
    <dialog ref={ref} aria-label={title} onCancel={onClose} onClick={(event) => event.target === ref.current && onClose()}
      className="sheet-dialog m-auto w-full max-w-lg bg-surface p-0 text-ink backdrop:bg-black/50 max-sm:mb-0 max-sm:rounded-t-3xl sm:rounded-3xl">
      <div className="flex items-center justify-between border-b border-line py-3 pl-6 pr-3">
        <h2 className="text-xl font-bold">{title}</h2>
        <button type="button" className="icon-btn" aria-label="Stäng" onClick={onClose}><X aria-hidden /></button>
      </div>
      <div className="p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">{children}</div>
    </dialog>
  );
}

const Spinner = () => <LoaderCircle size={19} aria-hidden className="animate-spin" />;
const Problem = ({ children }: { children: string }) => <p role="alert" className="mt-3 font-semibold text-danger empty:hidden">{children}</p>;

function useAction() {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const run = <T,>(work: () => Promise<ActionResult<T>>, then?: (result: T) => void) =>
    startTransition(async () => {
      const result = await work();
      setError(result.ok ? "" : result.error);
      if (result.ok) then?.(result);
    });
  return { pending, error, setError, run };
}

export function ListingReply({ id, kind, name, priceType, price, myInterest }: {
  id: string; kind: Kind; name: string; priceType: PriceType; price: number | null; myInterest: Interest["status"] | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState<"interest" | "question" | null>(null);
  const [text, setText] = useState("");
  const [amount, setAmount] = useState(price ? String(price) : "");
  const { pending, error, setError, run } = useAction();
  const label = kind === "seek" ? "Jag kan hjälpa" : "Jag vill ha hjälp";
  const close = () => {
    setOpen(null);
    setError("");
  };

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (open === "interest") {
      run(() => sendInterest(id, text, priceType === "swap" || !amount ? null : Number(amount)), () => {
        close();
        setText("");
        router.refresh();
      });
    } else {
      run(() => startConversation(id, text), (result) => router.push(`/meddelanden/${result.conversation_id}`));
    }
  }

  return (
    <div className="mb-3 space-y-3">
      {myInterest ? (
        <div role="status" className="rounded-2xl bg-tint p-4">
          <p className="flex items-center gap-2 font-bold"><Check size={20} aria-hidden className="text-primary" />
            {{ sent: `${name} har fått ditt svar`, accepted: "Du blev vald", declined: "Någon annan blev vald", withdrawn: "Du har dragit tillbaka ditt svar" }[myInterest]}
          </p>
          <Link href="/mina-intressen" className="link mt-1 inline-block py-1">Visa mina svar</Link>
        </div>
      ) : (
        <button type="button" className="btn w-full" onClick={() => setOpen("interest")}><HandHelping size={21} aria-hidden /> {label}</button>
      )}
      <button type="button" className="btn-quiet w-full" onClick={() => setOpen("question")}><MessageCircle size={20} aria-hidden /> Skriv ett meddelande</button>

      {open && (
        <Dialog title={open === "interest" ? label : `Skriv till ${name}`} onClose={close}>
          <form onSubmit={submit}>
            <label className="block">
              <span className="mb-1.5 block font-semibold">{open === "interest" ? `Hälsning till ${name}` : "Meddelande"}</span>
              <textarea autoFocus rows={5} value={text} maxLength={open === "interest" ? 1000 : 2000} onChange={(e) => setText(e.target.value)} className="field py-3"
                placeholder={open === "interest" ? (kind === "seek" ? "Berätta när du kan och om du har gjort något liknande." : "Berätta vad du behöver hjälp med och när det passar.") : undefined} />
            </label>
            {open === "interest" && priceType !== "swap" && (
              <label className="mt-4 block max-w-56">
                <span className="mb-1.5 block font-semibold">Ditt förslag{priceType === "hourly" ? " per timme" : ""}</span>
                <span className="relative block">
                  <input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, "").slice(0, 6))} className="field pr-12 font-bold" />
                  <span aria-hidden className="absolute right-4 top-3 text-muted">kr</span>
                </span>
              </label>
            )}
            <Problem>{error}</Problem>
            <button className="btn mt-5 w-full" disabled={pending}>{pending && <Spinner />} Skicka</button>
            <p className="mt-3 text-sm text-muted">Ditt telefonnummer och din e-post skickas inte med.</p>
          </form>
        </Dialog>
      )}
    </div>
  );
}

// Knapparna som gäller just nu för ett intresse, oavsett vilken sida man står på.
export function InterestActions({ interest, inChat = false }: { interest: Interest; inChat?: boolean }) {
  const router = useRouter();
  const { pending, error, run } = useAction();
  const [confirming, setConfirming] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const taken = interest.listing.taken;
  const { id, status, role, my_done: mine, other_done: theirs, reviewed } = interest;
  const name = interest.other?.display_name ?? "Den andra";
  const chat = interest.conversation_id && !inChat && (
    <Link href={`/meddelanden/${interest.conversation_id}`} className="btn-quiet"><MessageCircle size={19} aria-hidden /> Öppna chatten</Link>
  );

  return (
    <div>
      {status === "sent" && role === "owner" && (
        <div className="flex flex-wrap gap-3">
          <button type="button" className="btn" disabled={pending}
            onClick={() => run(() => answerInterest(id, true), (r) => r.conversation_id && router.push(`/meddelanden/${r.conversation_id}`))}>
            {pending ? <Spinner /> : <Check size={20} aria-hidden />} {taken ? `Välj även ${name}` : `Välj ${name}`}
          </button>
          <button type="button" className="btn-quiet" disabled={pending} onClick={() => run(() => answerInterest(id, false))}>Tacka nej</button>
        </div>
      )}
      {status === "sent" && role === "sender" && (
        <button type="button" className="chip" disabled={pending} onClick={() => run(() => withdrawInterest(id))}>Dra tillbaka</button>
      )}
      {leaving ? (
        <div className="space-y-3 rounded-2xl bg-page p-4">
          <p>{interest.listing.kind === "offer" ? `${name} får veta att det inte blir av.` : role === "owner" ? `${name} får veta att valet är ändrat, och uppdraget syns för alla igen.` : `${name} får veta det, och uppdraget syns för alla igen.`}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" autoFocus className="chip !border-primary text-primary" disabled={pending} onClick={() => run(() => releaseInterest(id), () => setLeaving(false))}>Ja, det blir inget</button>
            <button type="button" className="chip" onClick={() => setLeaving(false)}>Avbryt</button>
          </div>
        </div>
      ) : status === "accepted" && !mine && (
        confirming ? (
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-semibold">Är jobbet gjort?</p>
            <button type="button" autoFocus className="chip !border-primary text-primary" disabled={pending} onClick={() => run(() => confirmDone(id), () => setConfirming(false))}>Ja, det är klart</button>
            <button type="button" className="chip" onClick={() => setConfirming(false)}>Inte än</button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            {chat}
            <button type="button" className={theirs ? "btn" : "btn-quiet"} onClick={() => setConfirming(true)}><CircleCheckBig size={19} aria-hidden /> Markera som klart</button>
            <button type="button" className="chip" onClick={() => setLeaving(true)}>{role === "owner" ? "Det blev inget av" : "Jag kan inte längre"}</button>
            {theirs && <p className="text-sm text-muted">{name} säger att det är klart.</p>}
          </div>
        )
      )}
      {status === "accepted" && mine && (
        <div className="flex flex-wrap items-center gap-3">
          {chat}
          {!theirs && <p className="text-muted">Du har markerat det som klart. Vi väntar på {name}.</p>}
          {theirs && !reviewed && <Link href={`/omdomen/${id}`} className="btn"><Star size={19} aria-hidden /> Lämna omdöme</Link>}
          {theirs && role === "owner" && interest.other && (
            <Link href={`/skapa?kopia=${interest.listing.id}&fraga=${interest.other.id}`} className="btn-quiet"><Repeat size={18} aria-hidden /> Fråga {name} igen</Link>
          )}
          {theirs && reviewed && <p className="flex items-center gap-2 text-muted"><Check size={18} aria-hidden className="text-primary" /> Klart, och du har lämnat omdöme.</p>}
        </div>
      )}
      <Problem>{error}</Problem>
    </div>
  );
}

export function ReviewForm({ id, name, reviewed }: { id: string; name: string; reviewed: boolean }) {
  const [rating, setRating] = useState(0);
  const [body, setBody] = useState("");
  const [done, setDone] = useState(false);
  const { pending, error, setError, run } = useAction();
  const words = ["", "Dåligt", "Sådär", "Okej", "Bra", "Mycket bra"];
  if (done || reviewed) {
    return (
      <div role="status" className="rounded-3xl bg-tint p-6">
        <h2 className="text-xl font-bold">Tack för ditt omdöme</h2>
        <p className="mt-2 text-muted">Det visas när {name} också har skrivit, eller senast om 14 dagar.</p>
      </div>
    );
  }
  return (
    <form onSubmit={(event) => {
      event.preventDefault();
      if (!rating) return setError("Välj ett betyg.");
      run(() => writeReview(id, rating, body), () => setDone(true));
    }}>
      <fieldset>
        <legend className="mb-2 font-semibold">Hur gick det?</legend>
        <div className="flex items-center gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="cursor-pointer rounded-lg p-1.5 text-star has-focus-visible:outline-3 has-focus-visible:outline-primary">
              <input type="radio" name="rating" value={n} checked={rating === n} onChange={() => { setRating(n); setError(""); }} className="sr-only" />
              <Star size={36} aria-hidden fill={n <= rating ? "currentColor" : "none"} /><span className="sr-only">{n} av 5, {words[n]}</span>
            </label>
          ))}
          <span aria-hidden className="ml-3 font-bold">{words[rating]}</span>
        </div>
      </fieldset>
      <label className="mt-6 block">
        <span className="mb-1.5 block font-semibold">Berätta för andra, om du vill</span>
        <textarea rows={5} maxLength={1000} value={body} onChange={(e) => setBody(e.target.value)} className="field py-3" />
      </label>
      <Problem>{error}</Problem>
      <button className="btn mt-5" disabled={pending}>{pending && <Spinner />} Skicka omdöme</button>
    </form>
  );
}

const reasons = [
  ["fraud", "Bedrägeri eller förskott"], ["harassment", "Hot eller trakasserier"], ["sex", "Sexuellt innehåll"], ["drugs", "Droger"],
  ["violence", "Våld"], ["license", "Saknar behörighet"], ["illegal", "Annat olagligt"], ["spam", "Reklam eller spam"], ["other", "Något annat"],
] as const;

export function ReportButton({ type, target, className = "chip", small = false }: { type: "listing" | "profile" | "message" | "review"; target: string; className?: string; small?: boolean }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [done, setDone] = useState(false);
  const { pending, error, setError, run } = useAction();
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}><Flag size={small ? 11 : 16} aria-hidden /> Rapportera</button>
      {open && (
        <Dialog title="Rapportera" onClose={() => setOpen(false)}>
          {done ? <p role="status" className="text-lg">Tack. En av oss tittar på det, och du får ett besked när vi är klara. Den du rapporterar får inte veta vem du är.</p> : (
            <form onSubmit={(event) => {
              event.preventDefault();
              if (!reason) return setError("Välj en orsak.");
              run(() => report(type, target, reason, details), () => setDone(true));
            }}>
              <fieldset>
                <legend className="mb-3 font-semibold">Vad är fel?</legend>
                <div className="flex flex-wrap gap-2">
                  {reasons.map(([value, label]) => (
                    <label key={value} className="chip has-checked:border-primary has-checked:bg-tint has-checked:text-primary">
                      <input type="radio" name="reason" checked={reason === value} onChange={() => setReason(value)} className="sr-only" />{label}
                    </label>
                  ))}
                </div>
              </fieldset>
              <label className="mt-5 block"><span className="mb-1.5 block font-semibold">Berätta mer, om du vill</span>
                <textarea rows={3} maxLength={2000} value={details} onChange={(e) => setDetails(e.target.value)} className="field py-3" />
              </label>
              <Problem>{error}</Problem>
              <button className="btn mt-5 w-full" disabled={pending}>{pending && <Spinner />} Skicka rapport</button>
            </form>
          )}
        </Dialog>
      )}
    </>
  );
}
