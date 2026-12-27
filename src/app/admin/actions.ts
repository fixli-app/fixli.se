"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { mailReady, sendMail } from "@/lib/email";
import { failure } from "@/lib/errors";
import { publishImage, unpublishImage, type ImageTable } from "@/lib/images";
import type { ActionResult } from "@/lib/shared";
import { requireAdmin, requireStaff } from "@/lib/staff";
import { createClient, createServiceClient, getUser } from "@/lib/supabase";

const no = (error: string) => ({ ok: false, error }) as const;
const done = (): ActionResult => {
  revalidatePath("/", "layout");
  return { ok: true };
};
const types = ["listing", "image", "profile", "message", "interest", "review"] as const;
export type Decision = "approve" | "reject" | "suspend" | "restore";

export async function moderate(type: (typeof types)[number], id: string, action: Decision, reason: string): Promise<ActionResult> {
  await requireStaff();
  if (!types.includes(type) || !z.uuid().safeParse(id).success) return no("Ogiltigt val.");
  if (reason.trim().length < 3) return no("Skriv en motivering. Den skickas till personen.");
  const supabase = await createClient();
  let base = "";
  let table: ImageTable = "listing_images";
  if (type === "image") {
    for (table of ["listing_images", "profile_images"] as const) {
      const { data } = await createServiceClient().from(table).select("upload_path").eq("id", id).maybeSingle();
      base = data?.upload_path ?? "";
      if (base) break;
    }
    if (!base) return no("Bilden finns inte längre.");
  }
  const { error } = await supabase.rpc("moderate", { p_type: type, p_target: id, p_action: action, p_reason: reason.trim() });
  if (error) return failure(error);
  // Databasen har prövat behörigheten. Först nu får filen flyttas.
  if (type === "image" && (action === "approve" || action === "restore")) {
    try {
      await publishImage(id, base, table);
    } catch {
      await createServiceClient().from(table).update({ review_state: "pending" }).eq("id", id);
      return no("Bilden gick inte att publicera. Den ligger kvar i kön, försök igen.");
    }
  }
  if (type === "image" && action === "reject") await unpublishImage(id, base, table).catch((e: Error) => console.error(e.message));
  if (type === "listing" && action === "reject") await tellGuest(id, "Din annons är borttagen", reason.trim());
  return done();
}

export async function sendTestAlert(): Promise<ActionResult> {
  await requireAdmin("/admin/mejl");
  await createServiceClient().rpc("save_alert_key", { p_key: process.env.RESEND_API_KEY ?? "" });
  const { data, error } = await (await createClient()).rpc("admin_test_alert");
  if (error) return failure(error);
  if (!data) return no("RESEND_API_KEY saknas i Vercel, så databasen kan inte larma.");
  revalidatePath("/admin/mejl");
  return { ok: true };
}

export async function sendTestMail(): Promise<ActionResult<{ to: string }>> {
  await requireAdmin("/admin/mejl");
  const to = (await getUser())?.email;
  if (!to) return no("Ditt konto saknar e-post.");
  try {
    await sendMail({ kind: "prov", to, subject: "Provmejl från Fixli", heading: "Mejlen fungerar", blocks: [{ title: "", body: "Kom det här fram i inkorgen är allt rätt inställt. Hamnade det i skräpposten behöver DNS-posterna för fixli.se ses över.", link: "/admin/mejl", label: "Till adminpanelen" }] });
  } catch (error) {
    return no(`Det gick inte: ${(error as Error).message}`);
  }
  revalidatePath("/admin/mejl");
  return { ok: true, to };
}

export async function closeReport(id: string): Promise<ActionResult> {
  await requireStaff();
  const supabase = await createClient();
  const { error } = await supabase.rpc("close_report", { p_report: id });
  return error ? failure(error) : done();
}

export async function answerAppeal(id: string, answer: string, grant: boolean): Promise<ActionResult> {
  await requireStaff();
  if (!z.uuid().safeParse(id).success) return no("Ogiltigt val.");
  if (answer.trim().length < 3) return no("Skriv ett svar. Det skickas till personen.");
  const supabase = await createClient();
  const { data: decision } = await supabase.from("moderation_actions").select("target_type,target_id").eq("id", id).maybeSingle();
  const { error } = await supabase.rpc("answer_appeal", { p_action: id, p_answer: answer.trim(), p_grant: grant });
  if (error) return failure(error);
  if (decision?.target_type === "image" && grant) {
    for (const table of ["listing_images", "profile_images"] as const) {
      const { data } = await createServiceClient().from(table).select("upload_path").eq("id", decision.target_id).maybeSingle();
      if (data?.upload_path) await publishImage(decision.target_id, data.upload_path, table);
    }
  }
  if (decision?.target_type === "listing") await tellGuest(decision.target_id, grant ? "Du fick rätt" : "Svar på din överklagan", answer.trim());
  return done();
}

