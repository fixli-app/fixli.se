import type { Metadata } from "next";
import { ConversationList } from "@/components/conversation-list";
import { getConversations, requireUser } from "@/lib/social";

export const metadata: Metadata = { title: "Meddelanden", robots: { index: false } };

export default async function MessagesPage() {
  await requireUser("/meddelanden");
  return (
    <div className="full-height lg:grid lg:grid-cols-[24rem_1fr]">
      <h1 className="sr-only">Meddelanden</h1>
      <ConversationList conversations={await getConversations()} />
      <p className="hidden place-items-center text-lg text-muted lg:grid">Välj en konversation i listan.</p>
    </div>
  );
}