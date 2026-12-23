import type { Metadata } from "next";
import { Bell, CalendarClock, CircleCheckBig, Flag, HandHelping, MapPinned, MessageCircle, Repeat, Scale, ShieldCheck } from "lucide-react";
import { readNotifications } from "@/app/meddelanden/actions";
import { ageLabel } from "@/lib/shared";
import { requireUser } from "@/lib/social";
import { createClient } from "@/lib/supabase";
import { NotificationLink } from "./notification-link";

export const metadata: Metadata = { title: "Aviseringar", robots: { index: false } };

type Row = { id: string; type: string; title: string; body: string; link: string; read_at: string | null; created_at: string };
const icons = { message: MessageCircle, appointment: CalendarClock, invite: Repeat, interest: HandHelping, interest_answer: HandHelping, done: CircleCheckBig, watch: MapPinned, expiry: CalendarClock, moderation: Scale, report: Flag, role: ShieldCheck };

export default async function NotificationsPage() {
  const user = await requireUser("/aviseringar");
  const supabase = await createClient();
  const { data, error } = await supabase.from("notifications").select("id,type,title,body,link,read_at,created_at")
    .eq("user_id", user.id).order("created_at", { ascending: false }).limit(100);
  if (error) throw new Error(`Aviseringar: ${error.message}`);
  const rows = data as Row[];
  return (
    <div className="wrap max-w-3xl pt-8 lg:pt-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-extrabold sm:text-4xl">Aviseringar</h1>
        {rows.some((r) => !r.read_at) && <form action={readNotifications}><button className="chip">Markera alla som lästa</button></form>}
      </div>
      {rows.length ? (
        <ul className="mt-6 divide-y divide-line overflow-hidden rounded-3xl border border-line bg-surface">
          {rows.map((row) => {
            const Icon = icons[row.type as keyof typeof icons] ?? Bell;
            return (
              <li key={row.id}>
                <NotificationLink id={row.id} unread={!row.read_at} href={row.link} className="flex gap-4 p-4 hover:bg-page sm:p-5">
                  <span className={`grid size-11 shrink-0 place-items-center rounded-full ${row.read_at ? "bg-page text-muted" : "bg-tint text-primary"}`}><Icon size={21} aria-hidden /></span>
                  <span className="min-w-0 flex-1">
                    <span className={row.read_at ? "block" : "block font-bold"}>{row.title}{!row.read_at && <span className="sr-only"> (ny)</span>}</span>
                    <span className="block break-words text-muted">{row.body}</span>
                    <time dateTime={row.created_at} suppressHydrationWarning className="mt-1 block text-sm text-muted">{ageLabel(row.created_at)}</time>
                  </span>
                  {!row.read_at && <span aria-hidden className="mt-2 size-2.5 shrink-0 rounded-full bg-primary" />}
                </NotificationLink>
              </li>
            );
          })}
        </ul>
      ) : <p className="mt-6 text-lg text-muted">Här är det lugnt. Du får besked när någon svarar dig.</p>}
    </div>
  );
}