"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { withinLimit } from "@/lib/limit";
import { safePath } from "@/lib/paths";
import { robotMessage } from "@/lib/robot";
import { afterSignIn } from "@/lib/sign-in";
import { createClient } from "@/lib/supabase";
import { site } from "@/lib/site";

export type FormState = { error?: string; sentTo?: string; name?: string; email?: string; unconfirmed?: boolean };

const email = z.email("Skriv en giltig e-postadress.").max(254);
const signupSchema = z.object({
  name: z.string().trim().min(2, "Skriv ett namn med minst två tecken.").max(40, "Namnet får vara högst 40 tecken."),
  email,
  password: z.string().min(10, "Lösenordet behöver minst 10 tecken.").max(72, "Lösenordet får vara högst 72 tecken."),
  age: z.literal("on", "Du behöver vara minst 18 år för att använda Fixli."),
});

const text = (form: FormData, key: string) => String(form.get(key) ?? "");

export async function signUp(_: FormState, form: FormData): Promise<FormState> {
  const values = { name: text(form, "name"), email: text(form, "email").trim() };
  const parsed = signupSchema.safeParse({ ...values, password: text(form, "password"), age: text(form, "age") });
  if (!parsed.success) return { ...values, error: parsed.error.issues[0]?.message };

  if (!(await withinLimit("konto", 10))) return { ...values, error: "Många konton har skapats härifrån på kort tid. Försök igen om en stund." };
  const supabase = await createClient();
  const { data: blocked } = await supabase.rpc("precheck_content", { p_fields: { name: parsed.data.name } });
  if (blocked?.length) return { ...values, error: "Namnet bryter mot våra regler. Välj ett annat." };

  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      captchaToken: text(form, "robot"),
      data: { display_name: parsed.data.name, age_confirmed: "true" },
      emailRedirectTo: `${site}/auth/callback?next=${encodeURIComponent(safePath(text(form, "till"), "/valkommen"))}`,
    },
  });
  if (error) {
    const messages: Record<string, string> = {
      over_email_send_rate_limit: "För många mejl har skickats just nu. Försök igen om en stund.",
      captcha_failed: robotMessage,
      weak_password: "Lösenordet är för enkelt. Välj ett längre.",
      email_address_invalid: "E-postadressen går inte att använda.",
      email_address_not_authorized: "Det går inte att skicka mejl till den adressen än.",
    };
    return { ...values, error: messages[error.code ?? ""] ?? "Det gick inte att skapa kontot. Försök igen om en stund." };
  }
  if (data.session) redirect(safePath(text(form, "till"), "/valkommen"));
  return { sentTo: parsed.data.email };
}

export async function signIn(_: FormState, form: FormData): Promise<FormState> {
  const address = text(form, "email").trim();
  if (!email.safeParse(address).success) return { email: address, error: "Skriv en giltig e-postadress." };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email: address, password: text(form, "password"), options: { captchaToken: text(form, "robot") } });
  if (error) {
    return {
      email: address,
      unconfirmed: error.code === "email_not_confirmed",
      error:
        error.code === "email_not_confirmed"
          ? "Bekräfta din e-post först. Länken finns i mejlet från oss."
          : error.code === "invalid_credentials"
            ? "Fel e-post eller lösenord."
            : error.code === "captcha_failed" ? robotMessage : "Det gick inte att logga in. Försök igen om en stund.",
    };
  }
  await supabase.rpc("claim_guest_listings");
  redirect(safePath(text(form, "till")));
}

// Sista steget för den som loggat in med Google, Apple eller liknande för första gången.
export async function finishAccount(_: FormState, form: FormData): Promise<FormState> {
  const name = text(form, "name");
  const parsed = signupSchema.pick({ name: true, age: true }).safeParse({ name, age: text(form, "age") });
  if (!parsed.success) return { name, error: parsed.error.issues[0]?.message };
  const supabase = await createClient();
  const { data: blocked } = await supabase.rpc("precheck_content", { p_fields: { name: parsed.data.name } });
  if (blocked?.length) return { name, error: "Namnet bryter mot våra regler. Välj ett annat." };
  const failed = { name, error: "Det gick inte att spara. Försök igen om en stund." };
  if ((await supabase.rpc("confirm_age")).error) return failed;
  const { data: saved, error } = await supabase.rpc("update_profile", { p: { display_name: parsed.data.name } });
  if (error || saved?.ok === false) return failed;
  await supabase.auth.updateUser({ data: { display_name: parsed.data.name, age_confirmed: "true" } });
  await supabase.rpc("claim_guest_listings");
  redirect(safePath(text(form, "till"), "/valkommen"));
}

// Länken i mejlet. Fungerar i vilken webbläsare som helst, även om kontot skapades i en annan.
export async function confirmLink(form: FormData) {
  const type = text(form, "typ") === "recovery" ? "recovery" : "email";
  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ type, token_hash: text(form, "kod") });
  if (error) redirect("/logga-in?fel=lank");
  redirect(await afterSignIn(supabase, safePath(text(form, "next"), ""), type === "recovery" ? "/nytt-losenord" : "/valkommen"));
}

export async function resendConfirmation(address: string, robot: string): Promise<{ message: string }> {
  if (!email.safeParse(address).success || !(await withinLimit("bekrafta", 5))) return { message: "Vänta en stund och försök igen." };
  const supabase = await createClient();
  const { error } = await supabase.auth.resend({ type: "signup", email: address, options: { captchaToken: robot, emailRedirectTo: `${site}/auth/callback?next=/valkommen` } });
  if (error?.code === "captcha_failed") return { message: robotMessage };
  return { message: error?.status === 429 ? "Vi har nyss skickat ett mejl. Vänta en minut och försök igen." : "Skickat. Titta även i skräpposten." };
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" });
  redirect("/");
}
