import { ageLabel } from "@/lib/shared";
import { requireStaff } from "@/lib/staff";
import { createClient } from "@/lib/supabase";
import { closeTicket } from "../actions";

type Ticket = { id: number; email: string; subject: string; body: string; created_at: string };

export default async function TicketsPage() {
  await requireStaff("/admin/arenden");
  const supabase = await createClient();
  const { data, error } = await supabase.from("support_tickets").select("id,email,subject,body,created_at").is("closed_at", null).order("created_at").limit(100);
  if (error) throw new Error(error.message);
  const tickets = data as Ticket[];
  if (!tickets.length) return <p className="rounded-3xl bg-tint p-8 text-lg font-bold">Inga öppna ärenden.</p>;
  return (
    <ul className="grid gap-4 lg:grid-cols-2">
      {tickets.map((t) => (
        <li key={t.id} className="panel space-y-3">
          <p className="text-sm text-muted">Ärende {t.id}, {ageLabel(t.created_at)}</p>
          <h2 className="text-lg font-bold">{t.subject}</h2>
          <p className="whitespace-pre-line break-words">{t.body}</p>
          <div className="flex flex-wrap gap-2"><a href={`mailto:${t.email}?subject=${encodeURIComponent(`Ärende ${t.id}: ${t.subject}`)}`} className="chip break-all">Svara {t.email}</a><form action={closeTicket.bind(null, t.id)}><button className="chip">Stäng ärendet</button></form></div>
        </li>
      ))}
    </ul>
  );
}