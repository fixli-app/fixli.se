"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { explain, failure } from "@/lib/errors";
import { readImage } from "@/lib/images";
import type { ActionResult, Availability } from "@/lib/shared";
import { createClient, createServiceClient, getUser } from "@/lib/supabase";

// Kör en databasfunktion, som själv kontrollerar behörighet, och tolkar svaret.
async function call<T = object>(name: string, args: Record<string, unknown>, refresh = true): Promise<ActionResult<T>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc(name, args);
  if (error) return failure(error);
  if (data && typeof data === "object" && data.ok === false) return { ok: false, error: explain(data.error), field: data.field };
  if (refresh) revalidatePath("/", "layout");
  return { ok: true, ...(data && typeof data === "object" ? data : {}) } as ActionResult<T>;
}
const invalid = (error: string) => ({ ok: false, error }) as const;
const isId = (id: string) => z.uuid().safeParse(id).success;

export async function sendInterest(listing: string, message: string, price: number | null): Promise<ActionResult> {
  const text = message.trim();
  if (!isId(listing)) return invalid(explain("not_found"));
  if (text.length < 10 || text.length > 1000) return invalid("Skriv minst 10 tecken.");
  if (price !== null && (!Number.isInteger(price) || price < 1 || price > 1_000_000)) return invalid("Kontrollera beloppet.");
  return call("send_interest", { p_listing: listing, p_message: text, p_price: price });
}

export async function startConversation(listing: string, body: string): Promise<ActionResult<{ conversation_id: string }>> {
  if (!isId(listing)) return invalid(explain("not_found"));
  if (!body.trim() || body.length > 2000) return invalid("Skriv ett meddelande.");
  return call("start_conversation", { p_listing: listing, p_body: body });
}

export async function sendMessage(conversation: string, body: string): Promise<ActionResult<{ id: string; review_state: string }>> {
  if (!isId(conversation)) return invalid(explain("not_found"));
  if (!body.trim() || body.length > 2000) return invalid("Skriv ett meddelande.");
  return call("send_message", { p_conversation: conversation, p_body: body });
}

export async function sendImage(conversation: string, form: FormData): Promise<ActionResult> {
  const user = await getUser();
  if (!user || !isId(conversation)) return invalid(explain("not_found"));
  const image = await readImage(form);
  if (!image) return invalid("Bilden gick inte att läsa. Välj en annan.");
  const supabase = await createClient();
  // Bara den som ser konversationen får lägga något i dess mapp.
  const { data } = await supabase.from("conversations").select("id").eq("id", conversation).maybeSingle();
  if (!data) return invalid(explain("not_found"));
  const path = `${conversation}/${user.id}/${crypto.randomUUID()}.webp`;
  const { error } = await supabase.storage.from("chat").upload(path, image.large, { contentType: "image/webp" });
  if (error) return invalid("Bilden gick inte att skicka. Försök igen.");
  const result = await call("send_message", { p_conversation: conversation, p_body: "", p_image_path: path });
  if (!result.ok) await createServiceClient().storage.from("chat").remove([path]);
  return result;
}

export async function proposeTime(conversation: string, at: string, note: string): Promise<ActionResult> {
  if (!isId(conversation) || Number.isNaN(Date.parse(at))) return invalid(explain("invalid_time"));
  return call("propose_time", { p_conversation: conversation, p_starts_at: at, p_note: note.slice(0, 200) });
}
export async function answerTime(id: string, action: "accept" | "decline" | "cancel"): Promise<ActionResult> {
  return isId(id) ? call("answer_time", { p_id: id, p_action: action }) : invalid(explain("not_found"));
}
export async function inviteHelper(listing: string, person: string): Promise<ActionResult> {
  return isId(listing) && isId(person) ? call("invite_helper", { p_listing: listing, p_user: person }) : invalid(explain("not_found"));
}

export async function markRead(conversation: string) {
  if (isId(conversation)) await call("mark_conversation_read", { p_conversation: conversation });
}

