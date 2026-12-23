import Link from "next/link";
import { MessageCircle } from "lucide-react";
import { Avatar } from "@/components/person";
import { ageLabel, personName, type ConversationSummary } from "@/lib/shared";

export function ConversationList({ conversations, current }: { conversations: ConversationSummary[]; current?: string }) {
  return (
    <div className="flex h-full min-h-0 flex-col bg-surface lg:border-r lg:border-line">
      <h2 className="px-5 pb-3 pt-5 text-2xl font-extrabold">Meddelanden</h2>
      {conversations.length ? (
        <ul className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
          {conversations.map((c) => (
            <li key={c.id}>
              <Link href={`/meddelanden/${c.id}`} aria-current={c.id === current ? "page" : undefined} className="flex items-center gap-3 rounded-2xl px-3 py-3 hover:bg-page aria-[current]:bg-tint">
                <Avatar name={personName(c.other)} path={c.other?.avatar} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="truncate font-bold">{personName(c.other)}</span>
                    <time dateTime={c.last_message_at} suppressHydrationWarning className="shrink-0 text-xs text-muted">{ageLabel(c.last_message_at)}</time>
                  </span>
                  {c.title && <span className="block truncate text-sm text-muted">{c.title}</span>}
                  <span className="flex items-center gap-2">
                    <span className={`min-w-0 flex-1 truncate text-sm ${c.unread ? "font-bold" : "text-muted"}`}>{c.last ? `${c.last.mine ? "Du: " : ""}${c.last.body || "Skickade en bild"}` : "Ny kontakt"}</span>
                    {c.unread > 0 && <span className="grid h-6 min-w-6 shrink-0 place-items-center rounded-full bg-primary px-1.5 text-xs font-bold text-on-primary"><span className="sr-only">Olästa: </span>{c.unread}</span>}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="grid flex-1 place-items-center px-8 text-center">
          <div>
            <MessageCircle size={44} aria-hidden className="mx-auto text-primary" />
            <p className="mt-3 text-lg font-bold">Inga meddelanden än</p>
            <p className="mb-5 mt-1 text-muted">När du svarar på en annons eller någon svarar dig hamnar det här.</p>
            <Link href="/sok" className="btn">Hitta annonser</Link>
          </div>
        </div>
      )}
    </div>
  );
}