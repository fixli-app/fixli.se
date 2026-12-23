"use server";

import { createHash, randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { mailReady, sendMail } from "@/lib/email";
import { explain, failure } from "@/lib/errors";
import { listingSchema, type ListingPayload } from "@/lib/listing-schema";
import type { ActionResult } from "@/lib/shared";
import { createServiceClient } from "@/lib/supabase";

const no = (error: string, field?: string) => ({ ok: false, error, field }) as const;
const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const newToken = () => randomBytes(32).toString("base64url");
const demo = Boolean(process.env.NEXT_PUBLIC_DEMO);

async function withinLimit(name: string, max: number) {
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "okänd";
  const { data } = await createServiceClient().rpc("take_limit", { p_key: `${name}:${hash(ip + process.env.CRON_SECRET).slice(0, 24)}`, p_max: max, p_minutes: 60 });
  return data === true;
}

export async function guestPublish(payload: ListingPayload, email: string, trap: string): Promise<ActionResult<{ demoLink?: string }>> {
  if (trap) return { ok: true };
  if (!mailReady && !demo) return no("Det går inte att publicera utan konto just nu.");
  const parsed = listingSchema.safeParse(payload);
  const address = z.email().max(254).safeParse(email.trim());
  if (!parsed.success) return no("Kontrollera uppgifterna i annonsen.", String(parsed.error.issues[0]?.path[0] ?? ""));
  if (!address.success) return no("Skriv en giltig e-postadress.");
  if (!(await withinLimit("gast", 5))) return no(explain("rate_limited"));
  const token = newToken();
  const service = createServiceClient();
  const { data, error } = await service.rpc("guest_create_listing", { p: parsed.data, p_email: address.data, p_confirm_hash: hash(token) });
  if (error) return failure(error);
  if (!data.ok) return no(explain(data.error), data.field);
  const link = `/bekrafta/${token}`;
  if (demo) return { ok: true, demoLink: link };
  try {
    await sendMail({ to: address.data, subject: "Bekräfta din annons på Fixli", heading: "Ett klick kvar", blocks: [{ title: parsed.data.title, body: "Bekräfta din e-post så publiceras annonsen. Länken gäller i två dygn.", link, label: "Bekräfta och publicera" }] });
  } catch {
    return no("Mejlet gick inte att skicka. Försök igen om en stund.");
  }
  return { ok: true };
}

export async function guestConfirm(token: string): Promise<ActionResult> {
  const manage = newToken();
  const service = createServiceClient();
  const { data, error } = await service.rpc("guest_confirm", { p_confirm_hash: hash(token), p_manage_hash: hash(manage) });
  if (error) return error.message === "invalid_token" ? no("Länken har redan använts eller gått ut.") : failure(error);
  const { data: info } = await service.from("listing_private").select("guest_email").eq("listing_id", data.id).single();
  if (mailReady && info?.guest_email) {
    await sendMail({ to: info.guest_email, subject: "Din annons på Fixli är publicerad", heading: "Annonsen är publicerad", blocks: [{ title: "Spara det här mejlet", body: "Med länken kan du ändra, pausa, förlänga och avsluta annonsen. Dela den inte med någon.", link: `/hantera/${manage}`, label: "Hantera annonsen" }] }).catch(() => undefined);
  }
  revalidatePath("/", "layout");
  redirect(`/hantera/${manage}?ny=1`);
}

export async function guestStatus(token: string, action: "publish" | "pause" | "complete" | "remove" | "extend"): Promise<ActionResult> {
  const { error } = await createServiceClient().rpc("guest_set_status", { p_manage_hash: hash(token), p_action: action });
  if (error) return failure(error);
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function guestSave(token: string, payload: ListingPayload): Promise<ActionResult<{ id: string; short_id: string; slug: string; review: boolean }>> {
  const parsed = listingSchema.safeParse(payload);
  if (!parsed.success) return no("Kontrollera uppgifterna i annonsen.", String(parsed.error.issues[0]?.path[0] ?? ""));
  const { data, error } = await createServiceClient().rpc("guest_update", { p_manage_hash: hash(token), p: parsed.data });
  if (error) return failure(error);
  if (!data.ok) return no(explain(data.error), data.field);
  revalidatePath("/", "layout");
  return { ok: true, id: data.id, short_id: data.short_id, slug: data.slug, review: data.review_state !== "clear" };
}

export async function getGuestListing(token: string) {
  const { data, error } = await createServiceClient().rpc("guest_get", { p_manage_hash: hash(token) });
  return error ? null : data;
}

export type GuestDecision = { id: string; reason: string; appeal: string | null; appeal_answer: string | null; granted: boolean | null; created_at: string };
export async function getGuestDecision(token: string): Promise<GuestDecision | null> {
  const { data, error } = await createServiceClient().rpc("guest_decision", { p_manage_hash: hash(token) });
  return error ? null : data;
}

export async function guestAppeal(token: string, text: string): Promise<ActionResult> {
  if (text.trim().length < 10) return no("Skriv minst 10 tecken.");
  const { error } = await createServiceClient().rpc("guest_appeal", { p_manage_hash: hash(token), p_text: text.slice(0, 2000) });
  if (error) return failure(error);
  revalidatePath(`/hantera/${token}`);
  return { ok: true };
}
