import { getConversation } from "@/lib/social";
import { personName } from "@/lib/shared";
import { createClient, getUser } from "@/lib/supabase";

const stamp = (date: Date) => date.toISOString().replace(/[-:]|\.\d{3}/g, "");
const escape = (text: string) => text.replace(/\\/g, "\\\\").replace(/([,;])/g, "\\$1").replace(/\r?\n/g, "\\n");

// En bestämd tid som kalenderfil.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await getUser()) || !/^[0-9a-f-]{36}$/.test(id)) return new Response(null, { status: 404 });
  const supabase = await createClient();
  const { data } = await supabase.from("appointments").select("id,conversation_id,starts_at,note,status").eq("id", id).maybeSingle();
  if (data?.status !== "accepted") return new Response(null, { status: 404 });
  const conversation = await getConversation(data.conversation_id);
  const start = new Date(data.starts_at);
  const url = `${process.env.NEXT_PUBLIC_SITE_URL}/meddelanden/${data.conversation_id}`;
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Fixli//SV", "BEGIN:VEVENT", `UID:${id}@fixli.se`, `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(start)}`, `DTEND:${stamp(new Date(start.getTime() + 3_600_000))}`,
    `SUMMARY:${escape(`${conversation?.listing?.title ?? "Fixli"} med ${personName(conversation?.other ?? null)}`)}`,
    `DESCRIPTION:${escape([data.note, url].filter(Boolean).join("\n"))}`, "END:VEVENT", "END:VCALENDAR", "",
  ];
  return new Response(lines.join("\r\n"), {
    headers: { "content-type": "text/calendar; charset=utf-8", "content-disposition": 'attachment; filename="fixli.ics"', "cache-control": "no-store" },
  });
}
