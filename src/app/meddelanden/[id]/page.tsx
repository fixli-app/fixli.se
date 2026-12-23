import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ConversationList } from "@/components/conversation-list";
import { Thread } from "@/components/thread";
import { getCategories } from "@/lib/listings";
import type { Appointment, Message } from "@/lib/shared";
import { getConversation, getConversations, requireUser } from "@/lib/social";
import { createClient } from "@/lib/supabase";

export const metadata: Metadata = { title: "Meddelanden", robots: { index: false } };

export default async function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser(`/meddelanden/${id}`);
  const conversation = await getConversation(id);
  if (!conversation) notFound();
  const supabase = await createClient();
  const [{ data, error }, times, conversations, categories] = await Promise.all([
    supabase.from("messages").select("id,sender_id,body,image_path,review_state,created_at").eq("conversation_id", id).order("created_at", { ascending: false }).limit(200),
    supabase.from("appointments").select("id,proposer_id,starts_at,note,status,created_at").eq("conversation_id", id).order("created_at").limit(100),
    getConversations(),
    getCategories(),
  ]);
  if (error) throw new Error(`Meddelanden: ${error.message}`);
  return (
    <div className="full-height lg:grid lg:grid-cols-[24rem_1fr]">
      <div className="hidden min-h-0 lg:block"><ConversationList conversations={conversations} current={id} /></div>
      <Thread key={id} conversation={conversation} messages={(data as Message[]).toReversed()} appointments={(times.data ?? []) as Appointment[]} me={user.id} categories={categories} />
    </div>
  );
}