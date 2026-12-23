import "server-only";
import { getConversations, getMyInterests } from "./social";
import { personName, type Appointment } from "./shared";
import { createClient } from "./supabase";

export type Todo = { key: string; kind: "time" | "meet" | "reply" | "done" | "review" | "chat"; title: string; detail: string; href: string };

const when = (date: string) => {
  const text = new Date(date).toLocaleString("sv-SE", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Stockholm" });
  return text.charAt(0).toUpperCase() + text.slice(1);
};

// Det som väntar på den inloggade, viktigast först.
export async function getTodos(me: string): Promise<Todo[]> {
  const supabase = await createClient();
  const [conversations, interests, times] = await Promise.all([
    getConversations(), getMyInterests(),
    supabase.from("appointments").select("id,conversation_id,proposer_id,starts_at,note,status,created_at").order("created_at", { ascending: false }).limit(200),
  ]);
  const now = Date.now();
  const upcoming = ((times.data ?? []) as (Appointment & { conversation_id: string })[])
    .filter((a) => new Date(a.starts_at).getTime() > now)
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const todos: Todo[] = [];
  const mentioned = new Set<string>();
  const chat = (id: string) => conversations.find((c) => c.id === id);
  for (const a of upcoming.filter((x) => x.status === "proposed" && x.proposer_id !== me)) {
    const c = chat(a.conversation_id);
    mentioned.add(a.conversation_id);
    todos.push({ key: a.id, kind: "time", title: `${personName(c?.other ?? null)} föreslår en tid`, detail: when(a.starts_at), href: `/meddelanden/${a.conversation_id}` });
  }
  for (const a of upcoming.filter((x) => x.status === "accepted")) {
    const c = chat(a.conversation_id);
    todos.push({ key: a.id, kind: "meet", title: when(a.starts_at), detail: [personName(c?.other ?? null), c?.title].filter(Boolean).join(", "), href: `/meddelanden/${a.conversation_id}` });
  }
  const waiting = new Map<string, { title: string; names: string[] }>();
  for (const i of interests) {
    if (i.role === "owner" && i.status === "sent" && i.review_state === "clear") {
      const entry = waiting.get(i.listing.id) ?? { title: i.listing.title, names: [] };
      entry.names.push(personName(i.other));
      waiting.set(i.listing.id, entry);
    } else if (i.status === "accepted" && i.other_done && !i.my_done && i.conversation_id) {
      todos.push({ key: `d${i.id}`, kind: "done", title: `${personName(i.other)} säger att det är klart`, detail: `Stämmer det? ${i.listing.title}`, href: `/meddelanden/${i.conversation_id}` });
    } else if (i.my_done && i.other_done && !i.reviewed && i.review_until && new Date(i.review_until).getTime() > now) {
      todos.push({ key: `r${i.id}`, kind: "review", title: `Hur var det med ${personName(i.other)}?`, detail: `Lämna ett omdöme om ${i.listing.title}`, href: `/omdomen/${i.id}` });
    }
  }
  for (const [id, { title, names }] of waiting) {
    todos.push({ key: `i${id}`, kind: "reply", title: names.length === 1 ? `${names[0]} vill hjälpa till` : `${names.length} vill hjälpa till`, detail: title, href: `/mina-annonser/${id}` });
  }
  for (const c of conversations.filter((x) => x.unread > 0 && !mentioned.has(x.id))) {
    todos.push({ key: `c${c.id}`, kind: "chat", title: `${personName(c.other)} har skrivit`, detail: c.last?.body || "Skickade en bild", href: `/meddelanden/${c.id}` });
  }
  return todos;
}