// Den som lagt upp en annons utan konto har inga aviseringar, bara sin e-post.
async function tellGuest(listing: string, heading: string, text: string) {
  if (!mailReady) return;
  const service = createServiceClient();
  const [{ data: owner }, { data: found }] = await Promise.all([
    service.from("listing_private").select("guest_email").eq("listing_id", listing).maybeSingle(),
    service.from("listings").select("title").eq("id", listing).maybeSingle(),
  ]);
  if (!owner?.guest_email) return;
  const body = `${text} Öppna länken du fick när annonsen publicerades för att läsa mer eller överklaga.`;
  await sendMail({ kind: "gast", to: owner.guest_email, subject: heading, heading, blocks: [{ title: found?.title ?? "Din annons", body, link: "/regler", label: "Läs reglerna" }] }).catch(() => {});
}
export async function saveCategory(id: number | null, form: FormData): Promise<ActionResult> {
  await requireAdmin("/admin/kategorier");
  const parsed = z.object({
    name: z.string().trim().min(2, "Skriv ett namn.").max(60),
    slug: z.string().trim().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Adressen får bara ha små bokstäver, siffror och bindestreck."),
    description: z.string().trim().max(300),
    keywords: z.string().transform((v) => v.split(",").map((w) => w.trim().toLowerCase()).filter(Boolean).slice(0, 40)),
    sort: z.coerce.number().int(),
    parent_id: z.coerce.number().int().transform((v) => v || null),
    active: z.string().transform(Boolean),
    requires_license: z.string().transform(Boolean),
  }).safeParse({ active: "", requires_license: "", ...Object.fromEntries(form) });
  if (!parsed.success) return no(parsed.error.issues[0]!.message);
  const supabase = await createClient();
  const { error } = id === null
    ? await supabase.from("categories").insert(parsed.data)
    : await supabase.from("categories").update(parsed.data).eq("id", id);
  if (error) return error.code === "23505" ? no("Adressen används redan av en annan kategori.") : failure(error);
  return done();
}

export async function addTerm(form: FormData): Promise<ActionResult> {
  await requireAdmin("/admin/ord");
  const parsed = z.object({
    term: z.string().trim().min(2, "Skriv ett ord.").max(80),
    level: z.enum(["block", "review", "allow"]),
    topic: z.enum(["sex", "drugs", "violence", "other"]),
  }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return no(parsed.error.issues[0]!.message);
  const supabase = await createClient();
  const { error } = await supabase.from("filter_terms").insert(parsed.data);
  if (error) return error.code === "23505" ? no("Ordet finns redan.") : failure(error);
  return done();
}

export async function setTerm(id: number, values: { active?: boolean; level?: "block" | "review" | "allow" }): Promise<ActionResult> {
  await requireAdmin("/admin/ord");
  const supabase = await createClient();
  const { error } = await supabase.from("filter_terms").update(values).eq("id", id);
  return error ? failure(error) : done();
}

export async function testText(text: string): Promise<{ blocked: boolean }> {
  await requireAdmin("/admin/ord");
  const supabase = await createClient();
  const { data } = await supabase.rpc("precheck_content", { p_fields: { text: text.slice(0, 2000) } });
  return { blocked: Boolean(data?.length) };
}

export async function setFlag(key: string, enabled: boolean): Promise<ActionResult> {
  await requireAdmin("/admin/installningar");
  const supabase = await createClient();
  const { error } = await supabase.from("feature_flags").update({ enabled }).eq("key", key);
  return error ? failure(error) : done();
}

export async function setSetting(key: string, value: number): Promise<ActionResult> {
  await requireAdmin("/admin/installningar");
  if (!Number.isInteger(value) || value < 1 || value > 100_000) return no("Skriv ett heltal mellan 1 och 100 000.");
  const supabase = await createClient();
  const { error } = await supabase.from("app_settings").update({ value }).eq("key", key);
  return error ? failure(error) : done();
}

export async function setModerator(target: string, on: boolean): Promise<ActionResult> {
  const { admin } = await requireStaff("/admin/anvandare");
  const user = await getUser();
  if (!admin) return no("Bara admin kan ändra roller.");
  if (target === user?.id) return no("Du kan inte ändra din egen roll.");
  const supabase = await createClient();
  const { error } = on
    ? await supabase.from("user_roles").insert({ user_id: target, role: "moderator" })
    : await supabase.from("user_roles").delete().eq("user_id", target).eq("role", "moderator");
  return error ? failure(error) : done();
}

export async function closeTicket(id: number): Promise<void> {
  await requireStaff("/admin/arenden");
  const supabase = await createClient();
  await supabase.from("support_tickets").update({ closed_at: new Date().toISOString() }).eq("id", id);
  revalidatePath("/admin/arenden");
}
