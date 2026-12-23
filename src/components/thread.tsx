"use client";

import { createBrowserClient } from "@supabase/ssr";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, Ban, CalendarPlus, EllipsisVertical, ImagePlus, SendHorizontal, ShieldAlert, ShieldCheck } from "lucide-react";
import { markRead, sendImage, sendMessage, setBlocked } from "@/app/meddelanden/actions";
import { AppointmentCard, ProposeTime } from "@/components/appointments";
import { Avatar } from "@/components/person";
import { InterestActions, ReportButton } from "@/components/social";
import {
  listingHref, personName, priceLabel, type Appointment, type Category, type ConversationDetail, type Message,
} from "@/lib/shared";
import { imageForm } from "@/lib/shrink";

const zone = { timeZone: "Europe/Stockholm" } as const;
const time = (date: string) => new Date(date).toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit", ...zone });
const day = (date: string) => new Date(date).toLocaleDateString("sv-SE", { weekday: "long", day: "numeric", month: "long", ...zone });
const risky = /\b(bank-?id|förskott|i förväg|verifieringskod|engångskod|säkerhetskod|kortnummer)\b/i;

type Waiting = { key: number; body?: string; url?: string };
type Entry = { id: string; at: string; message?: Message; appointment?: Appointment };

export function Thread({ conversation, messages, appointments, me, categories }: {
  conversation: ConversationDetail; messages: Message[]; appointments: Appointment[]; me: string; categories: Category[];
}) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [sending, setSending] = useState<Waiting[]>([]);
  const [error, setError] = useState("");
  const [menu, setMenu] = useState(false);
  const [planning, setPlanning] = useState(false);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const counter = useRef(0);
  const list = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const { id, other, listing, interest } = conversation;
  const name = personName(other);
  const last = messages.at(-1);
  const entries: Entry[] = [
    ...messages.map((message) => ({ id: message.id, at: message.created_at, message })),
    ...appointments.map((appointment) => ({ id: appointment.id, at: appointment.created_at, appointment })),
  ].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());

  useEffect(() => {
    const supabase = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);
    let live = false;
    let closed = false;
    const filter = `conversation_id=eq.${id}`;
    const channel = supabase
      .channel(`chatt-${id}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter }, () => router.refresh())
      .on("postgres_changes", { event: "*", schema: "public", table: "appointments", filter }, () => router.refresh())
      // "SUBSCRIBED" kommer även när databasen nekar, så bara det här svaret betyder att ändringar når fram.
      .on("system", {}, (reply: { status?: string; extension?: string }) => {
        if (reply.extension !== "postgres_changes") return;
        live = reply.status === "ok";
        if (live && !closed) router.refresh();
      });
    // Utan inloggningen i anslutningen ser databasen en utloggad besökare och skickar ingenting.
    void supabase.realtime.setAuth().catch(() => {}).then(() => {
      if (closed) return;
      channel.subscribe((status) => {
        if (status !== "SUBSCRIBED") live = false;
      });
    });
    // Reserv när realtid inte går att nå, till exempel bakom vissa brandväggar.
    const timer = setInterval(() => !live && document.visibilityState === "visible" && router.refresh(), 5000);
    return () => {
      closed = true;
      clearInterval(timer);
      void supabase.removeChannel(channel);
    };
  }, [id, router]);

  useEffect(() => {
    if (last && last.sender_id !== me) void markRead(id);
  }, [id, me, last]);
  useLayoutEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [entries.length, sending.length]);

  // Allt skickas i tur och ordning, även om man skriver snabbare än nätet hinner med.
  function enqueue(item: Omit<Waiting, "key">, send: () => Promise<{ ok: true } | { ok: false; error: string }>, onFail?: () => void) {
    const key = counter.current++;
    setSending((waiting) => [...waiting, { key, ...item }]);
    setError("");
    queue.current = queue.current.then(async () => {
      const result = await send().catch(() => ({ ok: false, error: "Det kom inte fram. Kontrollera din uppkoppling." }) as const);
      setSending((waiting) => waiting.filter((m) => m.key !== key));
      if (item.url) URL.revokeObjectURL(item.url);
      if (!result.ok) {
        onFail?.();
        setError(result.error);
      }
    });
  }
  function submit() {
    const body = text.trim();
    if (!body) return;
    setText("");
    enqueue({ body }, () => sendMessage(id, body), () => setText((current) => (current ? `${body}\n${current}` : body)));
  }
  function attach(files: FileList | null) {
    for (const file of [...(files ?? [])].slice(0, 5)) {
      if (!file.type.startsWith("image/")) {
        setError("Du kan bara skicka bilder.");
        continue;
      }
      enqueue({ url: URL.createObjectURL(file) }, async () => {
        const form = await imageForm(file).catch(() => null);
        return form ? sendImage(id, form) : { ok: false, error: "Filen gick inte att läsa som bild." };
      });
    }
  }

  return (
    <section aria-label={`Chatt med ${name}`} className="flex h-full min-h-0 flex-col">
      <header className="relative z-10 border-b border-line bg-surface px-3 py-2.5 sm:px-5">
        <div className="flex items-center gap-3">
          <Link href="/meddelanden" aria-label="Alla meddelanden" className="icon-btn -ml-1 lg:hidden"><ArrowLeft aria-hidden /></Link>
          <Avatar name={name} path={other?.avatar} size={42} />
          <div className="min-w-0 flex-1">
            <h1 className="truncate font-bold leading-tight">{other ? <Link href={`/profil/${other.id}`} className="hover:underline">{name}</Link> : name}</h1>
            {listing && (
              <p className="truncate text-sm text-muted">
                {listing.status === "published" ? <Link href={listingHref(listing, categories)} className="hover:text-ink hover:underline">{listing.title}</Link> : listing.title}, {priceLabel(listing)}
              </p>
            )}
          </div>
          {other && <button type="button" className="icon-btn" aria-label="Fler val" aria-expanded={menu} onClick={() => setMenu(!menu)}><EllipsisVertical aria-hidden /></button>}
        </div>
        {menu && other && (
          <div className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
            <button type="button" className="chip" onClick={async () => {
              const result = await setBlocked(other.id, !conversation.blocked_by_me);
              if (result.ok) setMenu(false);
              else setError(result.error);
            }}>
              <Ban size={16} aria-hidden /> {conversation.blocked_by_me ? `Sluta blockera ${name}` : `Blockera ${name}`}
            </button>
            <ReportButton type="profile" target={other.id} />
          </div>
        )}
        {interest && interest.status === "accepted" && <div className="mt-3 border-t border-line pt-3"><InterestActions interest={interest} inChat /></div>}
      </header>

      <div ref={list} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6" role="log" aria-label="Meddelanden" tabIndex={0}>
        <div className="mx-auto flex max-w-2xl flex-col">
          <p className="mb-5 flex gap-2.5 rounded-2xl bg-tint p-3.5 text-sm">
            <ShieldCheck size={20} aria-hidden className="shrink-0 text-primary" />
            Betala aldrig i förskott, och lämna aldrig ut koder eller BankID. Ingen från Fixli ber om det.
          </p>
          {interest && (
            <div className="mb-5 rounded-2xl border border-line bg-surface p-4">
              <p className="text-sm font-semibold text-muted">{interest.role === "owner" ? `${name} svarade på annonsen` : "Ditt svar på annonsen"}{interest.price_amount !== null && `, ${interest.price_amount.toLocaleString("sv-SE")} kr`}</p>
              <p className="mt-1 whitespace-pre-line break-words">{interest.message}</p>
            </div>
          )}
          {entries.map(({ id: key, at, message, appointment }, i) => {
            const previous = entries[i - 1];
            const newDay = !previous || day(previous.at) !== day(at);
            const mine = message?.sender_id === me;
            return (
              <div key={key} className="contents">
                {newDay && <p className="my-4 text-center text-sm font-semibold text-muted first-letter:uppercase">{day(at)}</p>}
                {appointment && <AppointmentCard appointment={appointment} mine={appointment.proposer_id === me} name={name} open={!conversation.blocked} />}
                {message && (
                  <div className={`flex max-w-[82%] flex-col ${mine ? "items-end self-end" : "items-start self-start"} ${previous?.message?.sender_id === message.sender_id && !newDay ? "mt-1" : "mt-4"}`}>
                    {message.image_path && (
                      <a href={`/api/chattbild/${message.image_path}`} target="_blank" rel="noopener" className="overflow-hidden rounded-3xl border border-line bg-tint">
                        {/* eslint-disable-next-line @next/next/no-img-element -- skyddad bild */}
                        <img src={`/api/chattbild/${message.image_path}`} alt={mine ? "Bild du har skickat" : `Bild från ${name}`} onLoad={() => list.current?.scrollTo({ top: list.current.scrollHeight })} className="max-h-80 w-auto max-w-full" />
                      </a>
                    )}
                    {message.body && (
                      <p className={`whitespace-pre-line break-words rounded-3xl px-4 py-2.5 [overflow-wrap:anywhere] ${mine ? "rounded-br-lg bg-primary text-on-primary" : "rounded-bl-lg border border-line bg-surface"}`}>
                        <span className="sr-only">{mine ? "Du" : name}: </span>{message.body}
                      </p>
                    )}
                    <span className="mt-1 flex items-center gap-3 px-2 text-xs text-muted">
                      {time(at)}{message.review_state === "pending" && ", granskas innan det skickas"}{message.review_state === "rejected" && ", borttaget"}
                      {!mine && <ReportButton type="message" target={message.id} className="inline-flex min-h-6 cursor-pointer items-center gap-1 hover:text-ink hover:underline" small />}
                    </span>
                    {!mine && risky.test(message.body) && (
                      <p className="mt-1.5 flex gap-2 rounded-2xl bg-seek-tint p-3 text-sm"><ShieldAlert size={19} aria-hidden className="shrink-0 text-seek" /> Var försiktig. Den som ber om förskott, koder eller BankID försöker ofta lura dig.</p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
          {sending.map((m) => m.url
            // eslint-disable-next-line @next/next/no-img-element -- lokal förhandsvisning
            ? <img key={m.key} src={m.url} alt="Bilden skickas" className="mt-2 max-h-60 w-auto max-w-[82%] self-end rounded-3xl opacity-60" />
            : <p key={m.key} className="mt-1 max-w-[82%] self-end whitespace-pre-line break-words rounded-3xl rounded-br-lg bg-primary px-4 py-2.5 text-on-primary opacity-60">{m.body}</p>)}
          {!entries.length && !sending.length && <p className="py-8 text-center text-muted">Säg hej och kom överens om tid och plats.</p>}
        </div>
      </div>

      <div className="border-t border-line bg-surface px-3 py-3 sm:px-5">
        {conversation.blocked || !other ? (
          <p className="py-2 text-center text-muted">{conversation.blocked_by_me ? `Du har blockerat ${name}.` : "Det går inte att skriva i den här chatten."}</p>
        ) : (
          <div className="mx-auto max-w-2xl">
            {planning && <ProposeTime conversation={id} onDone={() => setPlanning(false)} />}
            <form className="flex items-end gap-1 sm:gap-2" onSubmit={(event) => { event.preventDefault(); submit(); }}>
              <button type="button" className="icon-btn mb-0.5 text-primary" aria-label="Skicka bild" title="Skicka bild" onClick={() => picker.current?.click()}><ImagePlus size={22} aria-hidden /></button>
              <button type="button" className="icon-btn mb-0.5 text-primary" aria-label="Föreslå tid" title="Föreslå tid" aria-expanded={planning} onClick={() => setPlanning(!planning)}><CalendarPlus size={22} aria-hidden /></button>
              <input ref={picker} type="file" accept="image/*" multiple aria-label="Välj bild att skicka" className="sr-only" tabIndex={-1} onChange={(event) => { attach(event.target.files); event.target.value = ""; }} />
              <textarea value={text} rows={1} maxLength={2000} aria-label="Meddelande" placeholder="Skriv ett meddelande" enterKeyHint="send"
                onChange={(event) => { setText(event.target.value); setError(""); }}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && matchMedia("(pointer: fine)").matches) {
                    event.preventDefault();
                    submit();
                  }
                }}
                className="field max-h-36 min-w-0 resize-none rounded-3xl py-3 [field-sizing:content]" />
              <button aria-label="Skicka" disabled={!text.trim()} className="btn size-12 shrink-0 rounded-full !px-0"><SendHorizontal size={20} aria-hidden /></button>
            </form>
          </div>
        )}
        <p role="alert" className="mx-auto mt-2 max-w-2xl font-semibold text-danger empty:hidden">{error}</p>
      </div>
    </section>
  );
}
