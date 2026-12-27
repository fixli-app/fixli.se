"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { removeFiles } from "@/lib/images";
import { withinLimit } from "@/lib/limit";
import { safePath } from "@/lib/paths";
import { robotMessage } from "@/lib/robot";
import type { ActionResult } from "@/lib/shared";
import { createClient, createServiceClient, getUser } from "@/lib/supabase";
import { site } from "@/lib/site";

const no = (error: string) => ({ ok: false, error }) as const;
const password = z.string().min(10, "Lösenordet behöver minst 10 tecken.").max(72, "Lösenordet får vara högst 72 tecken.");

export async function startMfa(): Promise<ActionResult<{ factor: string; qr: string; secret: string }>> {
  if (!(await getUser())) return no("Logga in först.");
  const supabase = await createClient();
  const { data: list } = await supabase.auth.mfa.listFactors();
  if (list?.totp.length) return no("Tvåstegsinloggning är redan påslagen.");
  for (const old of list?.all ?? []) if (old.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: old.id });
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "Fixli", issuer: "Fixli" });
  if (error) return no("Det gick inte att starta. Försök igen om en stund.");
  return { ok: true, factor: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
}

export async function verifyMfa(factor: string, code: string, till: string): Promise<ActionResult> {
  if (!/^\d{6}$/.test(code)) return no("Koden består av sex siffror.");
  const supabase = await createClient();
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor, code });
  if (error) return no("Koden stämmer inte. Vänta på nästa kod i appen och försök igen.");
  revalidatePath("/", "layout");
  redirect(safePath(till, "/sakerhet"));
}

export async function removeMfa(factor: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.auth.mfa.unenroll({ factorId: factor });
  if (error) return no("Du behöver ange en kod från appen innan du kan stänga av.");
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function changePassword(current: string | null, next: string, robot: string): Promise<ActionResult> {
  const user = await getUser();
  if (!user?.email) return no("Logga in först.");
  const parsed = password.safeParse(next);
  if (!parsed.success) return no(parsed.error.issues[0]!.message);
  const supabase = await createClient();
  if (current !== null) {
    // Kontrolleras utan att röra den nuvarande sessionen.
    const { createClient: plain } = await import("@supabase/supabase-js");
    const check = plain(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } });
    const { error } = await check.auth.signInWithPassword({ email: user.email, password: current, options: { captchaToken: robot } });
    if (error?.code === "captcha_failed") return no(robotMessage);
    if (error) return no("Det nuvarande lösenordet stämmer inte.");
    await check.auth.signOut({ scope: "local" });
  } else {
    // Utan nuvarande lösenord krävs att man nyss kommit hit via återställningslänken.
    const { data } = await supabase.auth.getClaims();
    const methods = (data?.claims.amr ?? []) as { method: string; timestamp: number }[];
    const fresh = methods.some((m) => typeof m === "object" && m.method !== "password" && Date.now() / 1000 - m.timestamp < 3600);
    if (!fresh) return no("Länken har gått ut. Begär en ny.");
  }
  const { error } = await supabase.auth.updateUser({ password: next });
  if (error) return no(error.code === "same_password" ? "Välj ett lösenord du inte redan har." : error.code === "insufficient_aal" ? "Ange en kod från din app först." : "Det gick inte att byta lösenord. Försök igen.");
  await supabase.auth.signOut({ scope: "others" });
  return { ok: true };
}

export async function signOutEverywhere() {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "global" });
  redirect("/");
}

export async function requestReset(email: string, robot: string): Promise<ActionResult> {
  if (!z.email().safeParse(email.trim()).success) return no("Skriv en giltig e-postadress.");
  if (!(await withinLimit("losenord", 5))) return no("Du har bett om flera länkar på kort tid. Vänta en stund.");
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${site}/auth/callback?next=/nytt-losenord`, captchaToken: robot });
  if (error?.code === "captcha_failed") return no(robotMessage);
  if (error?.code === "over_email_send_rate_limit") return no("För många mejl har skickats just nu. Försök igen om en stund.");
  return { ok: true };
}

export async function deleteAccount(confirmation: string): Promise<ActionResult> {
  const user = await getUser();
  if (!user) return no("Logga in först.");
  if (confirmation.trim().toLowerCase() !== "radera") return no("Skriv ordet radera för att bekräfta.");
  const service = createServiceClient();
  const { data: listings } = await service.from("listings").select("id").eq("owner_id", user.id);
  for (const { id } of (listings ?? []) as { id: string }[]) {
    const { data: images } = await service.from("listing_images").select("upload_path").eq("listing_id", id);
    const names = ((images ?? []) as { upload_path: string }[]).flatMap((i) => [`${i.upload_path}.webp`, `${i.upload_path}-s.webp`]);
    if (names.length) for (const bucket of ["uploads", "media"]) await service.storage.from(bucket).remove(names);
  }
  const { data: own } = await service.from("profile_images").select("upload_path").eq("user_id", user.id);
  await removeFiles(((own ?? []) as { upload_path: string }[]).map((i) => i.upload_path));
  const { data: sent } = await service.from("messages").select("image_path").eq("sender_id", user.id);
  const chat = ((sent ?? []) as { image_path: string | null }[]).flatMap((m) => m.image_path ?? []);
  if (chat.length) await service.storage.from("chat").remove(chat);
  const { error } = await service.auth.admin.deleteUser(user.id);
  if (error) return no("Kontot gick inte att radera. Hör av dig till oss.");
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" });
  redirect("/?konto=raderat");
}