export async function answerInterest(id: string, accept: boolean): Promise<ActionResult<{ conversation_id: string | null }>> {
  return isId(id) ? call("answer_interest", { p_interest: id, p_accept: accept }) : invalid(explain("not_found"));
}
export async function releaseInterest(id: string): Promise<ActionResult> {
  return isId(id) ? call("release_interest", { p_interest: id }) : invalid(explain("not_found"));
}
export async function withdrawInterest(id: string): Promise<ActionResult> {
  return isId(id) ? call("withdraw_interest", { p_interest: id }) : invalid(explain("not_found"));
}
export async function confirmDone(id: string): Promise<ActionResult<{ both: boolean }>> {
  return isId(id) ? call("confirm_done", { p_interest: id }) : invalid(explain("not_found"));
}

export async function writeReview(id: string, rating: number, body: string): Promise<ActionResult<{ review_state: string }>> {
  if (!isId(id)) return invalid(explain("not_found"));
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return invalid("Välj ett betyg.");
  if (body.length > 1000) return invalid("Omdömet får vara högst 1000 tecken.");
  return call("write_review", { p_interest: id, p_rating: rating, p_body: body });
}

export async function setBlocked(other: string, blocked: boolean): Promise<ActionResult> {
  const user = await getUser();
  if (!user || !isId(other)) return invalid(explain("not_signed_in"));
  const supabase = await createClient();
  const { error } = blocked
    ? await supabase.from("user_blocks").insert({ blocker_id: user.id, blocked_id: other })
    : await supabase.from("user_blocks").delete().eq("blocker_id", user.id).eq("blocked_id", other);
  if (error) return failure(error);
  revalidatePath("/", "layout");
  return { ok: true };
}

const reasons = ["fraud", "harassment", "sex", "drugs", "violence", "illegal", "license", "spam", "other"];
export async function report(type: "listing" | "profile" | "message" | "review", target: string, reason: string, details: string): Promise<ActionResult> {
  if (!isId(target) || !["listing", "profile", "message", "review"].includes(type) || !reasons.includes(reason)) return invalid("Välj en orsak.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("report_content", { p_type: type, p_target: target, p_reason: reason, p_details: details.slice(0, 2000) });
  return error ? failure(error) : { ok: true };
}

export async function readNotifications(): Promise<void> {
  const user = await getUser();
  if (!user) return;
  const supabase = await createClient();
  await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("user_id", user.id).is("read_at", null);
  revalidatePath("/", "layout");
}

export async function readNotification(id: string): Promise<void> {
  const user = await getUser();
  if (!user || !isId(id)) return;
  const supabase = await createClient();
  await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("user_id", user.id).eq("id", id);
  revalidatePath("/", "layout");
}

export async function updateProfile(values: { display_name?: string; city?: string; bio?: string; skills?: string[]; availability?: Availability }): Promise<ActionResult> {
  const parsed = z.object({
    display_name: z.string().trim().min(2, "Namnet behöver minst två tecken.").max(40, "Namnet får vara högst 40 tecken."),
    city: z.string().trim().max(80),
    bio: z.string().trim().max(1000, "Texten får vara högst 1000 tecken."),
    skills: z.array(z.string().max(40, "Varje kunskap får vara högst 40 tecken.")).max(20, "Du kan ange högst 20 kunskaper."),
    availability: z.partialRecord(z.enum(["mon", "tue", "wed", "thu", "fri", "sat", "sun"]), z.array(z.enum(["morning", "afternoon", "evening"])).max(3)),
  }).partial().safeParse(values);
  return parsed.success ? call("update_profile", { p: parsed.data }) : invalid(parsed.error.issues[0]!.message);
}
export async function appeal(id: string, text: string): Promise<ActionResult> {
  if (!isId(id)) return invalid(explain("not_found"));
  if (text.trim().length < 10) return invalid("Skriv minst 10 tecken.");
  return call("appeal_decision", { p_action: id, p_text: text.slice(0, 2000) });
}
