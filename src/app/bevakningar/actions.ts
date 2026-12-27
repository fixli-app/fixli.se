"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { failure } from "@/lib/errors";
import type { ActionResult } from "@/lib/shared";
import { createClient, getUser } from "@/lib/supabase";

const no = (error: string) => ({ ok: false, error }) as const;
const position = z.tuple([z.number().min(-60).max(90), z.number().min(20).max(84)]);
const schema = z.object({
  name: z.string().trim().min(1).max(60),
  kind: z.enum(["seek", "offer"]).nullable(),
  category_ids: z.array(z.number().int()).max(100),
  keywords: z.array(z.string().max(40)).max(10, "Du kan ha högst tio sökord."),
  max_price: z.number().int().min(1).max(1_000_000).nullable(),
  lat: z.number().min(54).max(70).nullable(),
  lng: z.number().min(9).max(26).nullable(),
  radius_m: z.number().int().min(100).max(200_000).nullable(),
  area: z.object({ type: z.literal("Polygon"), coordinates: z.tuple([z.array(position).min(4).max(100)]) }).nullable(),
  cadence: z.enum(["instant", "daily", "weekly"]),
  via_email: z.boolean(),
  urgent_only: z.boolean(),
});

export async function saveWatch(input: z.input<typeof schema>, id: string | null): Promise<ActionResult> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return no(parsed.error.issues[0]?.message.startsWith("Du") ? parsed.error.issues[0].message : "Kontrollera uppgifterna.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_watch", { p: parsed.data, p_id: id });
  if (error?.message === "invalid_area") return no("Området korsar sig självt. Ångra något hörn och försök igen.");
  if (error?.message === "too_many_watches") return no("Du kan ha högst 25 bevakningar.");
  if (error) return failure(error);
  revalidatePath("/bevakningar");
  return { ok: true };
}

export async function deleteWatch(id: string): Promise<void> {
  const supabase = await createClient();
  if (z.uuid().safeParse(id).success) await supabase.from("watches").delete().eq("id", id);
  revalidatePath("/bevakningar");
}

export async function setEmail(on: boolean): Promise<void> {
  const user = await getUser();
  if (!user) return;
  const supabase = await createClient();
  await supabase.from("notification_settings").update({ email_enabled: on }).eq("user_id", user.id);
  revalidatePath("/bevakningar");
}
export async function setQuiet(form: FormData): Promise<void> {
  const user = await getUser();
  const from = String(form.get("from") ?? "");
  const to = String(form.get("to") ?? "");
  const valid = /^\d\d:\d\d$/.test(from) && /^\d\d:\d\d$/.test(to);
  if (!user) return;
  const supabase = await createClient();
  await supabase.from("notification_settings").update({ quiet_from: valid ? from : null, quiet_to: valid ? to : null }).eq("user_id", user.id);
  revalidatePath("/bevakningar");
}
